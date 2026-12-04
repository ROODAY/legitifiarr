import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MARKET } from '../../src/domain/market.js';
import { ebayCondition } from '../../src/sources/ebay.js';
import { getSourceDefinition } from '../../src/sources/registry.js';
import type { TitleQuery } from '../../src/sources/types.js';

const fixture = (n: string) => readFileSync(new URL(`../fixtures/ebay/${n}`, import.meta.url), 'utf8');

interface Call { url: string; init?: RequestInit }
function fakeFetch(search: string, calls: Call[] = []) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return new Response(url.includes('/oauth2/token') ? fixture('token.json') : search, { status: 200 });
  }) as typeof fetch;
}

const cfg = { clientId: 'id', clientSecret: 'secret' };
const office: TitleQuery = {
  titleId: 1, kind: 'series', title: 'The Office', year: 2005, tmdbId: null, tvdbId: 73244, imdbId: null,
  market: DEFAULT_MARKET,
};
const dune: TitleQuery = { ...office, kind: 'movie', title: 'Dune', year: 2021, tvdbId: null, tmdbId: 438631 };

describe('ebay source', () => {
  it('requests the token once across two searches', async () => {
    const calls: Call[] = [];
    const src = getSourceDefinition('ebay').create(cfg, fakeFetch(fixture('search-office.json'), calls));
    await src.search(office);
    await src.search(office);
    const tokenCalls = calls.filter((c) => c.url.includes('/oauth2/token'));
    expect(tokenCalls).toHaveLength(1);
    const init = tokenCalls[0]!.init!;
    expect((init.headers as Record<string, string>)['Authorization']).toBe(
      `Basic ${Buffer.from('id:secret').toString('base64')}`,
    );
    expect(String(init.body)).toBe(
      'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
    );
    expect(calls.filter((c) => c.url.includes('item_summary'))).toHaveLength(2);
  });

  it('maps series offers, includes shipping, drops junk', async () => {
    const src = getSourceDefinition('ebay').create(cfg, fakeFetch(fixture('search-office.json')));
    const offers = await src.search(office);
    expect(offers.map((o) => [o.format, o.coverage, o.priceMinor, o.condition, o.confidence])).toEqual([
      ['dvd', { kind: 'complete_series' }, 5499, 'used', 'high'],
      ['bluray', { kind: 'seasons', seasons: [1, 2, 3] }, 3450, 'new', 'high'],
      ['dvd', { kind: 'seasons', seasons: [1, 2] }, 1649, 'used', 'high'],
      ['dvd', null, 2000, 'used', 'low'],
    ]);
    expect(offers.every((o) => o.store === 'eBay' && o.currency === 'USD')).toBe(true);
    expect(offers[0]!.url).toBe('https://www.ebay.com/itm/110000000001');
  });

  it('maps movie offers with a mix of formats and confidence', async () => {
    const src = getSourceDefinition('ebay').create(cfg, fakeFetch(fixture('search-dune.json')));
    const offers = await src.search(dune);
    expect(offers.map((o) => [o.format, o.priceMinor, o.confidence])).toEqual([
      ['uhd_bluray', 2899, 'high'],
      ['bluray', 950, 'high'],
      ['dvd', 600, 'low'],
      ['dvd', 1800, 'low'],
    ]);
  });

  it('sends marketplace header and search params per market', async () => {
    const calls: Call[] = [];
    const src = getSourceDefinition('ebay').create(cfg, fakeFetch('{}', calls));
    await src.search(dune);
    await src.search({ ...dune, market: { country: 'GB', currency: 'GBP', language: 'en' } });
    const searches = calls.filter((c) => c.url.includes('item_summary'));
    const hdr = (c: Call) => (c.init!.headers as Record<string, string>)['X-EBAY-C-MARKETPLACE-ID'];
    expect(hdr(searches[0]!)).toBe('EBAY_US');
    expect(hdr(searches[1]!)).toBe('EBAY_GB');
    const u = new URL(searches[0]!.url);
    expect(u.searchParams.get('category_ids')).toBe('617');
    expect(u.searchParams.get('filter')).toBe('buyingOptions:{FIXED_PRICE},deliveryCountry:US');
    expect(u.searchParams.get('limit')).toBe('50');
  });

  it('declares supported countries; test() fetches a token; errors throw', async () => {
    const def = getSourceDefinition('ebay');
    expect(def.supportedCountries).toEqual(['US', 'GB', 'CA', 'AU', 'DE']);
    const calls: Call[] = [];
    await def.create(cfg, fakeFetch('{}', calls)).test();
    expect(calls).toHaveLength(1);
    const bad = (async () => new Response('', { status: 401 })) as typeof fetch;
    await expect(def.create(cfg, bad).test()).rejects.toThrow('eBay returned HTTP 401');
  });
});

describe('ebayCondition', () => {
  it('uses the condition id when present: 1000-1999 is new', () => {
    expect(ebayCondition({ conditionId: '1000', condition: 'Brand New' })).toBe('new');
    expect(ebayCondition({ conditionId: '1500', condition: 'New other (see details)' })).toBe('new');
    expect(ebayCondition({ conditionId: '2750', condition: 'Like New' })).toBe('used');
    expect(ebayCondition({ conditionId: '3000', condition: 'Used' })).toBe('used');
  });
  it('falls back to the condition text', () => {
    expect(ebayCondition({ condition: 'Brand New' })).toBe('new');
    expect(ebayCondition({ condition: 'New' })).toBe('new');
    expect(ebayCondition({ condition: 'Like New' })).toBe('used');
    expect(ebayCondition({ condition: 'Newish' })).toBe('used');
    expect(ebayCondition({})).toBe('used');
  });
});
