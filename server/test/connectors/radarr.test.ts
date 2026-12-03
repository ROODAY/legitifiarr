import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getConnectorDefinition } from '../../src/connectors/registry.js';

const body = readFileSync(new URL('../fixtures/radarr/movie.json', import.meta.url), 'utf8');

describe('radarr connector', () => {
  it('maps movies', async () => {
    const calls: { url: string; key: string | null }[] = [];
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), key: new Headers(init?.headers).get('X-Api-Key') });
      return new Response(body, { status: 200 });
    }) as typeof fetch;
    const c = getConnectorDefinition('radarr').create({ url: 'http://radarr:7878/', apiKey: 'abc' }, f);
    const lib = await c.fetchLibrary();
    expect(calls).toEqual([{ url: 'http://radarr:7878/api/v3/movie', key: 'abc' }]);
    expect(lib).toEqual([
      {
        kind: 'movie', arrId: 21, title: 'The Matrix', year: 1999, tmdbId: 603, imdbId: 'tt0133093',
        posterUrl: 'https://image.tmdb.org/t/p/original/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg',
      },
      { kind: 'movie', arrId: 22, title: 'Unreleased Project', year: null, tmdbId: 987654, imdbId: null, posterUrl: null },
    ]);
  });

  it('rejects on 401', async () => {
    const f = (async () => new Response('', { status: 401 })) as typeof fetch;
    const c = getConnectorDefinition('radarr').create({ url: 'http://r', apiKey: 'x' }, f);
    await expect(c.fetchLibrary()).rejects.toThrow('Radarr returned HTTP 401');
    await expect(c.testConnection()).rejects.toThrow('Radarr returned HTTP 401');
  });
});
