import { describe, expect, it } from 'vitest';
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
});
