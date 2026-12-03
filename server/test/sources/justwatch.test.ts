import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MARKET } from '../../src/domain/market.js';
import { getSourceDefinition } from '../../src/sources/registry.js';
import type { TitleQuery } from '../../src/sources/types.js';

const fixture = (n: string) => readFileSync(new URL(`../fixtures/justwatch/${n}`, import.meta.url), 'utf8');

function fakeFetch(body: string, calls: { url: string; init?: RequestInit }[] = [], status = 200) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(body, { status });
  }) as typeof fetch;
}

const base: TitleQuery = {
  titleId: 1, kind: 'movie', title: 'Dune', year: 2021, tmdbId: 438631, tvdbId: null, imdbId: null,
  market: DEFAULT_MARKET,
};

describe('justwatch source', () => {
  it('maps movie offers with high confidence, integer minor units and currency', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(fixture('search-dune.json'), calls));
    const offers = await src.search(base);
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.every((o) => o.confidence === 'high' && o.currency === 'USD')).toBe(true);
    expect(offers.every((o) => Number.isInteger(o.priceMinor) && o.priceMinor > 0)).toBe(true);
    expect(offers.every((o) => o.coverage?.kind === 'movie')).toBe(true);
    expect(new Set(offers.map((o) => o.store)).size).toBeGreaterThanOrEqual(2);
    const amazonHd = offers.find((o) => o.store === 'Amazon Video' && o.format === 'digital_hd');
    expect(amazonHd?.priceMinor).toBe(799);
    expect(amazonHd?.url).toContain('watch.amazon.com');
    // physical presentation types (DVD / Blu-ray) are not digital offers
    expect(offers.some((o) => o.store.includes('DVD'))).toBe(false);
    expect(new Set(offers.map((o) => o.format))).toEqual(
      new Set(['digital_sd', 'digital_hd', 'digital_uhd']),
    );
    // no duplicate store+format
    const keys = offers.map((o) => `${o.store}|${o.format}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('passes country and language as GraphQL variables', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(fixture('search-dune.json'), calls));
    await src.search(base);
    expect(calls[0]!.url).toBe('https://apis.justwatch.com/graphql');
    expect(calls[0]!.init?.method).toBe('POST');
    const body = JSON.parse(String(calls[0]!.init?.body));
    expect(body.variables).toMatchObject({ country: 'US', language: 'en', q: 'Dune' });
  });

  it('falls back to title/year match when ids do not match', async () => {
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(fixture('search-dune.json')));
    const offers = await src.search({ ...base, tmdbId: null });
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.every((o) => o.confidence === 'high')).toBe(true);
    const old = await src.search({ ...base, tmdbId: null, year: 1984 });
    expect(old.length).toBeGreaterThan(0);
    expect(old.every((o) => o.confidence === 'high')).toBe(true);
  });

  it('maps series offers to season and complete-series coverage', async () => {
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(fixture('search-breaking-bad.json')));
    const offers = await src.search({
      ...base, kind: 'series', title: 'Breaking Bad', year: 2008, tmdbId: null, tvdbId: 81189, imdbId: 'tt0903747',
    });
    const s1 = offers.filter((o) => o.coverage?.kind === 'seasons' && o.coverage.seasons[0] === 1);
    expect(s1.length).toBeGreaterThan(0);
    expect(s1.every((o) => o.confidence === 'high')).toBe(true);
    const amazonHd = s1.find((o) => o.store === 'Amazon Video' && o.format === 'digital_hd');
    expect(amazonHd?.priceMinor).toBe(799);
    expect(offers.some((o) => o.coverage?.kind === 'complete_series')).toBe(true);
    const seasonNums = new Set(
      offers.flatMap((o) => (o.coverage?.kind === 'seasons' ? o.coverage.seasons : [])),
    );
    expect(seasonNums).toEqual(new Set([1, 2, 3, 4, 5]));
  });

  it('does not return movies for a series query', async () => {
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(fixture('search-breaking-bad.json')));
    const offers = await src.search({
      ...base, kind: 'series', title: 'El Camino: A Breaking Bad Movie', year: 2019, tmdbId: 559969,
    });
    expect(offers).toEqual([]);
  });

  it('keeps the cheapest of duplicate offers and skips null prices', async () => {
    const offer = (price: number | null, url: string) => ({
      monetizationType: 'BUY', presentationType: 'HD', retailPriceValue: price, currency: 'EUR',
      standardWebURL: url, package: { clearName: 'Store' },
    });
    const body = JSON.stringify({ data: { popularTitles: { edges: [{ node: {
      objectType: 'MOVIE',
      content: { title: 'X', originalReleaseYear: 2000, externalIds: { imdbId: null, tmdbId: '5' } },
      offers: [offer(9.99, 'https://a'), offer(4.5, 'https://b'), offer(null, 'https://c')],
    } }] } } });
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(body));
    const offers = await src.search({ ...base, title: 'X', tmdbId: 5 });
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({ priceMinor: 450, currency: 'EUR', url: 'https://b' });
  });

  it('rejects on non-200', async () => {
    const src = getSourceDefinition('justwatch').create({}, fakeFetch('', [], 503));
    await expect(src.search(base)).rejects.toThrow('JustWatch returned HTTP 503');
  });

  it('rejects on GraphQL errors', async () => {
    const body = JSON.stringify({ errors: [{ message: 'bad query' }] });
    const src = getSourceDefinition('justwatch').create({}, fakeFetch(body));
    await expect(src.search(base)).rejects.toThrow('JustWatch error: bad query');
  });

  it('test() resolves on success and rejects on failure', async () => {
    const ok = getSourceDefinition('justwatch').create({}, fakeFetch(fixture('search-dune.json')));
    await expect(ok.test()).resolves.toBeUndefined();
    const bad = getSourceDefinition('justwatch').create({}, fakeFetch('', [], 500));
    await expect(bad.test()).rejects.toThrow('HTTP 500');
  });
});
