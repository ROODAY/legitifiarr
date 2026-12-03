import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';

export type Db = BetterSQLite3Database<typeof schema>;

const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** seedSources: on first run, also add the free, keyless price sources (the app does this; tests usually don't). */
export function openDb(file: string, opts: { seedSources?: boolean } = {}): Db {
  const sqlite = new Database(file);
  sqlite.pragma('foreign_keys = ON');
  if (file !== ':memory:') sqlite.pragma('journal_mode = WAL');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  // First run (no profiles yet): default profile, and optionally the free price sources switched on.
  if (db.select().from(schema.profiles).limit(1).all().length === 0) {
    db.insert(schema.profiles)
      .values({ name: 'Any physical or digital', physicalMin: 'dvd', digitalMin: 'digital_sd', isDefault: true })
      .run();
    if (opts.seedSources && db.select().from(schema.priceSources).limit(1).all().length === 0) {
      db.insert(schema.priceSources).values([
        { type: 'justwatch', name: 'JustWatch', enabled: true, config: {} },
        { type: 'itunes', name: 'Apple TV (iTunes)', enabled: true, config: {} },
      ]).run();
    }
  }
  return db;
}
