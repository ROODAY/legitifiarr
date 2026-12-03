export type HttpFetch = typeof fetch;

export interface LibraryMovie {
  kind: 'movie';
  arrId: number;
  title: string;
  year: number | null;
  tmdbId: number;
  imdbId: string | null;
  /** Poster artwork URL (from the *arr's remoteUrl), or null. */
  posterUrl: string | null;
}
export interface LibraryEpisode {
  season: number;
  episode: number;
  name: string;
  airDate: string | null;
}
export interface LibrarySeries {
  kind: 'series';
  arrId: number;
  title: string;
  year: number | null;
  tvdbId: number;
  tmdbId: number | null;
  imdbId: string | null;
  posterUrl: string | null;
  episodes: LibraryEpisode[];
}
export type LibraryItem = LibraryMovie | LibrarySeries;

export interface ArrConnector {
  testConnection(): Promise<void>;
  fetchLibrary(): Promise<LibraryItem[]>;
}

export interface ConnectorDefinition {
  type: 'sonarr' | 'radarr';
  label: string;
  create(cfg: { url: string; apiKey: string }, http: HttpFetch): ArrConnector;
}
