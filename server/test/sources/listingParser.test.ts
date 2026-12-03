import { describe, expect, it } from 'vitest';
import { parseListing } from '../../src/sources/listingParser.js';

const office = { kind: 'series' as const, title: 'The Office', year: 2005 };
const dune = { kind: 'movie' as const, title: 'Dune', year: 2021 };

describe('parseListing', () => {
  it('parses a complete series DVD set', () => {
    expect(parseListing('The Office: The Complete Series (DVD, 2013, 38-Disc Set)', office)).toEqual({
      format: 'dvd', coverage: { kind: 'complete_series' }, confidence: 'high',
    });
  });
  it('parses season ranges and lists', () => {
    expect(parseListing('The Office Seasons 1-3 Blu-ray', office)).toEqual({
      format: 'bluray', coverage: { kind: 'seasons', seasons: [1, 2, 3] }, confidence: 'high',
    });
    expect(parseListing('The Office Season 1 & 2 DVD', office)?.coverage).toEqual({
      kind: 'seasons', seasons: [1, 2],
    });
  });
  it('parses a 4K movie', () => {
    expect(parseListing('Dune 4K UHD Blu-ray 2021', dune)).toEqual({
      format: 'uhd_bluray', coverage: { kind: 'movie' }, confidence: 'high',
    });
  });
  it('listing with wrong year is low confidence', () => {
    expect(parseListing('Dune DVD 1984', dune)?.confidence).toBe('low');
  });
  it('ignores years that are part of the title', () => {
    const br = { kind: 'movie' as const, title: 'Blade Runner 2049', year: 2017 };
    const odyssey = { kind: 'movie' as const, title: '2001: A Space Odyssey', year: 1968 };
    const nineteen = { kind: 'movie' as const, title: '1917', year: 2019 };
    expect(parseListing('Blade Runner 2049 4K UHD Blu-ray 2017', br)?.confidence).toBe('high');
    expect(parseListing('Blade Runner 2049 Blu-ray', br)?.confidence).toBe('high');
    expect(parseListing('Blade Runner 2049 Blu-ray 1982', br)?.confidence).toBe('low');
    expect(parseListing('2001: A Space Odyssey Blu-ray 1968', odyssey)?.confidence).toBe('high');
    expect(parseListing('2001: A Space Odyssey Blu-ray', odyssey)?.confidence).toBe('high');
    expect(parseListing('2001: A Space Odyssey Blu-ray 2010', odyssey)?.confidence).toBe('low');
    expect(parseListing('1917 DVD 2019', nineteen)?.confidence).toBe('high');
    expect(parseListing('1917 DVD', nineteen)?.confidence).toBe('high');
    expect(parseListing('1917 DVD 1990', nineteen)?.confidence).toBe('low');
  });
  it('drops posters, no-format and unrelated titles', () => {
    expect(parseListing('Dune poster 24x36', dune)).toBeNull();
    expect(parseListing('Dune 2021 collectible', dune)).toBeNull();
    expect(parseListing('Blade Runner DVD', dune)).toBeNull();
  });
  it('lots are low confidence', () => {
    expect(parseListing('The Office DVD lot of 5', office)?.confidence).toBe('low');
  });
  it('series without detectable coverage is null/low', () => {
    expect(parseListing('The Office DVD', office)).toEqual({ format: 'dvd', coverage: null, confidence: 'low' });
  });
});
