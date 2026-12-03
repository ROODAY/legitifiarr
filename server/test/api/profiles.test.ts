import { describe, expect, it } from 'vitest';
import { makeApp } from './helpers.js';

describe('profiles api', () => {
  it('rejects profile with no target (400)', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: '/api/v1/profiles', payload: { name: 'none', physicalMin: null, digitalMin: null },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('profile needs a physical or digital target');
  });

  it('creates, updates, deletes; default cannot be deleted', async () => {
    const { app } = makeApp();
    const list = (await app.inject({ method: 'GET', url: '/api/v1/profiles' })).json();
    const def = list.find((p: { isDefault: boolean }) => p.isDefault);
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/profiles/${def.id}` })).statusCode).toBe(400);

    const created = await app.inject({
      method: 'POST', url: '/api/v1/profiles', payload: { name: 'Bluray', physicalMin: 'bluray', digitalMin: null },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    const put = await app.inject({ method: 'PUT', url: `/api/v1/profiles/${id}`, payload: { physicalMin: null } });
    expect(put.statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/profiles/${id}` })).statusCode).toBe(204);
  });
});
