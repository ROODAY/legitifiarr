import { arrGetJson, posterUrl, type ArrImage } from './arrHttp.js';
import type { ConnectorDefinition, LibraryMovie } from './types.js';

interface RadarrMovie {
  id: number; title: string; year?: number; tmdbId: number; imdbId?: string; images?: ArrImage[];
}

export const radarrConnector: ConnectorDefinition = {
  type: 'radarr',
  label: 'Radarr',
  create(cfg, http) {
    const get = arrGetJson(http, 'Radarr', cfg.url, cfg.apiKey);
    return {
      async testConnection() {
        await get('/api/v3/system/status');
      },
      async fetchLibrary() {
        const movies = (await get('/api/v3/movie')) as RadarrMovie[];
        return movies.map((m): LibraryMovie => ({
          kind: 'movie',
          arrId: m.id,
          title: m.title,
          year: m.year || null,
          tmdbId: m.tmdbId,
          imdbId: m.imdbId ?? null,
          posterUrl: posterUrl(m.images),
        }));
      },
    };
  },
};
