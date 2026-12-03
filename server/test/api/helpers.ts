import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import type { HttpFetch } from '../../src/connectors/types.js';
import { openDb, type Db } from '../../src/db/db.js';
import { connectors } from '../../src/db/schema.js';
import { syncConnector } from '../../src/library/sync.js';

export const NOW = new Date('2026-12-03T00:00:00Z');

const noNetwork: HttpFetch = (async () => {
  throw new Error('network disabled in tests');
}) as HttpFetch;

export function makeApp(http: HttpFetch = noNetwork): { app: FastifyInstance; db: Db } {
  const db = openDb(':memory:');
  const app = buildApp({ db, http, now: () => NOW });
  return { app, db };
}

/** Seeds one radarr connector with two movies and one series (2 episodes). */
export function seedLibrary(db: Db): void {
  db.insert(connectors).values({ type: 'radarr', name: 'seed', url: 'http://seed', apiKey: 'k' }).run();
  syncConnector(db, 1, [
    { kind: 'movie', arrId: 1, title: 'Alpha', year: 2000, tmdbId: 1, imdbId: null },
    { kind: 'movie', arrId: 2, title: 'Beta', year: 2001, tmdbId: 2, imdbId: null },
    {
      kind: 'series', arrId: 3, title: 'Show', year: 2020, tvdbId: 9, tmdbId: null, imdbId: null,
      episodes: [
        { season: 1, episode: 1, name: 'One', airDate: '2020-01-01' },
        { season: 1, episode: 2, name: 'Two', airDate: '2020-01-08' },
      ],
    },
  ]);
}
