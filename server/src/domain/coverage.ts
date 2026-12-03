import type { Coverage, EpisodeRef } from './types.js';

/** Sentinel unit id used for a movie (which has no episodes). */
export const MOVIE_UNIT = 0;

export function isCountable(
  ep: EpisodeRef,
  opts: { includeSpecials: boolean; now: Date },
): boolean {
  if (ep.season === 0 && !opts.includeSpecials) return false;
  if (ep.airDate === null) return false;
  const aired = new Date(ep.airDate).getTime();
  if (Number.isNaN(aired)) return false;
  return aired <= opts.now.getTime();
}

export function resolveCoverage(c: Coverage, episodes: EpisodeRef[]): number[] {
  switch (c.kind) {
    case 'movie':
      return [MOVIE_UNIT];
    case 'complete_series':
      return episodes.map((e) => e.id);
    case 'seasons':
      return episodes.filter((e) => c.seasons.includes(e.season)).map((e) => e.id);
    case 'episode':
      return episodes
        .filter((e) => e.season === c.season && e.episode === c.episode)
        .map((e) => e.id);
  }
}
