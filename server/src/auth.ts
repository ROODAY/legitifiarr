import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Db } from './db/db.js';
import { getSettings } from './settings.js';

const KEY_LENGTH = 64;

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(pw, salt, KEY_LENGTH).toString('hex')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== KEY_LENGTH) return false;
  return timingSafeEqual(scryptSync(pw, Buffer.from(saltHex, 'hex'), KEY_LENGTH), expected);
}

/** Constant-time string comparison that does not leak length. */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

function basicCredentials(header: string | undefined): { user: string; pass: string } | null {
  if (!header?.startsWith('Basic ')) return null;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const i = decoded.indexOf(':');
  if (i < 0) return null;
  return { user: decoded.slice(0, i), pass: decoded.slice(i + 1) };
}

const VERIFY_TTL_MS = 5 * 60_000;
const VERIFY_CACHE_MAX = 100;
/** Successful Basic verifications (scrypt is slow), keyed by a digest that includes the stored hash. */
const verified = new Map<string, number>();

function verifyBasicCached(user: string, pass: string, stored: string): boolean {
  const key = createHash('sha256').update(`${user}:${pass}:${stored}`).digest('hex');
  const now = Date.now();
  const expires = verified.get(key);
  if (expires !== undefined && expires > now) return true;
  verified.delete(key);
  if (!verifyPassword(pass, stored)) return false;
  if (verified.size >= VERIFY_CACHE_MAX) {
    for (const [k, exp] of verified) if (exp <= now) verified.delete(k);
    while (verified.size >= VERIFY_CACHE_MAX) verified.delete(verified.keys().next().value!);
  }
  verified.set(key, now + VERIFY_TTL_MS);
  return true;
}

/** Unauthenticated health endpoint, like the *arrs' /ping. */
export const PING_PATH = '/ping';

export function registerAuth(app: FastifyInstance, db: Db): void {
  app.addHook('onRequest', async (req, reply) => {
    // Liveness probe for Docker/uptime monitors; says nothing about the library.
    if (req.url === PING_PATH) return;
    const s = getSettings(db);
    if (!s.authEnabled) return;

    const key = req.headers['x-api-key'];
    if (typeof key === 'string' && safeEqual(key, s.apiKey)) return;

    const creds = basicCredentials(req.headers.authorization);
    if (creds && s.authUsername !== null && s.authPasswordHash !== null) {
      const userOk = safeEqual(creds.user, s.authUsername);
      const passOk = verifyBasicCached(creds.user, creds.pass, s.authPasswordHash);
      if (userOk && passOk) return;
    }
    return reply
      .code(401)
      .header('WWW-Authenticate', 'Basic realm="Legitifiarr"')
      .send({ error: 'unauthorized' });
  });
}
