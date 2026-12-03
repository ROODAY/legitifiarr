import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/db.js';
import { connectors, episodes, offers, priceSources, titles } from '../../src/db/schema.js';
import { syncConnector } from '../../src/library/sync.js';
import { getSummary, listTitles } from '../../src/library/status.js';
import { createPurchase } from '../../src/ownership/purchases.js';

const NOW = new Date('2026-12-03T00:00:00Z');

function setup(): Db {
  const db = openDb(':memory:');
  db.insert(connectors).values({ type: 'radarr', name: 'c', url: 'http://c', apiKey: 'k' }).run();
  db.insert(priceSources).values({ type: 'test', name: 's', enabled: true, config: {} }).run();
  syncConnector(db, 1, [
    { kind: 'movie', arrId: 1, title: 'Alpha', year: 2000, tmdbId: 1, imdbId: null },
    { kind: 'movie', arrId: 2, title: 'Beta', year: 2001, tmdbId: 2, imdbId: null },
    { kind: 'movie', arrId: 3, title: 'Gamma', year: 2002, tmdbId: 3, imdbId: null },
  ]);
  return db;
}

const idOf = (db: Db, name: string) => db.select().from(titles).all().find((t) => t.title === name)!.id;

function addOffer(db: Db, titleId: number, priceMinor: number): void {
  db.insert(offers).values({
    titleId, priceSourceId: 1, store: 'S', listingTitle: 'L', format: 'bluray', condition: 'new',
    priceMinor, currency: 'USD', country: 'US', url: 'http://x', coverage: { kind: 'movie' },
    confidence: 'high', fetchedAt: '2026-12-01',
  }).run();
}

describe('status and summary', () => {
  it('summary excludes series with nothing aired yet', () => {
    const db = setup();
    syncConnector(db, 1, [
      { kind: 'movie', arrId: 1, title: 'Alpha', year: 2000, tmdbId: 1, imdbId: null },
      {
        kind: 'series', arrId: 9, title: 'Future', year: 2030, tvdbId: 9, tmdbId: null, imdbId: null,
        episodes: [{ season: 1, episode: 1, name: 'Pilot', airDate: '2030-01-01' }],
      },
    ]);
    const s = getSummary(db, NOW);
    expect(s).toMatchObject({ titleCount: 1, atTargetCount: 0 });
    expect(listTitles(db, {}, NOW).some((i) => i.title === 'Future')).toBe(true);
  });

  it('offers from disabled price sources do not count', () => {
    const db = setup();
    addOffer(db, idOf(db, 'Alpha'), 1000);
    expect(getSummary(db, NOW).costToGoMinor).toBe(1000);
    db.update(priceSources).set({ enabled: false }).run();
    const s = getSummary(db, NOW);
    expect(s.costToGoMinor).toBe(0);
    expect(s.titlesWithoutPrice).toBe(3);
  });

  it('summary counts titles without price', () => {
    const db = openDb(':memory:');
    db.insert(connectors).values({ type: 'radarr', name: 'c', url: 'http://c', apiKey: 'k' }).run();
    db.insert(priceSources).values({ type: 'test', name: 's', enabled: true, config: {} }).run();
    syncConnector(db, 1, [
      { kind: 'movie', arrId: 1, title: 'Alpha', year: 2000, tmdbId: 1, imdbId: null },
      { kind: 'movie', arrId: 2, title: 'Beta', year: 2001, tmdbId: 2, imdbId: null },
    ]);
    addOffer(db, idOf(db, 'Alpha'), 1000);
    const s = getSummary(db, NOW);
    expect(s).toMatchObject({ titleCount: 2, atTargetCount: 0, percentLegit: 0, costToGoMinor: 1000, titlesWithoutPrice: 1, currency: 'USD' });
  });

  it('spentMinor sums prices paid and percentLegit rounds', () => {
    const db = setup();
    createPurchase(db, { titleId: idOf(db, 'Alpha'), format: 'dvd', pricePaidMinor: 500 });
    createPurchase(db, { titleId: idOf(db, 'Beta'), format: 'dvd', pricePaidMinor: 700 });
    const s = getSummary(db, NOW);
    expect(s.spentMinor).toBe(1200);
    expect(s.atTargetCount).toBe(2);
    expect(s.percentLegit).toBe(66.7);
  });

  it('listTitles sort cost puts null last', () => {
    const db = setup();
    addOffer(db, idOf(db, 'Alpha'), 3000);
    addOffer(db, idOf(db, 'Gamma'), 1000);
    expect(listTitles(db, { sort: 'cost' }, NOW).map((t) => t.title)).toEqual(['Gamma', 'Alpha', 'Beta']);
    expect(listTitles(db, { sort: 'cost', dir: 'desc' }, NOW).map((t) => t.title)).toEqual(['Alpha', 'Gamma', 'Beta']);
  });

  it('listTitles filters by search and hides removed titles without purchases', () => {
    const db = setup();
    expect(listTitles(db, { search: 'ALP' }, NOW).map((t) => t.title)).toEqual(['Alpha']);
    syncConnector(db, 1, []);
    expect(listTitles(db, {}, NOW)).toHaveLength(0);
    createPurchase(db, { titleId: idOf(db, 'Beta'), format: 'dvd' });
    expect(listTitles(db, {}, NOW).map((t) => t.title)).toEqual(['Beta']);
  });

  it('listTitles reports owned formats in FORMATS order', () => {
    const db = setup();
    createPurchase(db, { titleId: idOf(db, 'Alpha'), format: 'digital_hd' });
    createPurchase(db, { titleId: idOf(db, 'Alpha'), format: 'dvd' });
    const sid = db.insert(titles).values({ kind: 'series', title: 'Show', tvdbId: 9 }).returning().get().id;
    const eps = [1, 2].map((e) => db.insert(episodes).values({ titleId: sid, season: 1, episode: e, name: 'E', airDate: '2020-01-01' }).returning().get().id);
    createPurchase(db, { titleId: sid, format: 'digital_hd', episodeIds: [eps[0]!] });
    createPurchase(db, { titleId: sid, format: 'dvd', episodeIds: [eps[1]!] });
    createPurchase(db, { titleId: sid, format: 'bluray', episodeIds: [] });
    const by = (n: string) => listTitles(db, {}, NOW).find((t) => t.title === n)!;
    expect(by('Alpha').ownedFormats).toEqual(['dvd', 'digital_hd']);
    expect(by('Show').ownedFormats).toEqual(['dvd', 'digital_hd']);
    expect(by('Beta').ownedFormats).toEqual([]);
  });
});
