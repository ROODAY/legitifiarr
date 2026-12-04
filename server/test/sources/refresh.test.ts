import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { openDb, type Db } from '../../src/db/db.js';
import { offers, priceSources, titles } from '../../src/db/schema.js';
import { updateSettings } from '../../src/settings.js';
import { refreshStalePrices, refreshTitlePrices } from '../../src/sources/refresh.js';
import type { OfferInput, PriceSourceDefinition } from '../../src/sources/types.js';

const http = (async () => new Response('{}')) as typeof fetch;
const NOW = new Date('2026-12-03T12:00:00Z');

function offer(url: string, priceMinor = 999): OfferInput {
  return {
    store: 'Fake', listingTitle: 'Fake Movie', format: 'digital_hd', condition: null, priceMinor,
    currency: 'USD', url, coverage: { kind: 'movie' }, confidence: 'high',
  };
}

function def(type: string, search: () => Promise<OfferInput[]>, countries: string[] | 'any' = 'any'): PriceSourceDefinition {
  return {
    type, label: type, kinds: ['digital'], supportedCountries: countries, configFields: [],
    create: () => ({ test: async () => {}, search }),
  };
}

function addSource(db: Db, type: string): number {
  return db.insert(priceSources).values({ type, name: type, enabled: true, config: {} }).returning().get().id;
}

function addTitle(db: Db, tmdbId: number, pricesFetchedAt: string | null = null): number {
  return db.insert(titles)
    .values({ kind: 'movie', title: `Movie ${tmdbId}`, year: 2000, tmdbId, pricesFetchedAt })
    .returning().get().id;
}

function addOffer(db: Db, titleId: number, priceSourceId: number, url: string, extra: Partial<typeof offers.$inferInsert> = {}) {
  db.insert(offers).values({
    titleId, priceSourceId, store: 'Old', listingTitle: 'Old', format: 'dvd', priceMinor: 100, currency: 'USD',
    country: 'US', url, coverage: { kind: 'movie' }, confidence: 'high', fetchedAt: '2026-01-01T00:00:00Z', ...extra,
  }).run();
}

