import { arrGetJson, posterUrl, type ArrImage } from './arrHttp.js';
import type { ConnectorDefinition, LibraryEpisode, LibrarySeries } from './types.js';

interface SonarrSeries {
  id: number; title: string; year?: number; tvdbId: number; tmdbId?: number; imdbId?: string; images?: ArrImage[];
}
interface SonarrEpisode {
  seasonNumber: number; episodeNumber: number; title?: string; airDateUtc?: string;
}

export const sonarrConnector: ConnectorDefinition = {
  type: 'sonarr',
  label: 'Sonarr',
  create(cfg, http) {
    const get = arrGetJson(http, 'Sonarr', cfg.url, cfg.apiKey);
    return {
      async testConnection() {
        await get('/api/v3/system/status');
      },
      async fetchLibrary() {
        const series = (await get('/api/v3/series')) as SonarrSeries[];
        const out: LibrarySeries[] = [];
        for (const s of series) {
          const eps = (await get(`/api/v3/episode?seriesId=${s.id}`)) as SonarrEpisode[];
          const episodes: LibraryEpisode[] = eps.map((e) => ({
            season: e.seasonNumber,
            episode: e.episodeNumber,
            name: e.title ?? '',
            airDate: e.airDateUtc ?? null,
          }));
          out.push({
            kind: 'series',
            arrId: s.id,
            title: s.title,
            year: s.year || null,
            tvdbId: s.tvdbId,
            tmdbId: s.tmdbId || null,
            imdbId: s.imdbId ?? null,
            posterUrl: posterUrl(s.images),
            episodes,
          });
        }
        return out;
      },
    };
  },
};
