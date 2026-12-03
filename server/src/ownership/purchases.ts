import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { episodes, purchaseEpisodes, purchases, titles } from '../db/schema.js';
import { isCountable, resolveCoverage } from '../domain/coverage.js';
import type { Coverage, EpisodeRef, Format } from '../domain/types.js';
import { getSettings } from '../settings.js';

export interface PurchaseInput {
  titleId: number;
  format: Format;
  coverage?: Coverage;
  episodeIds?: number[];
  store?: string;
  pricePaidMinor?: number;
  purchasedAt?: string;
  notes?: string;
  offerId?: number;
}

function activeEpisodes(db: Db, titleId: number): EpisodeRef[] {
  return db
    .select({ id: episodes.id, season: episodes.season, episode: episodes.episode, airDate: episodes.airDate })
    .from(episodes)
    .where(and(eq(episodes.titleId, titleId), eq(episodes.removed, false)))
    .all();
}

export function createPurchase(db: Db, input: PurchaseInput): number {
  const title = db.select().from(titles).where(eq(titles.id, input.titleId)).get();
  if (!title) throw new Error(`title ${input.titleId} not found`);

  let episodeIds: number[] = [];
  if (title.kind === 'series') {
    if (input.episodeIds) {
      const valid = new Set(activeEpisodes(db, input.titleId).map((e) => e.id));
      for (const id of input.episodeIds) {
        if (!valid.has(id)) throw new Error(`episode ${id} does not belong to title ${input.titleId}`);
      }
      episodeIds = input.episodeIds;
    }
    else if (input.coverage) episodeIds = resolveCoverage(input.coverage, activeEpisodes(db, input.titleId));
    else throw new Error('series purchase needs coverage or episodeIds');
  }

  const currency = input.pricePaidMinor !== undefined ? getSettings(db).market.currency : null;
  return db.transaction((tx) => {
    const p = tx
      .insert(purchases)
      .values({
        titleId: input.titleId,
        format: input.format,
        store: input.store ?? null,
        pricePaidMinor: input.pricePaidMinor ?? null,
        currency,
        purchasedAt: input.purchasedAt ?? null,
        notes: input.notes ?? null,
        offerId: input.offerId ?? null,
        createdAt: new Date().toISOString(),
      })
      .returning({ id: purchases.id })
      .get();
    if (episodeIds.length > 0) {
      tx.insert(purchaseEpisodes)
        .values([...new Set(episodeIds)].map((episodeId) => ({ purchaseId: p.id, episodeId })))
        .run();
    }
    return p.id;
  });
}

export function bulkMarkOwned(db: Db, input: { titleIds: number[]; format: Format; store?: string }): number[] {
  if (input.titleIds.length === 0) return [];
  const kinds = new Map(
    db.select({ id: titles.id, kind: titles.kind }).from(titles).where(inArray(titles.id, input.titleIds)).all()
      .map((t) => [t.id, t.kind]),
  );
  return input.titleIds.map((titleId) =>
    createPurchase(db, {
      titleId,
      format: input.format,
      store: input.store,
      ...(kinds.get(titleId) === 'series' ? { coverage: { kind: 'complete_series' } as Coverage } : {}),
    }),
  );
}

export function extendSeason(db: Db, input: { titleId: number; season: number }): number | null {
  const eps = activeEpisodes(db, input.titleId).filter((e) => e.season === input.season);
  if (eps.length === 0) return null;
  const epIds = eps.map((e) => e.id);

  const rows = db
    .select({
      purchaseId: purchases.id,
      format: purchases.format,
      store: purchases.store,
      episodeId: purchaseEpisodes.episodeId,
    })
    .from(purchaseEpisodes)
    .innerJoin(purchases, eq(purchases.id, purchaseEpisodes.purchaseId))
    .where(and(eq(purchases.titleId, input.titleId), inArray(purchaseEpisodes.episodeId, epIds)))
    .orderBy(desc(purchases.id))
    .all();
  if (rows.length === 0) return null;
  const latest = rows[0]!;

  const ownedIds = new Set(rows.map((r) => r.episodeId));
  const { includeSpecials } = getSettings(db);
  const now = new Date();
  const missing = eps.filter((e) => !ownedIds.has(e.id) && isCountable(e, { includeSpecials, now }));
  if (missing.length === 0) return null;

  return createPurchase(db, {
    titleId: input.titleId,
    format: latest.format as Format,
    store: latest.store ?? undefined,
    episodeIds: missing.map((e) => e.id),
  });
}

export function deletePurchase(db: Db, id: number): void {
  db.delete(purchases).where(eq(purchases.id, id)).run();
}
