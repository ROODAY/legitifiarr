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
    expect(cheapestCover(needed, opts(2000))).toMatchObject({ offerIds: [4], totalMinor: 4500 });
  });

  it('prefers seasons when cheaper', () => {
    expect(cheapestCover(needed, opts(1000))).toMatchObject({ offerIds: [1, 2, 3], totalMinor: 3000 });
  });

  it('fills a single gained episode with an episode offer', () => {
    const r = cheapestCover([41], [
      { offerId: 1, priceMinor: 2000, unitIds: S4 },
      { offerId: 2, priceMinor: 299, unitIds: [41] },
    ]);
    expect(r).toMatchObject({ offerIds: [2], totalMinor: 299 });
  });

  it('returns null when uncoverable', () => {
    expect(cheapestCover([40, 99], [{ offerId: 1, priceMinor: 100, unitIds: [40] }])).toBeNull();
  });

  it('empty need costs zero', () => {
    expect(cheapestCover([], [{ offerId: 1, priceMinor: 100, unitIds: [40] }])).toEqual({ offerIds: [], totalMinor: 0, exact: true });
  });

  it('tie prefers fewer offers', () => {
    const r = cheapestCover(needed.slice(0, 4), [
      { offerId: 1, priceMinor: 1000, unitIds: S4 },
      { offerId: 2, priceMinor: 1000, unitIds: S5 },
      { offerId: 3, priceMinor: 2000, unitIds: [...S4, ...S5] },
    ]);
    expect(r).toMatchObject({ offerIds: [3], totalMinor: 2000 });
  });

  it('tolerates duplicate unit ids', () => {
    const r = cheapestCover([40, 40, 41], [{ offerId: 1, priceMinor: 500, unitIds: [40, 40, 41, 41] }]);
    expect(r).toMatchObject({ offerIds: [1], totalMinor: 500 });
  });
});

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seasonUnits = (s: number) => Array.from({ length: 27 }, (_, i) => s * 100 + i); // s is 0-based
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const unitsOf = (seasons: number[]) => seasons.flatMap(seasonUnits);

describe('cheapestCover robustness', () => {
  it('dedupe keeps cheapest identical set', () => {
    const r = cheapestCover([1, 2], [
      { offerId: 1, priceMinor: 900, unitIds: [1, 2] },
      { offerId: 2, priceMinor: 700, unitIds: [2, 1] },
    ]);
    expect(r).toMatchObject({ offerIds: [2], totalMinor: 700 });
  });

  it('dominated option is dropped', () => {
    const r = cheapestCover([1, 2, 3], [
      { offerId: 1, priceMinor: 500, unitIds: [1, 2, 3] },
      { offerId: 2, priceMinor: 600, unitIds: [1, 2] },
      { offerId: 3, priceMinor: 100, unitIds: [3] },
    ]);
    expect(r).toMatchObject({ offerIds: [1], totalMinor: 500 });
  });

  it('perf: overlapping pair offers over 30 seasons', () => {
    const all = range(0, 29);
    const options: CoverOption[] = all.map((s) => ({ offerId: s + 1, priceMinor: 2000, unitIds: seasonUnits(s) }));
    for (let s = 0; s < 29; s++) options.push({ offerId: 100 + s, priceMinor: 3500, unitIds: unitsOf([s, s + 1]) });
    options.push({ offerId: 999, priceMinor: 45000, unitIds: unitsOf(all) });
    const t = performance.now();
    const r = cheapestCover(unitsOf(all), options);
    expect(performance.now() - t).toBeLessThan(500);
    expect(r).toMatchObject({ offerIds: [999], totalMinor: 45000, exact: true });
  });

  it('perf: block and prefix box sets', () => {
    const all = range(0, 29);
    let id = 1;
    const options: CoverOption[] = [];
    for (const s of all) options.push({ offerId: id++, priceMinor: 2000, unitIds: seasonUnits(s) });
    for (let s = 0; s < 30; s += 3) {
      options.push({ offerId: id++, priceMinor: 3500, unitIds: unitsOf(range(s, Math.min(s + 1, 29))) });
      options.push({ offerId: id++, priceMinor: 5000, unitIds: unitsOf(range(s, Math.min(s + 2, 29))) });
    }
    for (const k of [5, 10, 15, 20, 25]) options.push({ offerId: id++, priceMinor: 1500 * k, unitIds: unitsOf(range(0, k - 1)) });
    options.push({ offerId: id++, priceMinor: 40000, unitIds: unitsOf(all) });
    const t = performance.now();
    const r = cheapestCover(unitsOf(all), options);
    expect(performance.now() - t).toBeLessThan(500);
    expect(r?.exact).toBe(true);
  });

  it('matches brute force on random small inputs', () => {
    const rnd = mulberry32(12345);
    for (let c = 0; c < 200; c++) {
      const nUnits = 1 + Math.floor(rnd() * 10);
      const nOpts = 1 + Math.floor(rnd() * 10);
      const need = range(0, nUnits - 1);
      const options: CoverOption[] = Array.from({ length: nOpts }, (_, i) => ({
        offerId: i + 1,
        priceMinor: 1 + Math.floor(rnd() * 20),
        unitIds: need.filter(() => rnd() < 0.35),
      }));
      let best: number | null = null;
      for (let m = 0; m < 1 << nOpts; m++) {
        const cov = new Set<number>();
        let cost = 0;
        options.forEach((o, i) => { if (m & (1 << i)) { cost += o.priceMinor; o.unitIds.forEach((u) => cov.add(u)); } });
        if (need.every((u) => cov.has(u)) && (best === null || cost < best)) best = cost;
      }
      const r = cheapestCover(need, options);
      expect(r === null ? null : r.totalMinor).toBe(best);
      if (r) expect(r.exact).toBe(true);
    }
  });
  it('same cover and price: higher rank wins, then lowest id', () => {
    const r = cheapestCover([1, 2], [
      { offerId: 1, priceMinor: 500, unitIds: [1, 2], rank: 0 },
      { offerId: 2, priceMinor: 500, unitIds: [1, 2], rank: 2 },
      { offerId: 3, priceMinor: 500, unitIds: [1, 2], rank: 2 },
    ]);
    expect(r?.offerIds).toEqual([2]);
  });
});
