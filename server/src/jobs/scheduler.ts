import { Cron } from 'croner';
import type { HttpFetch } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { syncAll } from '../library/sync.js';
import { getSettings } from '../settings.js';
import { refreshStalePrices } from '../sources/refresh.js';

/**
 * Crons are read from settings once, at start. Changing them in the UI takes
 * effect after a restart.
 */
export function startScheduler(db: Db, http: HttpFetch): { stop(): void } {
  const { librarySyncCron, priceRefreshCron } = getSettings(db);

  const job = (name: string, pattern: string, run: () => Promise<unknown>): Cron | null => {
    try {
      return new Cron(pattern, { protect: true }, async () => {
        try {
          await run();
        } catch (err) {
          console.error(`scheduled ${name} failed:`, err);
        }
      });
    } catch (err) {
      console.error(`invalid cron for ${name} (${pattern}), job disabled:`, err);
      return null;
    }
  };

  const jobs = [
    job('library sync', librarySyncCron, () => syncAll(db, http)),
    job('price refresh', priceRefreshCron, () => refreshStalePrices(db, http, new Date())),
  ];
  return {
    stop() {
      for (const j of jobs) j?.stop();
    },
  };
}
