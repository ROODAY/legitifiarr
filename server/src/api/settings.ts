import { Cron } from 'croner';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { hashPassword } from '../auth.js';
import type { Db } from '../db/db.js';
import { FORMATS } from '../domain/types.js';
import { titles } from '../db/schema.js';
import { getSettings, updateSettings, type AppSettings } from '../settings.js';
import { BadRequest, parse } from './util.js';

const cron = z.string().refine((v) => {
  try {
    new Cron(v, { paused: true });
    return true;
  } catch {
    return false;
  }
}, 'invalid cron expression');

const updateSchema = z.strictObject({
  market: z.strictObject({
    country: z.string().regex(/^[A-Z]{2}$/, 'must be a 2-letter uppercase country code'),
    currency: z.string().regex(/^[A-Z]{3}$/, 'must be a 3-letter uppercase currency code'),
    language: z.string().regex(/^[a-z]{2}$/, 'must be a 2-letter lowercase language code'),
  }),
  displayMode: z.enum(['simple', 'format']),
  includeSpecials: z.boolean(),
  offerFilters: z.strictObject({
    formats: z.array(z.enum(FORMATS as [string, ...string[]])).optional(),
    sourceTypes: z.array(z.string()).optional(),
    conditions: z.array(z.enum(['new', 'used'])).optional(),
  }),
  authEnabled: z.boolean(),
  authUsername: z.string().min(1).nullable(),
  authPassword: z.string().min(1),
  librarySyncCron: cron,
  priceRefreshCron: cron,
  priceStaleDays: z.number().int().positive(),
  priceRefreshBatch: z.number().int().positive(),
}).partial();

function publicSettings(s: AppSettings): Omit<AppSettings, 'authPasswordHash'> {
  const { authPasswordHash: _hash, ...rest } = s;
  return rest;
}

export function registerSettings(app: FastifyInstance, db: Db, onCronChanged?: () => void): void {
  app.get('/settings', async () => publicSettings(getSettings(db)));

  app.put('/settings', async (req) => {
    const { authPassword, ...rest } = parse(updateSchema, req.body);
    const patch = { ...rest } as Partial<AppSettings>;
    if (authPassword !== undefined) patch.authPasswordHash = hashPassword(authPassword);
    const current = getSettings(db);
    const merged = { ...current, ...patch };
    if (merged.authEnabled && (!merged.authUsername || merged.authPasswordHash === null)) {
      throw new BadRequest('auth requires a username and password');
    }
    const before = current.market;
    const updated = updateSettings(db, patch);
    const m = updated.market;
    if (m.country !== before.country || m.currency !== before.currency || m.language !== before.language) {
      db.update(titles).set({ pricesFetchedAt: null }).run();
    }
    if (updated.librarySyncCron !== current.librarySyncCron || updated.priceRefreshCron !== current.priceRefreshCron) {
      onCronChanged?.();
    }
    return publicSettings(updated);
  });
}