describe('refreshTitlePrices', () => {
  it('failing source keeps its old offers and others still refresh', async () => {
    const db = openDb(':memory:');
    const t = addTitle(db, 1);
    const bad = addSource(db, 'bad');
    const good = addSource(db, 'good');
    addOffer(db, t, bad, 'http://old-bad');
    addOffer(db, t, good, 'http://old-good');
    const defs = [def('bad', async () => { throw new Error('boom'); }), def('good', async () => [offer('http://new-good')])];

    const res = await refreshTitlePrices(db, t, http, NOW, defs);

    expect(res).toEqual([
      { priceSourceId: bad, ok: false, count: 0, error: 'boom' },
      { priceSourceId: good, ok: true, count: 1 },
    ]);
    expect(db.select().from(offers).where(eq(offers.priceSourceId, bad)).all().map((o) => o.url)).toEqual(['http://old-bad']);
    expect(db.select().from(offers).where(eq(offers.priceSourceId, good)).all().map((o) => [o.url, o.country, o.fetchedAt]))
      .toEqual([['http://new-good', 'US', NOW.toISOString()]]);
    const badRow = db.select().from(priceSources).where(eq(priceSources.id, bad)).get()!;
    expect(badRow.lastError).toBe('boom');
    expect(badRow.lastErrorAt).toBe(NOW.toISOString());
    const goodRow = db.select().from(priceSources).where(eq(priceSources.id, good)).get()!;
    expect(goodRow.lastSuccessAt).toBe(NOW.toISOString());
    expect(goodRow.lastError).toBeNull();
    expect(db.select().from(titles).where(eq(titles.id, t)).get()!.pricesFetchedAt).toBe(NOW.toISOString());
  });

  it('stamps pricesFetchedAt only when at least one source succeeded', async () => {
    const db = openDb(':memory:');
    const t = addTitle(db, 1);
    await refreshTitlePrices(db, t, http, NOW, []);
    const stamp = () => db.select().from(titles).where(eq(titles.id, t)).get()!.pricesFetchedAt;
    expect(stamp()).toBeNull(); // no enabled sources

    addSource(db, 'bad');
    await refreshTitlePrices(db, t, http, NOW, [def('bad', async () => { throw new Error('boom'); })]);
    expect(stamp()).toBeNull(); // all failed

    addSource(db, 'good');
    await refreshTitlePrices(db, t, http, NOW, [
      def('bad', async () => { throw new Error('boom'); }), def('good', async () => []),
    ]);
    expect(stamp()).toBe(NOW.toISOString());
  });

  it('confirmed coverage survives refresh', async () => {
    const db = openDb(':memory:');
    const t = addTitle(db, 1);
    const s = addSource(db, 'good');
    addOffer(db, t, s, 'http://same', { coverage: { kind: 'seasons', seasons: [2] }, userConfirmed: true });
    addOffer(db, t, s, 'http://other', { userConfirmed: false });
    await refreshTitlePrices(db, t, http, NOW, [def('good', async () => [offer('http://same', 555), offer('http://other')])]);
    const rows = db.select().from(offers).all();
    const same = rows.find((o) => o.url === 'http://same')!;
    expect(same).toMatchObject({ priceMinor: 555, userConfirmed: true, coverage: { kind: 'seasons', seasons: [2] } });
    expect(rows.find((o) => o.url === 'http://other')).toMatchObject({ userConfirmed: false, coverage: { kind: 'movie' } });
  });

  it('skips sources that do not support the market', async () => {
    const db = openDb(':memory:');
    const t = addTitle(db, 1);
    const s = addSource(db, 'gb');
    addOffer(db, t, s, 'http://old');
    let called = false;
    const res = await refreshTitlePrices(db, t, http, NOW, [def('gb', async () => { called = true; return []; }, ['GB'])]);
    expect(called).toBe(false);
    expect(res).toEqual([{ priceSourceId: s, ok: false, count: 0, error: 'not available in US' }]);
    expect(db.select().from(offers).all().map((o) => o.url)).toEqual(['http://old']);
    expect(db.select().from(priceSources).get()!.lastError).toBeNull();
  });

  it('reports unknown source types without touching the DB', async () => {
    const db = openDb(':memory:');
    const t = addTitle(db, 1);
    const s = addSource(db, 'nope');
    const res = await refreshTitlePrices(db, t, http, NOW, []);
    expect(res).toEqual([{ priceSourceId: s, ok: false, count: 0, error: 'unknown price source type: nope' }]);
    expect(db.select().from(priceSources).get()!.lastError).toBeNull();
  });
});

describe('title query', () => {
  it('passes longer library titles of the same kind as otherTitles', async () => {
    const db = openDb(':memory:');
    const cars = db.insert(titles).values({ kind: 'movie', title: 'Cars', year: 2006, tmdbId: 1 }).returning().get().id;
    db.insert(titles).values({ kind: 'movie', title: 'Cars 2', year: 2011, tmdbId: 2 }).run();
    db.insert(titles).values({ kind: 'movie', title: 'Carsick', year: 2020, tmdbId: 3 }).run();
    db.insert(titles).values({ kind: 'series', title: 'Cars Toons', year: 2008, tvdbId: 4 }).run();
    addSource(db, 'spy');
    let seen: string[] | undefined;
    const spy = def('spy', async () => []);
    spy.create = () => ({ test: async () => {}, search: async (q) => { seen = q.otherTitles; return []; } });
    await refreshTitlePrices(db, cars, http, NOW, [spy]);
    expect(seen).toEqual(['Cars 2']);
  });
});

