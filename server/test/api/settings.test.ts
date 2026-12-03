import { describe, expect, it } from 'vitest';
import { getSettings } from '../../src/settings.js';
import { verifyPassword } from '../../src/auth.js';
import { makeApp } from './helpers.js';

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
});
