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

export function registerAuth(app: FastifyInstance, db: Db): void {
  app.addHook('onRequest', async (req, reply) => {
    const s = getSettings(db);
    if (!s.authEnabled) return;

    const key = req.headers['x-api-key'];
    if (typeof key === 'string' && safeEqual(key, s.apiKey)) return;

    const creds = basicCredentials(req.headers.authorization);
    if (creds && s.authUsername !== null && s.authPasswordHash !== null) {
      const userOk = safeEqual(creds.user, s.authUsername);
      const passOk = verifyPassword(creds.pass, s.authPasswordHash);
      if (userOk && passOk) return;
    }
    return reply
      .code(401)
      .header('WWW-Authenticate', 'Basic realm="Legitifiarr"')
      .send({ error: 'unauthorized' });
  });
}
