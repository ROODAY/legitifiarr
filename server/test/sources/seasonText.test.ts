import { describe, expect, it } from 'vitest';
import { parseSeasonList } from '../../src/sources/seasonText.js';

describe('parseSeasonList', () => {
  it.each([
    ['Breaking Bad, Season 5', [5]],
    ['Breaking Bad, Deluxe Edition: Seasons 1 & 2', [1, 2]],
    ['Show Seasons 1, 2 and 3', [1, 2, 3]],
    ['Show Seasons 1-3', [1, 2, 3]],
    ['Show Seasons 1 – 3', [1, 2, 3]],
    ['Show seasons 1 to 3', [1, 2, 3]],
    ['Show SEASONS 1 thru 3', [1, 2, 3]],
    ['Show Seasons 1 through 3', [1, 2, 3]],
    ['Show Seasons 3, 1 & 3', [1, 3]],
  ])('%s', (text, expected) => {
    expect(parseSeasonList(text)).toEqual(expected);
  });

  it('returns null when there is no season', () => {
    expect(parseSeasonList('Complete Collection')).toBeNull();
    expect(parseSeasonList('Seasonal Greetings')).toBeNull();
  });
});
