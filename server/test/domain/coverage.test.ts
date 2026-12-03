import { describe, expect, it } from 'vitest';
import { MOVIE_UNIT, isCountable, resolveCoverage } from '../../src/domain/coverage.js';
import type { EpisodeRef } from '../../src/domain/types.js';

const eps: EpisodeRef[] = [
  { id: 10, season: 0, episode: 1, airDate: '2020-01-01' },
  { id: 11, season: 1, episode: 1, airDate: '2020-01-01' },
  { id: 12, season: 1, episode: 2, airDate: '2020-01-01' },
  { id: 21, season: 2, episode: 1, airDate: '2020-01-01' },
  { id: 22, season: 2, episode: 2, airDate: '2099-01-01' },
  { id: 23, season: 2, episode: 3, airDate: null },
];
const now = new Date('2026-12-03T00:00:00Z');

describe('isCountable', () => {
  it('excludes specials unless included', () => {
    expect(isCountable(eps[0]!, { includeSpecials: false, now })).toBe(false);
    expect(isCountable(eps[0]!, { includeSpecials: true, now })).toBe(true);
  });
  it('excludes unaired and undated episodes', () => {
    expect(isCountable(eps[4]!, { includeSpecials: true, now })).toBe(false);
    expect(isCountable(eps[5]!, { includeSpecials: true, now })).toBe(false);
  });
  it('counts aired regular episodes', () => {
    expect(isCountable(eps[1]!, { includeSpecials: false, now })).toBe(true);
  });
  it('treats an invalid date as not aired', () => {
    expect(isCountable({ ...eps[1]!, airDate: 'garbage' }, { includeSpecials: false, now })).toBe(false);
  });
});

describe('resolveCoverage', () => {
  it('movie', () => {
    expect(resolveCoverage({ kind: 'movie' }, [])).toEqual([MOVIE_UNIT]);
    expect(MOVIE_UNIT).toBe(0);
  });
  it('complete_series', () => {
    expect(resolveCoverage({ kind: 'complete_series' }, eps)).toEqual([10, 11, 12, 21, 22, 23]);
  });
  it('seasons', () => {
    expect(resolveCoverage({ kind: 'seasons', seasons: [1] }, eps)).toEqual([11, 12]);
  });
  it('episode', () => {
    expect(resolveCoverage({ kind: 'episode', season: 2, episode: 1 }, eps)).toEqual([21]);
    expect(resolveCoverage({ kind: 'episode', season: 9, episode: 9 }, eps)).toEqual([]);
  });
});
