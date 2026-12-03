import { describe, expect, it } from 'vitest';
import { computeTitleStatus, type OfferForStatus, type TitleStatusInput } from '../../src/domain/status.js';
import type { EpisodeRef, Profile } from '../../src/domain/types.js';

const profile: Profile = { id: 1, name: 'Physical Blu-ray', physicalMin: 'bluray', digitalMin: null };

function offer(p: Partial<OfferForStatus> & { id: number }): OfferForStatus {
  return {
    sourceType: 'ebay', format: 'bluray', condition: 'new', priceMinor: 1000, currency: 'USD', country: 'US',
    coverage: { kind: 'movie' }, confidence: 'high', userConfirmed: false, ...p,
  };
}

function movie(over: Partial<TitleStatusInput>): TitleStatusInput {
  return {
    kind: 'movie', episodes: [], owned: [], profile, mode: 'format', includeSpecials: false,
    now: new Date('2026-01-01'), offers: [], filters: {}, currency: 'USD', country: 'US', ...over,
  };
}

const eps: EpisodeRef[] = [
  { id: 1, season: 1, episode: 1, airDate: '2020-01-01' },
  { id: 2, season: 1, episode: 2, airDate: '2020-01-01' },
  { id: 3, season: 2, episode: 1, airDate: '2020-01-01' },
  { id: 4, season: 2, episode: 2, airDate: '2020-01-01' },
];

function series(over: Partial<TitleStatusInput>): TitleStatusInput {
  return movie({ kind: 'series', episodes: eps, ...over });
}

describe('computeTitleStatus', () => {
  const offers = [
    offer({ id: 1, format: 'bluray', priceMinor: 1500 }),
    offer({ id: 2, format: 'dvd', priceMinor: 500 }),
    offer({ id: 3, format: 'bluray', priceMinor: 100, confidence: 'low' }),
  ];

  it('movie not owned uses cheapest eligible offer', () => {
    const f = computeTitleStatus(movie({ offers }));
    expect(f.state).toBe('not_owned');
    expect(f.costToGoMinor).toBe(1500);
    expect(f.suggestedOfferIds).toEqual([1]);
    expect(computeTitleStatus(movie({ offers, mode: 'simple' })).costToGoMinor).toBe(500);
  });

  it('equal price prefers the better format', () => {
    const tied = [
      offer({ id: 1, format: 'digital_sd', priceMinor: 799 }),
      offer({ id: 2, format: 'digital_uhd', priceMinor: 799 }),
      offer({ id: 3, format: 'digital_hd', priceMinor: 799 }),
    ];
    const f = computeTitleStatus(movie({ offers: tied, mode: 'simple' }));
    expect(f.costToGoMinor).toBe(799);
    expect(f.suggestedOfferIds).toEqual([2]);
  });

  it('low confidence counts once user confirmed', () => {
    const o = offers.map((x) => (x.id === 3 ? { ...x, userConfirmed: true } : x));
    expect(computeTitleStatus(movie({ offers: o })).costToGoMinor).toBe(100);
  });

  it('series partial with partialSeasons', () => {
    const s = computeTitleStatus(series({
      owned: [
        { episodeId: 1, format: 'bluray' }, { episodeId: 2, format: 'bluray' },
        { episodeId: 3, format: 'bluray' },
      ],
    }));
    expect(s.state).toBe('partial');
    expect(s.doneCount).toBe(3);
    expect(s.totalCount).toBe(4);
    expect(s.partialSeasons).toEqual([2]);
  });

  it('below_target in format mode, at_target in simple mode', () => {
    const owned = eps.map((e) => ({ episodeId: e.id, format: 'dvd' as const }));
    expect(computeTitleStatus(series({ owned })).state).toBe('below_target');
    const s = computeTitleStatus(series({ owned, mode: 'simple' }));
    expect(s.state).toBe('at_target');
    expect(s.costToGoMinor).toBe(0);
    expect(s.suggestedOfferIds).toEqual([]);
  });

  it('uncoverable gives null cost', () => {
    const s = computeTitleStatus(series({
      offers: [offer({ id: 1, coverage: { kind: 'seasons', seasons: [1] } })],
    }));
    expect(s.costToGoMinor).toBeNull();
    expect(s.suggestedOfferIds).toEqual([]);
  });

  it('filters restrict sources and conditions', () => {
    const o = [
      offer({ id: 1, condition: 'used', priceMinor: 300 }),
      offer({ id: 2, condition: 'new', priceMinor: 900 }),
    ];
    expect(computeTitleStatus(movie({ offers: o, filters: { conditions: ['new'] } })).costToGoMinor).toBe(900);
    expect(computeTitleStatus(movie({ offers: o, filters: { sourceTypes: ['amazon'] } })).costToGoMinor).toBeNull();
  });

  it('ignores offers in another currency', () => {
    const o = [offer({ id: 1, currency: 'GBP', priceMinor: 100 }), offer({ id: 2, priceMinor: 900 })];
    expect(computeTitleStatus(movie({ offers: o })).costToGoMinor).toBe(900);
  });

  it('ignores offers from another country even with the same currency', () => {
    const o = [offer({ id: 1, currency: 'EUR', country: 'DE', priceMinor: 100 }), offer({ id: 2, currency: 'EUR', country: 'FR', priceMinor: 900 })];
    expect(computeTitleStatus(movie({ offers: o, currency: 'EUR', country: 'FR' })).costToGoMinor).toBe(900);
  });

  it('series with no countable episodes is at_target', () => {
    const s = computeTitleStatus(series({ episodes: [{ id: 9, season: 1, episode: 1, airDate: null }] }));
    expect(s.state).toBe('at_target');
    expect(s.totalCount).toBe(0);
  });

  it('conditions filter does not hide digital offers', () => {
    const o = [
      offer({ id: 1, format: 'digital_hd', condition: null, priceMinor: 700 }),
      offer({ id: 2, format: 'dvd', condition: 'used', priceMinor: 300 }),
    ];
    const s = computeTitleStatus(movie({ offers: o, mode: 'simple', filters: { conditions: ['new'] } }));
    expect(s.costToGoMinor).toBe(700);
  });

  it('series cost uses season and complete-series offers', () => {
    const e3: EpisodeRef[] = [...eps, { id: 5, season: 3, episode: 1, airDate: '2020-01-01' }];
    const o = [
      offer({ id: 1, coverage: { kind: 'seasons', seasons: [2] }, priceMinor: 1000 }),
      offer({ id: 2, coverage: { kind: 'seasons', seasons: [3] }, priceMinor: 1000 }),
      offer({ id: 3, coverage: { kind: 'complete_series' }, priceMinor: 1500 }),
    ];
    const s = computeTitleStatus(series({
      episodes: e3, offers: o,
      owned: [{ episodeId: 1, format: 'bluray' }, { episodeId: 2, format: 'bluray' }],
    }));
    expect(s.costToGoMinor).toBe(1500);
    expect(s.suggestedOfferIds).toEqual([3]);
  });
});
