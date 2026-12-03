import { describe, expect, it, vi } from 'vitest';

const scryptCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock('node:crypto', async (importOriginal) => {
  const orig = await importOriginal<typeof import('node:crypto')>();
  return { ...orig, scryptSync: ((...a: Parameters<typeof orig.scryptSync>) => { scryptCalls.n++; return orig.scryptSync(...a); }) as typeof orig.scryptSync };
});

import { hashPassword, verifyPassword } from '../src/auth.js';
import { getSettings, updateSettings } from '../src/settings.js';
import { makeApp } from './api/helpers.js';

const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;

describe('password hashing', () => {
  it('hashes with salt and verifies', () => {
    const h = hashPassword('pw');
    expect(h).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
    expect(h).not.toBe(hashPassword('pw'));
    expect(verifyPassword('pw', h)).toBe(true);
    expect(verifyPassword('other', h)).toBe(false);
    expect(verifyPassword('pw', 'garbage')).toBe(false);
  });
});

describe('auth hook', () => {
  it('/ping answers without credentials even when auth is on', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { authEnabled: true, authUsername: 'me', authPasswordHash: hashPassword('pw') });
    const res = await app.inject({ method: 'GET', url: '/ping' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'OK' });
    expect((await app.inject({ method: 'GET', url: '/ping?x=1' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/v1/summary' })).statusCode).toBe(401);
  });

  it('disabled allows', async () => {
    const { app } = makeApp();
    expect((await app.inject({ method: 'GET', url: '/api/v1/system/status' })).statusCode).toBe(200);
  });

  it('enabled rejects with 401 + WWW-Authenticate; accepts X-Api-Key; accepts Basic', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { authEnabled: true, authUsername: 'me', authPasswordHash: hashPassword('pw') });
    const apiKey = getSettings(db).apiKey;

    const denied = await app.inject({ method: 'GET', url: '/api/v1/system/status' });
    expect(denied.statusCode).toBe(401);
    expect(denied.headers['www-authenticate']).toBe('Basic realm="Legitifiarr"');
    expect((await app.inject({ method: 'GET', url: '/' })).statusCode).toBe(401);

    const withKey = await app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { 'x-api-key': apiKey } });
    expect(withKey.statusCode).toBe(200);
    const wrongKey = await app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { 'x-api-key': 'nope' } });
    expect(wrongKey.statusCode).toBe(401);

    const ok = await app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { authorization: basic('me', 'pw') } });
    expect(ok.statusCode).toBe(200);
    const badPw = await app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { authorization: basic('me', 'x') } });
    expect(badPw.statusCode).toBe(401);
    const badUser = await app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { authorization: basic('you', 'pw') } });
    expect(badUser.statusCode).toBe(401);
  });

  it('caches successful Basic verifications; a changed hash invalidates', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { authEnabled: true, authUsername: 'me', authPasswordHash: hashPassword('pw') });
    const get = () => app.inject({ method: 'GET', url: '/api/v1/system/status', headers: { authorization: basic('me', 'pw') } });
    scryptCalls.n = 0;
    expect((await get()).statusCode).toBe(200);
    expect((await get()).statusCode).toBe(200);
    expect(scryptCalls.n).toBe(1);

    updateSettings(db, { authPasswordHash: hashPassword('new') });
    scryptCalls.n = 0;
    expect((await get()).statusCode).toBe(401);
    expect(scryptCalls.n).toBe(1);
  });
});