describe('per-source limits', () => {
  it('skips sources that do not search this kind of title', async () => {
    const db = openDb(':memory:');
    const movieId = addTitle(db, 1);
    addSource(db, 'tvonly');
    let calls = 0;
    const tvOnly = { ...def('tvonly', async () => { calls++; return [offer('u1')]; }), titleKinds: ['series'] } as PriceSourceDefinition;
    expect(await refreshTitlePrices(db, movieId, http, NOW, [tvOnly])).toEqual([]);
    expect(calls).toBe(0);
  });

  it("honours a source's own minimum interval between calls", async () => {
    vi.useFakeTimers();
    try {
      const db = openDb(':memory:');
      addTitle(db, 1);
      addTitle(db, 2);
      addSource(db, 'slow');
      const starts: number[] = [];
      const slow: PriceSourceDefinition = {
        ...def('slow', async () => []),
        minIntervalMs: 5000,
        create: (_c, f) => ({ test: async () => {}, search: async () => { await f('https://slow.example/x'); return []; } }),
      };
      const fetcher = (async () => { starts.push(Date.now()); return new Response('{}'); }) as typeof fetch;
      const run = refreshStalePrices(db, fetcher, NOW, [slow]);
      await vi.advanceTimersByTimeAsync(6000);
      expect(await run).toBe(2);
      expect(starts).toHaveLength(2);
      expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(5000);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('refreshStalePrices', () => {
  it('picks oldest first and respects batch', async () => {
    const db = openDb(':memory:');
    updateSettings(db, { priceRefreshBatch: 2, priceStaleDays: 7 });
    const fresh = addTitle(db, 1, '2026-12-02T00:00:00Z');
    const older = addTitle(db, 2, '2026-11-01T00:00:00Z');
    const never = addTitle(db, 3, null);
    const oldest = addTitle(db, 4, '2026-10-01T00:00:00Z');
    const removed = addTitle(db, 5, null);
    db.update(titles).set({ removedFromArr: true }).where(eq(titles.id, removed)).run();
    addSource(db, 'good');
    const seen: string[] = [];
    const defs = [{ ...def('good', async () => []), create: () => ({ test: async () => {}, search: async (q: { titleId: number }) => { seen.push(String(q.titleId)); return []; } }) }] as PriceSourceDefinition[];

    expect(await refreshStalePrices(db, http, NOW, defs)).toBe(2);
    expect(seen).toEqual([String(never), String(oldest)]);

    expect(await refreshStalePrices(db, http, NOW, defs)).toBe(1);
    expect(seen.slice(2)).toEqual([String(older)]);
    expect(await refreshStalePrices(db, http, NOW, defs)).toBe(0);
    expect(fresh).toBeGreaterThan(0);
  });

  it('all: refreshes every stale title regardless of batch size', async () => {
    const db = openDb(':memory:');
    updateSettings(db, { priceRefreshBatch: 1, priceStaleDays: 7 });
    addTitle(db, 1, '2026-12-02T00:00:00Z');
    addTitle(db, 2, null);
    addTitle(db, 3, '2026-10-01T00:00:00Z');
    addTitle(db, 4, null);
    addSource(db, 'good');
    expect(await refreshStalePrices(db, http, NOW, [def('good', async () => [])], { all: true })).toBe(3);
  });

  it('one title throwing does not abort the batch', async () => {
    const db = openDb(':memory:');
    updateSettings(db, { priceRefreshBatch: 5 });
    const first = addTitle(db, 1);
    const second = addTitle(db, 2);
    addSource(db, 'good');
    let calls = 0;
    const d = def('good', async () => []);
    // First title's lookup throws outside the per-source try block.
    Object.defineProperty(d, 'supportedCountries', {
      get() {
        if (calls++ === 0) throw new Error('kaboom');
        return 'any';
      },
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await refreshStalePrices(db, http, NOW, [d])).toBe(2);
    log.mockRestore();
    const stamp = (id: number) => db.select().from(titles).where(eq(titles.id, id)).get()!.pricesFetchedAt;
    expect(stamp(first)).toBeNull();
    expect(stamp(second)).toBe(NOW.toISOString());
  });
});
