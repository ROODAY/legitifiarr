import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MARKET } from '../../src/domain/market.js';
import { getSourceDefinition } from '../../src/sources/registry.js';
import type { TitleQuery } from '../../src/sources/types.js';

const fixture = (n: string) => readFileSync(new URL(`../fixtures/itunes/${n}`, import.meta.url), 'utf8');

function fakeFetch(body: string, urls: string[] = []) {
  return (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response(body, { status: 200 });
  }) as typeof fetch;
}

const base: TitleQuery = {
  titleId: 1, kind: 'movie', title: 'Dune', year: 2021, tmdbId: 438631, tvdbId: null, imdbId: null,
  market: DEFAULT_MARKET,
};

describe('itunes source', () => {
  it('maps movie offers with integer minor prices and confidence', async () => {
    const urls: string[] = [];
    const src = getSourceDefinition('itunes').create({}, fakeFetch(fixture('movie-dune.json'), urls));
    const offers = await src.search(base);
    expect(urls[0]).toBe(
      'https://itunes.apple.com/search?term=Dune&media=movie&entity=movie&country=us&limit=25',
    );
    const high = offers.filter((o) => o.confidence === 'high');
    expect(high.map((o) => [o.format, o.priceMinor, o.currency])).toEqual([
      ['digital_hd', 1999, 'USD'],
      ['digital_sd', 1499, 'USD'],
    ]);
    expect(high.every((o) => Number.isInteger(o.priceMinor) && o.store === 'Apple TV')).toBe(true);
    expect(high[0]!.coverage).toEqual({ kind: 'movie' });
    expect(high[0]!.url).toContain('itunes.apple.com');
    // 1984 remake is low confidence; "Dune: Part Two" is dropped; zero-priced listing yields nothing
    expect(offers.filter((o) => o.confidence === 'low')).toHaveLength(2);
    expect(offers).toHaveLength(4);
  });

  it('maps series seasons', async () => {
    const urls: string[] = [];
    const src = getSourceDefinition('itunes').create({}, fakeFetch(fixture('tv-breaking-bad.json'), urls));
    const offers = await src.search({
      ...base, kind: 'series', title: 'Breaking Bad', year: 2008, tmdbId: null, tvdbId: 81189,
    });
    expect(urls[0]).toContain('media=tvShow&entity=tvSeason');
    const hd = offers.filter((o) => o.format === 'digital_hd');
    expect(hd.map((o) => o.coverage)).toEqual([
      { kind: 'seasons', seasons: [5] },
      { kind: 'seasons', seasons: [4] },
      { kind: 'seasons', seasons: [1, 2] },
    ]);
    expect(hd.every((o) => o.confidence === 'high')).toBe(true);
  });

  it('test() rejects on non-200', async () => {
    const f = (async () => new Response('', { status: 500 })) as typeof fetch;
    await expect(getSourceDefinition('itunes').create({}, f).test()).rejects.toThrow('HTTP 500');
  });
});
