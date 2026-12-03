import { describe, expect, it } from 'vitest';
import { cheapestCover, type CoverOption } from '../../src/domain/cheapestCover.js';

const S4 = [40, 41];
const S5 = [50, 51];
const S6 = [60, 61];
const needed = [...S4, ...S5, ...S6];
const series = [10, 11, 40, 41, 50, 51, 60, 61];

function opts(seasonPrice: number): CoverOption[] {
  return [
    { offerId: 1, priceMinor: seasonPrice, unitIds: S4 },
    { offerId: 2, priceMinor: seasonPrice, unitIds: S5 },
    { offerId: 3, priceMinor: seasonPrice, unitIds: S6 },
    { offerId: 4, priceMinor: 4500, unitIds: series },
  ];
}

describe('cheapestCover', () => {
  it('prefers box set when cheaper', () => {
    expect(cheapestCover(needed, opts(2000))).toEqual({ offerIds: [4], totalMinor: 4500 });
  });

  it('prefers seasons when cheaper', () => {
    expect(cheapestCover(needed, opts(1000))).toEqual({ offerIds: [1, 2, 3], totalMinor: 3000 });
  });

  it('fills a single gained episode with an episode offer', () => {
    const r = cheapestCover([41], [
      { offerId: 1, priceMinor: 2000, unitIds: S4 },
      { offerId: 2, priceMinor: 299, unitIds: [41] },
    ]);
    expect(r).toEqual({ offerIds: [2], totalMinor: 299 });
  });

  it('returns null when uncoverable', () => {
    expect(cheapestCover([40, 99], [{ offerId: 1, priceMinor: 100, unitIds: [40] }])).toBeNull();
  });

  it('empty need costs zero', () => {
    expect(cheapestCover([], [{ offerId: 1, priceMinor: 100, unitIds: [40] }])).toEqual({ offerIds: [], totalMinor: 0 });
  });

  it('tie prefers fewer offers', () => {
    const r = cheapestCover(needed.slice(0, 4), [
      { offerId: 1, priceMinor: 1000, unitIds: S4 },
      { offerId: 2, priceMinor: 1000, unitIds: S5 },
      { offerId: 3, priceMinor: 2000, unitIds: [...S4, ...S5] },
    ]);
    expect(r).toEqual({ offerIds: [3], totalMinor: 2000 });
  });

  it('tolerates duplicate unit ids', () => {
    const r = cheapestCover([40, 40, 41], [{ offerId: 1, priceMinor: 500, unitIds: [40, 40, 41, 41] }]);
    expect(r).toEqual({ offerIds: [1], totalMinor: 500 });
  });
});
