import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/db.js';
import { connectors, episodes, purchaseEpisodes, purchases, titleLinks, titles } from '../../src/db/schema.js';
import type { LibraryItem, LibraryMovie, LibrarySeries } from '../../src/connectors/types.js';
import { syncAll, syncConnector } from '../../src/library/sync.js';

function setup(types: string[] = ['radarr', 'radarr']): Db {
  const db = openDb(':memory:');
  for (const [i, type] of types.entries()) {
    db.insert(connectors).values({ type, name: `c${i + 1}`, url: `http://c${i + 1}`, apiKey: 'k' }).run();
  }
  return db;
}

const movie = (arrId: number, tmdbId: number, title = 'The Matrix'): LibraryMovie => ({
  kind: 'movie', arrId, title, year: 1999, tmdbId, imdbId: null, posterUrl: null,
});
const series = (eps: [number, number][]): LibrarySeries => ({
  kind: 'series', arrId: 5, title: 'Show', year: 2020, tvdbId: 77, tmdbId: null, imdbId: null, posterUrl: null,
  episodes: eps.map(([season, episode]) => ({ season, episode, name: `E${season}x${episode}`, airDate: null })),
});

describe('syncConnector', () => {
  it('dedupes a movie across two radarr instances', () => {
    const db = setup();
    syncConnector(db, 1, [movie(10, 603)]);
    syncConnector(db, 2, [movie(99, 603)]);
    expect(db.select().from(titles).all()).toHaveLength(1);
    expect(db.select().from(titleLinks).all().map((l) => [l.connectorId, l.arrId])).toEqual([[1, 10], [2, 99]]);
  });

  it('stores the poster and keeps it when another instance has none', () => {
    const db = setup();
    const poster = () => db.select().from(titles).get()!.posterUrl;
    syncConnector(db, 1, [{ ...movie(10, 603), posterUrl: 'https://img/a.jpg' }]);
    expect(poster()).toBe('https://img/a.jpg');
    syncConnector(db, 2, [movie(99, 603)]);
    expect(poster()).toBe('https://img/a.jpg');
    syncConnector(db, 2, [{ ...movie(99, 603), posterUrl: 'https://img/b.jpg' }]);
    expect(poster()).toBe('https://img/b.jpg');
  });

  it('keeps purchases across re-sync', () => {
    const db = setup(['sonarr']);
    const items: LibraryItem[] = [series([[1, 1], [1, 2]])];
    syncConnector(db, 1, items);
    const ep = db.select().from(episodes).where(eq(episodes.episode, 1)).get()!;
    const p = db
      .insert(purchases)
      .values({ titleId: ep.titleId, format: 'dvd', createdAt: '2026-01-01' })
      .returning()
      .get();
    db.insert(purchaseEpisodes).values({ purchaseId: p.id, episodeId: ep.id }).run();
    syncConnector(db, 1, items);
    expect(db.select().from(purchases).all()).toHaveLength(1);
    expect(db.select().from(purchaseEpisodes).all()).toEqual([{ purchaseId: p.id, episodeId: ep.id }]);
    expect(db.select().from(episodes).where(eq(episodes.episode, 1)).get()!.id).toBe(ep.id);
  });

  it('flags titles removed from arr', () => {
    const db = setup();
    syncConnector(db, 1, [movie(10, 603)]);
    syncConnector(db, 2, [movie(11, 603)]);
    const r1 = syncConnector(db, 1, []);
    expect(r1.removed).toBe(0);
    expect(db.select().from(titleLinks).all()).toHaveLength(1);
    expect(db.select().from(titles).get()!.removedFromArr).toBe(false);
    const r2 = syncConnector(db, 2, []);
    expect(r2.removed).toBe(1);
    expect(db.select().from(titleLinks).all()).toHaveLength(0);
    expect(db.select().from(titles).get()!.removedFromArr).toBe(true);
    const r3 = syncConnector(db, 1, [movie(10, 603)]);
    expect(r3.updated).toBe(1);
    expect(db.select().from(titles).get()!.removedFromArr).toBe(false);
  });

  it('new episode appears as new row and missing episode is marked removed', () => {
    const db = setup(['sonarr']);
    syncConnector(db, 1, [series([[1, 1], [1, 2]])]);
    const res = syncConnector(db, 1, [series([[1, 2], [1, 3]])]);
    expect(res).toEqual({ added: 0, updated: 1, removed: 0 });
    const rows = db.select().from(episodes).all();
    expect(rows.map((e) => [e.episode, e.removed])).toEqual([[1, true], [2, false], [3, false]]);
  });
});

describe('syncAll', () => {
  it('failed fetch leaves library unchanged and records error', async () => {
    const db = setup();
    syncConnector(db, 1, [movie(10, 603)]);
    const f = (async () => {
      throw new Error('boom');
    }) as typeof fetch;
    const res = await syncAll(db, f);
    expect(res[1]).toEqual({ error: 'boom' });
    expect(db.select().from(titles).all()).toHaveLength(1);
    expect(db.select().from(connectors).where(eq(connectors.id, 1)).get()!.lastError).toContain('boom');
  });

  it('records success and clears error', async () => {
    const db = setup(['radarr']);
    db.update(connectors).set({ lastError: 'old' }).run();
    const body = JSON.stringify([{ id: 1, title: 'M', year: 2000, tmdbId: 5, imdbId: 'tt1' }]);
    const f = (async () => new Response(body, { status: 200 })) as typeof fetch;
    const res = await syncAll(db, f);
    expect(res[1]).toEqual({ added: 1, updated: 0, removed: 0 });
    const c = db.select().from(connectors).get()!;
    expect(c.lastError).toBeNull();
    expect(c.lastSyncAt).not.toBeNull();
  });
});
