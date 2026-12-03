import { describe, expect, it } from 'vitest';
import { filterAndSortOffers } from './offers';
import type { Offer } from '../api/types';

const base: Offer = {
  id: 1, titleId: 1, priceSourceId: 1, store: 'S', listingTitle: 'L', format: 'bluray', condition: 'new',
  priceMinor: 1000, currency: 'USD', country: 'US', url: 'http://x', coverage: { kind: 'movie' },
  confidence: 'high', userConfirmed: false, fetchedAt: '2026-01-01',
};
const mk = (o: Partial<Offer>): Offer => ({ ...base, ...o });
const none = { formats: [], conditions: [], sourceTypes: [], showLowConfidence: false };

describe('filterAndSortOffers', () => {
  it('sorts by price ascending', () => {
    const r = filterAndSortOffers([mk({ id: 1, priceMinor: 3000 }), mk({ id: 2, priceMinor: 500 }), mk({ id: 3, priceMinor: 1500 })], none);
    expect(r.map((o) => o.id)).toEqual([2, 3, 1]);
  });
  it('hides low-confidence unconfirmed offers unless flagged', () => {
    const o = mk({ id: 5, confidence: 'low' });
    expect(filterAndSortOffers([o], none)).toEqual([]);
    expect(filterAndSortOffers([o], { ...none, showLowConfidence: true })).toEqual([o]);
  });
  it('shows a confirmed low-confidence offer', () => {
    const o = mk({ id: 5, confidence: 'low', userConfirmed: true });
    expect(filterAndSortOffers([o], none)).toEqual([o]);
  });
  it('filters by condition', () => {
    const r = filterAndSortOffers([mk({ id: 1, condition: 'new' }), mk({ id: 2, condition: 'used' })], { ...none, conditions: ['used'] });
    expect(r.map((o) => o.id)).toEqual([2]);
  });
});
