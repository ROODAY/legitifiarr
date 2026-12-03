import { describe, expect, it } from 'vitest';
import { openDb } from '../../src/db/db.js';
import { getSettings, updateSettings } from '../../src/settings.js';
import { DEFAULT_MARKET } from '../../src/domain/market.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { priceSources, profiles } from '../../src/db/schema.js';

describe('settings', () => {
  it('returns defaults', () => {
    const db = openDb(':memory:');
    const s = getSettings(db);
    expect(s).toMatchObject({
      market: DEFAULT_MARKET, displayMode: 'simple', includeSpecials: false, offerFilters: {},
      authEnabled: false, authUsername: null, authPasswordHash: null,
      librarySyncCron: '0 */6 * * *', priceRefreshCron: '15 * * * *', priceStaleDays: 7, priceRefreshBatch: 25,
    });
    expect(s.apiKey).toMatch(/^[0-9a-f]{32}$/);
  });

  it('keeps apiKey stable across reads', () => {
    const db = openDb(':memory:');
    expect(getSettings(db).apiKey).toBe(getSettings(db).apiKey);
  });

  it('persists updates', () => {
    const db = openDb(':memory:');
    const before = getSettings(db);
    const next = updateSettings(db, {
      displayMode: 'format', includeSpecials: true, priceStaleDays: 3,
      market: { country: 'GB', currency: 'GBP', language: 'en' },
      offerFilters: { formats: ['bluray'] },
    });
    expect(next.displayMode).toBe('format');
    const again = getSettings(db);
    expect(again).toEqual(next);
    expect(again.apiKey).toBe(before.apiKey);
    expect(again.market.currency).toBe('GBP');
    expect(again.offerFilters).toEqual({ formats: ['bluray'] });
  });
});

describe('settings null handling', () => {
  it('updateSettings can clear a nullable setting', () => {
    const db = openDb(':memory:');
    expect(updateSettings(db, { authUsername: 'bob' }).authUsername).toBe('bob');
    expect(updateSettings(db, { authUsername: null }).authUsername).toBeNull();
    expect(getSettings(db).authUsername).toBeNull();
  });

  it('ignores unknown keys', () => {
    const db = openDb(':memory:');
    const s = updateSettings(db, { bogus: 1 } as never);
    expect(s).not.toHaveProperty('bogus');
  });
});

describe('openDb', () => {
  it('seeds a default profile once', () => {
    const db = openDb(':memory:');
    const rows = db.select().from(profiles).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: 'Any physical or digital', physicalMin: 'dvd', digitalMin: 'digital_sd', isDefault: true,
    });
  });

  it('seeds free price sources on first run only, when asked', () => {
    expect(openDb(':memory:').select().from(priceSources).all()).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'legit-seed-'));
    try {
      const file = join(dir, 'db.sqlite');
      const db = openDb(file, { seedSources: true });
      expect(db.select().from(priceSources).all().map((s) => [s.type, s.enabled])).toEqual([['justwatch', true], ['itunes', true]]);
      db.delete(priceSources).run();
      (db as unknown as { $client: { close(): void } }).$client.close();
      const again = openDb(file, { seedSources: true });
      expect(again.select().from(priceSources).all()).toEqual([]);
      (again as unknown as { $client: { close(): void } }).$client.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
