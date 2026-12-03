import { describe, expect, it } from 'vitest';
import { connectors, purchases, titleLinks, titles } from '../../src/db/schema.js';
import { makeApp, seedLibrary } from './helpers.js';

describe('connectors api', () => {
  it('create, list masks apiKey, put with mask keeps key', async () => {
    const { app, db } = makeApp();
    const created = await app.inject({
      method: 'POST', url: '/api/v1/connectors',
      payload: { type: 'radarr', name: 'R', url: 'http://radarr', apiKey: 'secret-key' },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();

    const list = await app.inject({ method: 'GET', url: '/api/v1/connectors' });
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0].apiKey).toBe('********');

    const put = await app.inject({
      method: 'PUT', url: `/api/v1/connectors/${id}`, payload: { name: 'R2', apiKey: '********' },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().name).toBe('R2');
    expect(db.select().from(connectors).get()!.apiKey).toBe('secret-key');

    await app.inject({ method: 'PUT', url: `/api/v1/connectors/${id}`, payload: { apiKey: 'new-key' } });
    expect(db.select().from(connectors).get()!.apiKey).toBe('new-key');
  });

  it('validates body and unknown ids', async () => {
    const { app } = makeApp();
    const bad = await app.inject({ method: 'POST', url: '/api/v1/connectors', payload: { type: 'nope' } });
    expect(bad.statusCode).toBe(400);
    expect(typeof bad.json().error).toBe('string');
    const missing = await app.inject({ method: 'DELETE', url: '/api/v1/connectors/99' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'not found' });
  });

  it('test never throws', async () => {
    const { app } = makeApp();
    const { id } = (await app.inject({
      method: 'POST', url: '/api/v1/connectors',
      payload: { type: 'radarr', name: 'R', url: 'http://radarr', apiKey: 'k' },
    })).json();
    const res = await app.inject({ method: 'POST', url: `/api/v1/connectors/${id}/test` });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(false);
    expect(typeof res.json().error).toBe('string');
  });

  it('lists connector types', async () => {
    const { app } = makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/v1/connector-types' });
    expect(res.json().map((t: { type: string }) => t.type).sort()).toEqual(['radarr', 'sonarr']);
  });

  it('deleting a synced connector removes links, flags orphaned titles, keeps purchases', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    const alpha = db.select().from(titles).all().find((t) => t.title === 'Alpha')!;
    db.insert(purchases).values({ titleId: alpha.id, format: 'dvd', createdAt: '2026-01-01' }).run();
    const res = await app.inject({ method: 'DELETE', url: '/api/v1/connectors/1' });
    expect(res.statusCode).toBe(204);
    expect(db.select().from(connectors).all()).toHaveLength(0);
    expect(db.select().from(titleLinks).all()).toHaveLength(0);
    expect(db.select().from(titles).all().every((t) => t.removedFromArr)).toBe(true);
    expect(db.select().from(purchases).all()).toHaveLength(1);
  });
});
