import { describe, expect, it } from 'vitest';
import { matchConfidence, normalizeTitle } from '../../src/sources/titleMatch.js';

describe('titleMatch', () => {
  it('normalizes punctuation, ampersands and leading article', () => {
    expect(normalizeTitle('The Fast & the Furious!')).toBe('fast and the furious');
  });

  it('matches punctuation variants as high', () => {
    expect(
      matchConfidence(
        { title: 'The Lord of the Rings: The Return of the King', year: 2003 },
        { title: 'Lord of the Rings - The Return of the King', year: 2003 },
      ),
    ).toBe('high');
  });

  it('is high when a year is missing or within one', () => {
    expect(matchConfidence({ title: 'Dune', year: 2021 }, { title: 'Dune', year: null })).toBe('high');
    expect(matchConfidence({ title: 'Dune', year: 2021 }, { title: 'Dune', year: 2022 })).toBe('high');
  });

  it('remake with different year is low confidence', () => {
    expect(matchConfidence({ title: 'Dune', year: 2021 }, { title: 'Dune', year: 1984 })).toBe('low');
  });

  it('returns null for a different title', () => {
    expect(matchConfidence({ title: 'Dune', year: 2021 }, { title: 'Dune: Part Two', year: 2024 })).toBeNull();
  });
});
