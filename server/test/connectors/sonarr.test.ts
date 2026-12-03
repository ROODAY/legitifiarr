import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getConnectorDefinition } from '../../src/connectors/registry.js';

const fx = (n: string) => readFileSync(new URL(`../fixtures/sonarr/${n}`, import.meta.url), 'utf8');

function fakeFetch(status = 200) {
  const calls: { url: string; key: string | null }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, key: new Headers(init?.headers).get('X-Api-Key') });
    if (status !== 200) return new Response('nope', { status });
    if (url.endsWith('/api/v3/system/status')) return new Response('{"version":"4.0.0"}', { status });
    if (url.endsWith('/api/v3/series')) return new Response(fx('series.json'), { status });
    if (url.endsWith('/api/v3/episode?seriesId=11')) return new Response(fx('episodes-1.json'), { status });
    if (url.endsWith('/api/v3/episode?seriesId=12')) return new Response(fx('episodes-2.json'), { status });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}

describe('sonarr connector', () => {
  it('maps series and episodes and sends the api key', async () => {
    const { f, calls } = fakeFetch();
    const c = getConnectorDefinition('sonarr').create({ url: 'http://sonarr:8989/', apiKey: 'k3y' }, f);
    const lib = await c.fetchLibrary();
    expect(lib).toHaveLength(2);
    const [bb, sev] = lib;
    expect(bb).toMatchObject({ kind: 'series', arrId: 11, title: 'Breaking Bad', year: 2008, tvdbId: 81189, tmdbId: 1396, imdbId: 'tt0903747',
      posterUrl: 'https://artworks.thetvdb.com/banners/posters/81189-10.jpg' });
    expect(bb.kind === 'series' && bb.episodes).toHaveLength(3);
    expect(bb.kind === 'series' && bb.episodes[0]).toEqual({ season: 1, episode: 1, name: 'Pilot', airDate: '2008-01-21T02:00:00Z' });
    expect(sev).toMatchObject({ tvdbId: 371980, tmdbId: null, posterUrl: null });
    expect(sev.kind === 'series' && sev.episodes).toHaveLength(2);
    expect(sev.kind === 'series' && sev.episodes[1].airDate).toBeNull();
    expect(calls.every((c) => c.key === 'k3y')).toBe(true);
    expect(calls[0].url).toBe('http://sonarr:8989/api/v3/series');
  });

  it('testConnection hits system/status', async () => {
    const { f, calls } = fakeFetch();
    await getConnectorDefinition('sonarr').create({ url: 'http://s', apiKey: 'k' }, f).testConnection();
    expect(calls[0].url).toBe('http://s/api/v3/system/status');
  });

  it('rejects on 401', async () => {
    const { f } = fakeFetch(401);
    const c = getConnectorDefinition('sonarr').create({ url: 'http://s', apiKey: 'bad' }, f);
    await expect(c.fetchLibrary()).rejects.toThrow('Sonarr returned HTTP 401');
  });

  it('rejects unknown type', () => {
    expect(() => getConnectorDefinition('plex')).toThrow('unknown connector type: plex');
  });
});
