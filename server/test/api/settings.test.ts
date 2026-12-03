import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { openDb } from '../../src/db/db.js';
import { getSettings } from '../../src/settings.js';
import { verifyPassword } from '../../src/auth.js';
import { titles } from '../../src/db/schema.js';
import { makeApp, seedLibrary } from './helpers.js';

describe('settings api', () => {
  it('never leaks authPasswordHash', async () => {
    const { app, db } = makeApp();
    const put = await app.inject({
      method: 'PUT', url: '/api/v1/settings', payload: { authUsername: 'me', authPassword: 'hunter2' },
    });
    expect(put.statusCode).toBe(200);
    expect(put.body).not.toContain('authPasswordHash');
    const get = await app.inject({ method: 'GET', url: '/api/v1/settings' });
    expect(get.json()).not.toHaveProperty('authPasswordHash');
    expect(get.json().authUsername).toBe('me');
    expect(verifyPassword('hunter2', getSettings(db).authPasswordHash!)).toBe(true);
  });

  it('validates market and ignores nothing silently', async () => {
    const { app } = makeApp();
    const bad = await app.inject({
      method: 'PUT', url: '/api/v1/settings', payload: { market: { country: 'usa', currency: 'USD', language: 'en' } },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({
      method: 'PUT', url: '/api/v1/settings', payload: { market: { country: 'GB', currency: 'GBP', language: 'en' }, priceStaleDays: 3 },
    });
    expect(ok.json().market.country).toBe('GB');
    expect(ok.json().priceStaleDays).toBe(3);
    const badCron = await app.inject({ method: 'PUT', url: '/api/v1/settings', payload: { librarySyncCron: 'nonsense' } });
    expect(badCron.statusCode).toBe(400);
  });

  it('market change clears pricesFetchedAt on all titles; other changes do not', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    db.update(titles).set({ pricesFetchedAt: '2026-12-01T00:00:00Z' }).run();
    await app.inject({ method: 'PUT', url: '/api/v1/settings', payload: { priceStaleDays: 3 } });
    expect(db.select().from(titles).all().every((t) => t.pricesFetchedAt !== null)).toBe(true);
    const res = await app.inject({
      method: 'PUT', url: '/api/v1/settings', payload: { market: { country: 'DE', currency: 'USD', language: 'en' } },
    });
    expect(res.statusCode).toBe(200);
    expect(db.select().from(titles).all().every((t) => t.pricesFetchedAt === null)).toBe(true);
  });

  it('refuses to enable auth without credentials', async () => {
    const { app } = makeApp();
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/v1/settings', payload });
    const noCreds = await put({ authEnabled: true });
    expect(noCreds.statusCode).toBe(400);
    expect(noCreds.json()).toEqual({ error: 'auth requires a username and password' });
    const noPassword = await put({ authEnabled: true, authUsername: 'me' });
    expect(noPassword.statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/v1/settings' })).json().authEnabled).toBe(false);
    const ok = await put({ authEnabled: true, authUsername: 'me', authPassword: 'pw' });
    expect(ok.statusCode).toBe(200);
  });

  it('calls onSettingsChanged only when a cron changes', async () => {
    const db = openDb(':memory:');
    const onSettingsChanged = vi.fn();
    const app = buildApp({ db, http: (async () => new Response('{}')) as typeof fetch, onSettingsChanged });
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/v1/settings', payload });
    await put({ priceStaleDays: 3 });
    expect(onSettingsChanged).not.toHaveBeenCalled();
    await put({ librarySyncCron: '0 3 * * *' });
    expect(onSettingsChanged).toHaveBeenCalledTimes(1);
    await put({ librarySyncCron: '0 3 * * *' });
    expect(onSettingsChanged).toHaveBeenCalledTimes(1);
    await put({ priceRefreshCron: '30 * * * *' });
    expect(onSettingsChanged).toHaveBeenCalledTimes(2);
  });
  it('rejects unknown keys instead of silently ignoring them', async () => {
    const { app } = makeApp();
    const top = await app.inject({ method: 'PUT', url: '/api/v1/settings', payload: { authRequired: true } });
    expect(top.statusCode).toBe(400);
    expect(top.json().error).toMatch(/authRequired/);
    const nested = await app.inject({
      method: 'PUT', url: '/api/v1/settings', payload: { market: { country: 'US', currency: 'USD', language: 'en', region: 'x' } },
    });
    expect(nested.statusCode).toBe(400);
    const conn = await app.inject({
      method: 'POST', url: '/api/v1/connectors', payload: { type: 'radarr', name: 'r', url: 'http://r', apiKey: 'k', enable: true },
    });
    expect(conn.statusCode).toBe(400);
  });
});
