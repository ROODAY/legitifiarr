import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/db.js';
import { connectors, episodes, purchaseEpisodes, purchases, titles } from '../../src/db/schema.js';
import type { LibrarySeries } from '../../src/connectors/types.js';
import { syncConnector } from '../../src/library/sync.js';
import { getTitleStatus } from '../../src/library/status.js';
import { bulkMarkOwned, createPurchase, extendSeason } from '../../src/ownership/purchases.js';

const NOW = new Date('2026-12-03T00:00:00Z');

const show = (eps: [number, number][]): LibrarySeries => ({
  kind: 'series', arrId: 5, title: 'Show', year: 2020, tvdbId: 77, tmdbId: null, imdbId: null,
  episodes: eps.map(([season, episode]) => ({ season, episode, name: `E${season}x${episode}`, airDate: '2020-01-01' })),
});

function setup(): { db: Db; titleId: number } {
  const db = openDb(':memory:');
  db.insert(connectors).values({ type: 'sonarr', name: 'c', url: 'http://c', apiKey: 'k' }).run();
  syncConnector(db, 1, [show([[1, 1], [1, 2], [2, 1]])]);
  return { db, titleId: db.select().from(titles).get()!.id };
}

const ownedEpisodes = (db: Db, purchaseId: number) =>
  db.select({ s: episodes.season, e: episodes.episode }).from(purchaseEpisodes)
    .innerJoin(episodes, eq(episodes.id, purchaseEpisodes.episodeId))
    .where(eq(purchaseEpisodes.purchaseId, purchaseId)).all();

describe('purchases', () => {
  it('createPurchase by seasons marks only the S1 episodes', () => {
    const { db, titleId } = setup();
    const id = createPurchase(db, { titleId, format: 'dvd', coverage: { kind: 'seasons', seasons: [1] } });
    expect(ownedEpisodes(db, id).sort((a, b) => a.e - b.e)).toEqual([{ s: 1, e: 1 }, { s: 1, e: 2 }]);
  });

  it('createPurchase on a series needs coverage or episodeIds', () => {
    const { db, titleId } = setup();
    expect(() => createPurchase(db, { titleId, format: 'dvd' })).toThrow('series purchase needs coverage or episodeIds');
  });

  it('createPurchase rejects episodeIds that do not belong to the title', () => {
    const { db, titleId } = setup();
    expect(() => createPurchase(db, { titleId, format: 'dvd', episodeIds: [9999] }))
      .toThrow(`episode 9999 does not belong to title ${titleId}`);
  });

  it('bulkMarkOwned marks whole series', () => {
    const { db, titleId } = setup();
    const [id] = bulkMarkOwned(db, { titleIds: [titleId], format: 'bluray' });
    expect(ownedEpisodes(db, id!)).toHaveLength(3);
    expect(getTitleStatus(db, titleId, NOW).state).toBe('at_target');
  });

  it('extendSeason covers gained episodes', () => {
    const { db, titleId } = setup();
    createPurchase(db, { titleId, format: 'bluray', store: 'Amazon', coverage: { kind: 'seasons', seasons: [1] } });
    syncConnector(db, 1, [show([[1, 1], [1, 2], [1, 3], [2, 1]])]);
    expect(getTitleStatus(db, titleId, NOW).partialSeasons).toEqual([1]);
    const id = extendSeason(db, { titleId, season: 1 });
    expect(id).not.toBeNull();
    const p = db.select().from(purchases).where(eq(purchases.id, id!)).get()!;
    expect(p.format).toBe('bluray');
    expect(p.store).toBe('Amazon');
    expect(p.pricePaidMinor).toBeNull();
    expect(ownedEpisodes(db, id!)).toEqual([{ s: 1, e: 3 }]);
    expect(getTitleStatus(db, titleId, NOW).partialSeasons).toEqual([]);
    expect(extendSeason(db, { titleId, season: 1 })).toBeNull();
  });
});
