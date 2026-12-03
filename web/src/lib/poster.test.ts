import { describe, expect, it } from 'vitest';
import { posterThumb } from './poster';

describe('posterThumb', () => {
  it('asks TMDB for w342 instead of original', () => {
    expect(posterThumb('https://image.tmdb.org/t/p/original/abc.jpg')).toBe('https://image.tmdb.org/t/p/w342/abc.jpg');
  });
  it('leaves other hosts and sizes alone', () => {
    expect(posterThumb('https://artworks.thetvdb.com/banners/posters/81189-10.jpg')).toBe('https://artworks.thetvdb.com/banners/posters/81189-10.jpg');
    expect(posterThumb('https://image.tmdb.org/t/p/w500/abc.jpg')).toBe('https://image.tmdb.org/t/p/w500/abc.jpg');
  });
});
