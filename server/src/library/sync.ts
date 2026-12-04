import { errorMessage } from '../errors.js';
import { and, eq } from 'drizzle-orm';
import { getConnectorDefinition } from '../connectors/registry.js';
import type { HttpFetch, LibraryItem } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { connectors, episodes, titleLinks, titles } from '../db/schema.js';

export interface SyncResult {
  added: number;
  updated: number;
  removed: number;
}

export function syncConnector(db: Db, connectorId: number, items: LibraryItem[]): SyncResult {
  return db.transaction((tx) => {
    const result: SyncResult = { added: 0, updated: 0, removed: 0 };
    const seenTitleIds = new Set<number>();

    for (const item of items) {
      const idColumn = item.kind === 'movie' ? titles.tmdbId : titles.tvdbId;
      const idValue = item.kind === 'movie' ? item.tmdbId : item.tvdbId;
      const existing = tx
        .select()
        .from(titles)
        .where(and(eq(titles.kind, item.kind), eq(idColumn, idValue)))
        .get();

      const fields: Partial<typeof titles.$inferInsert> = {
        title: item.title,
        year: item.year,
        imdbId: item.imdbId,
        removedFromArr: false,
      };
      if (item.kind === 'series' && item.tmdbId !== null) fields.tmdbId = item.tmdbId;
      // Several connectors may link one title; keep a known poster if this one has none.
      if (item.posterUrl) fields.posterUrl = item.posterUrl;

      let titleId: number;
      if (existing) {
        tx.update(titles).set(fields).where(eq(titles.id, existing.id)).run();
        titleId = existing.id;
        result.updated++;
      } else {
        titleId = tx
          .insert(titles)
          .values({
            kind: item.kind,
            title: item.title,
            year: item.year,
            imdbId: item.imdbId,
            tmdbId: item.tmdbId,
            tvdbId: item.kind === 'series' ? item.tvdbId : null,
            posterUrl: item.posterUrl,
          })
          .returning({ id: titles.id })
          .get().id;
        result.added++;
      }
      seenTitleIds.add(titleId);

      tx.insert(titleLinks)
        .values({ titleId, connectorId, arrId: item.arrId })
        .onConflictDoUpdate({ target: [titleLinks.titleId, titleLinks.connectorId], set: { arrId: item.arrId } })
        .run();

      if (item.kind === 'series') {
        const seenEpisodeIds = new Set<number>();
        for (const ep of item.episodes) {
          const id = tx
            .insert(episodes)
            .values({ titleId, season: ep.season, episode: ep.episode, name: ep.name, airDate: ep.airDate })
            .onConflictDoUpdate({
              target: [episodes.titleId, episodes.season, episodes.episode],
              set: { name: ep.name, airDate: ep.airDate, removed: false },
            })
            .returning({ id: episodes.id })
            .get().id;
          seenEpisodeIds.add(id);
        }
        for (const row of tx.select({ id: episodes.id }).from(episodes).where(eq(episodes.titleId, titleId)).all()) {
          if (!seenEpisodeIds.has(row.id)) {
            tx.update(episodes).set({ removed: true }).where(eq(episodes.id, row.id)).run();
          }
        }
      }
    }

    const ownLinks = tx.select().from(titleLinks).where(eq(titleLinks.connectorId, connectorId)).all();
    for (const link of ownLinks) {
      if (seenTitleIds.has(link.titleId)) continue;
      tx.delete(titleLinks)
        .where(and(eq(titleLinks.titleId, link.titleId), eq(titleLinks.connectorId, connectorId)))
        .run();
      const remaining = tx.select().from(titleLinks).where(eq(titleLinks.titleId, link.titleId)).all();
      if (remaining.length === 0) {
        const t = tx.select().from(titles).where(eq(titles.id, link.titleId)).get();
        if (t && !t.removedFromArr) {
          tx.update(titles).set({ removedFromArr: true }).where(eq(titles.id, link.titleId)).run();
          result.removed++;
        }
      }
    }
    return result;
  });
}

export async function syncAll(db: Db, http: HttpFetch): Promise<Record<number, SyncResult | { error: string }>> {
  const out: Record<number, SyncResult | { error: string }> = {};
  const enabled = db.select().from(connectors).where(eq(connectors.enabled, true)).all();
  for (const c of enabled) {
    try {
      const items = await getConnectorDefinition(c.type).create({ url: c.url, apiKey: c.apiKey }, http).fetchLibrary();
      const res = syncConnector(db, c.id, items);
      db.update(connectors)
        .set({ lastSyncAt: new Date().toISOString(), lastError: null })
        .where(eq(connectors.id, c.id))
        .run();
      out[c.id] = res;
    } catch (err) {
      const message = errorMessage(err);
      db.update(connectors).set({ lastError: message }).where(eq(connectors.id, c.id)).run();
      out[c.id] = { error: message };
    }
  }
  return out;
}
