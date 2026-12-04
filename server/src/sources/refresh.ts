import { errorMessage } from '../errors.js';
import { and, asc, eq, isNull, lt, or } from 'drizzle-orm';
import type { HttpFetch } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { offers, priceSources, titles } from '../db/schema.js';
import { getSettings } from '../settings.js';
import { throttledFetch } from './http.js';
import { normalizeTitle } from './titleMatch.js';
import { sourceDefinitions } from './registry.js';
import type { PriceSourceDefinition, TitleQuery } from './types.js';

export interface SourceRunResult {
  priceSourceId: number;
  ok: boolean;
  count: number;
  error?: string;
}

const SOURCE_MIN_INTERVAL_MS = 1000;

async function refreshOne(
  db: Db,
  titleId: number,
  http: HttpFetch,
  now: Date,
  defs: PriceSourceDefinition[],
  throttles: Map<number, HttpFetch>,
): Promise<SourceRunResult[]> {
  const title = db.select().from(titles).where(eq(titles.id, titleId)).get();
  if (!title) return [];
  const market = getSettings(db).market;
  const prefix = `${normalizeTitle(title.title)} `;
  const otherTitles = db.select({ title: titles.title }).from(titles).where(eq(titles.kind, title.kind)).all()
    .map((t) => t.title)
    .filter((t) => normalizeTitle(t).startsWith(prefix));
  const q: TitleQuery = {
    titleId, kind: title.kind as TitleQuery['kind'], title: title.title, year: title.year,
    tmdbId: title.tmdbId, tvdbId: title.tvdbId, imdbId: title.imdbId, market, otherTitles,
  };
  const nowIso = now.toISOString();
  const results: SourceRunResult[] = [];

  for (const row of db.select().from(priceSources).where(eq(priceSources.enabled, true)).all()) {
    const def = defs.find((d) => d.type === row.type);
    if (!def) {
      results.push({ priceSourceId: row.id, ok: false, count: 0, error: `unknown price source type: ${row.type}` });
      continue;
    }
    if (def.titleKinds && !def.titleKinds.includes(q.kind)) continue; // nothing to find; spend no requests
    if (def.supportedCountries !== 'any' && !def.supportedCountries.includes(market.country)) {
      results.push({ priceSourceId: row.id, ok: false, count: 0, error: `not available in ${market.country}` });
      continue;
    }
    try {
      let fetcher = throttles.get(row.id);
      if (!fetcher) {
        fetcher = throttledFetch(http, def.minIntervalMs ?? SOURCE_MIN_INTERVAL_MS);
        throttles.set(row.id, fetcher);
      }
      const found = await def.create(row.config as Record<string, string>, fetcher).search(q);
      db.transaction((tx) => {
        const old = tx.select().from(offers)
          .where(and(eq(offers.titleId, titleId), eq(offers.priceSourceId, row.id))).all();
        const confirmed = new Map(old.filter((o) => o.userConfirmed).map((o) => [o.url, o]));
        tx.delete(offers)
          .where(and(eq(offers.titleId, titleId), eq(offers.priceSourceId, row.id))).run();
        for (const o of found) {
          const keep = confirmed.get(o.url);
          tx.insert(offers).values({
            titleId, priceSourceId: row.id, store: o.store, listingTitle: o.listingTitle,
            format: o.format, condition: o.condition, priceMinor: o.priceMinor, currency: o.currency,
            country: market.country, url: o.url,
            coverage: keep ? keep.coverage : o.coverage,
            confidence: o.confidence, userConfirmed: keep ? true : false, fetchedAt: nowIso,
          }).run();
        }
        tx.update(priceSources)
          .set({ lastSuccessAt: nowIso, lastError: null }).where(eq(priceSources.id, row.id)).run();
      });
      results.push({ priceSourceId: row.id, ok: true, count: found.length });
    } catch (e) {
      const error = errorMessage(e);
      db.update(priceSources)
        .set({ lastError: error, lastErrorAt: nowIso }).where(eq(priceSources.id, row.id)).run();
      results.push({ priceSourceId: row.id, ok: false, count: 0, error });
    }
  }
  if (results.some((r) => r.ok)) {
    db.update(titles).set({ pricesFetchedAt: nowIso }).where(eq(titles.id, titleId)).run();
  }
  return results;
}

export function refreshTitlePrices(
  db: Db, titleId: number, http: HttpFetch, now: Date,
  defs: PriceSourceDefinition[] = sourceDefinitions,
): Promise<SourceRunResult[]> {
  return refreshOne(db, titleId, http, now, defs, new Map());
}

/** Refreshes titles whose prices are missing or stale; `all` ignores the batch size (manual "refresh all"). */
export async function refreshStalePrices(
  db: Db, http: HttpFetch, now: Date,
  defs: PriceSourceDefinition[] = sourceDefinitions,
  opts: { all?: boolean } = {},
): Promise<number> {
  const { priceStaleDays, priceRefreshBatch } = getSettings(db);
  const cutoff = new Date(now.getTime() - priceStaleDays * 86_400_000).toISOString();
  const q = db.select({ id: titles.id }).from(titles)
    .where(and(
      eq(titles.removedFromArr, false),
      or(isNull(titles.pricesFetchedAt), lt(titles.pricesFetchedAt, cutoff)),
    ))
    .orderBy(asc(titles.pricesFetchedAt), asc(titles.id));
  const ids = opts.all ? q.all() : q.limit(priceRefreshBatch).all();
  const throttles = new Map<number, HttpFetch>();
  for (const { id } of ids) {
    try {
      await refreshOne(db, id, http, now, defs, throttles);
    } catch (err) {
      console.error(`price refresh failed for title ${id}:`, err);
    }
  }
  return ids.length;
}
