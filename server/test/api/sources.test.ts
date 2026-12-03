import { describe, expect, it } from 'vitest';
import { priceSources } from '../../src/db/schema.js';
import { makeApp } from './helpers.js';

describe('price sources api', () => {
  it('masks secret config fields and keeps them on masked put', async () => {
    const { app, db } = makeApp();
    const created = await app.inject({
      method: 'POST', url: '/api/v1/price-sources',
      payload: { type: 'ebay', name: 'eBay', config: { clientId: 'id-1', clientSecret: 'sec-1' } },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    const list = (await app.inject({ method: 'GET', url: '/api/v1/price-sources' })).json();
    expect(list[0].config).toEqual({ clientId: '********', clientSecret: '********' });

    await app.inject({
      method: 'PUT', url: `/api/v1/price-sources/${id}`,
      payload: { config: { clientId: '********', clientSecret: 'sec-2' } },
    });
    expect(db.select().from(priceSources).get()!.config).toEqual({ clientId: 'id-1', clientSecret: 'sec-2' });
  });

  it('rejects unknown type and missing required config', async () => {
    const { app } = makeApp();
    const a = await app.inject({ method: 'POST', url: '/api/v1/price-sources', payload: { type: 'zzz', name: 'x', config: {} } });
    expect(a.statusCode).toBe(400);
    const b = await app.inject({ method: 'POST', url: '/api/v1/price-sources', payload: { type: 'ebay', name: 'x', config: {} } });
    expect(b.statusCode).toBe(400);
  });

  it('test reports failure without throwing; types are listed', async () => {
    const { app } = makeApp();
    const { id } = (await app.inject({
      method: 'POST', url: '/api/v1/price-sources', payload: { type: 'itunes', name: 'i', config: {} },
    })).json();
    const res = await app.inject({ method: 'POST', url: `/api/v1/price-sources/${id}/test` });
    expect(res.json().ok).toBe(false);
    const types = (await app.inject({ method: 'GET', url: '/api/v1/price-source-types' })).json();
    expect(types.find((t: { type: string }) => t.type === 'ebay').configFields).toHaveLength(2);
    expect(types.find((t: { type: string }) => t.type === 'itunes').supportedCountries).toBe('any');
    expect(types.find((t: { type: string }) => t.type === 'ebay').supportedCountries).toContain('US');
  });
});
