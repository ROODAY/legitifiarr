import { describe, expect, it } from 'vitest';
import { offers, priceSources } from '../../src/db/schema.js';
import { makeApp, seedLibrary } from './helpers.js';

describe('offers api', () => {
  it('patch coverage and confirm', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    db.insert(priceSources).values({ type: 'itunes', name: 's', enabled: true, config: {} }).run();
    db.insert(offers).values({
      titleId: 1, priceSourceId: 1, store: 'S', listingTitle: 'L', format: 'bluray', condition: 'new',
      priceMinor: 999, currency: 'USD', country: 'US', url: 'http://x', coverage: null,
      confidence: 'low', fetchedAt: '2026-12-01',
    }).run();
    const res = await app.inject({
      method: 'PATCH', url: '/api/v1/offers/1', payload: { coverage: { kind: 'movie' }, userConfirmed: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().coverage).toEqual({ kind: 'movie' });
    expect(res.json().userConfirmed).toBe(true);
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/offers/9', payload: { userConfirmed: true } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/offers/1', payload: { coverage: { kind: 'x' } } })).statusCode).toBe(400);
  });

  it('confirms without touching coverage', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    db.insert(priceSources).values({ type: 'itunes', name: 's', enabled: true, config: {} }).run();
    db.insert(offers).values({
      titleId: 1, priceSourceId: 1, store: 'S', listingTitle: 'L', format: 'bluray', condition: 'new',
      priceMinor: 999, currency: 'USD', country: 'US', url: 'http://x', coverage: { kind: 'movie' },
      confidence: 'low', fetchedAt: '2026-12-01',
    }).run();
    const res = await app.inject({ method: 'PATCH', url: '/api/v1/offers/1', payload: { userConfirmed: true } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ userConfirmed: true, coverage: { kind: 'movie' } });
  });
});
