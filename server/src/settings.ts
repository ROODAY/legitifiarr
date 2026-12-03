import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from './db/db.js';
import { settings } from './db/schema.js';
import { DEFAULT_MARKET, type Market } from './domain/market.js';
import type { OfferFilters } from './domain/status.js';
import type { DisplayMode } from './domain/types.js';

export interface AppSettings {
  market: Market;
  displayMode: DisplayMode;
  includeSpecials: boolean;
  offerFilters: OfferFilters;
  authEnabled: boolean;
  authUsername: string | null;
  authPasswordHash: string | null;
  apiKey: string;
  librarySyncCron: string;
  priceRefreshCron: string;
  priceStaleDays: number;
  priceRefreshBatch: number;
}

type Defaults = Omit<AppSettings, 'apiKey'>;

const DEFAULTS: Defaults = {
  market: DEFAULT_MARKET,
  displayMode: 'simple',
  includeSpecials: false,
  offerFilters: {},
  authEnabled: false,
  authUsername: null,
  authPasswordHash: null,
  librarySyncCron: '0 */6 * * *',
  priceRefreshCron: '15 * * * *',
  priceStaleDays: 7,
  priceRefreshBatch: 25,
};

function writeKey(db: Db, key: string, value: unknown): void {
  db.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run();
}

export function getSettings(db: Db): AppSettings {
  const stored = new Map(db.select().from(settings).all().map((r) => [r.key, r.value]));
  let apiKey = stored.get('apiKey') as string | undefined;
  if (!apiKey) {
    apiKey = randomBytes(16).toString('hex');
    writeKey(db, 'apiKey', apiKey);
  }
  const out: Record<string, unknown> = { ...DEFAULTS, apiKey };
  for (const key of Object.keys(DEFAULTS)) {
    if (stored.has(key)) out[key] = stored.get(key);
  }
  return out as unknown as AppSettings;
}

export function updateSettings(db: Db, patch: Partial<AppSettings>): AppSettings {
  getSettings(db);
  db.transaction((tx) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || !(key in DEFAULTS || key === 'apiKey')) continue;
      if (value === null) {
        tx.delete(settings).where(eq(settings.key, key)).run();
      } else {
        writeKey(tx as unknown as Db, key, value);
      }
    }
  });
  return getSettings(db);
}
