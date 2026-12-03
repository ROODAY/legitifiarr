import { Cron } from 'croner';
import type { HttpFetch } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { syncAll } from '../library/sync.js';
import { getSettings } from '../settings.js';
import { refreshStalePrices } from '../sources/refresh.js';

/** Crons are read from settings at start; reload() re-reads them (call after they change in the UI). */
export function startScheduler(db: Db, http: HttpFetch): { stop(): void; reload(): void } {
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

  let jobs: (Cron | null)[] = [];
  const stop = () => {
    for (const j of jobs) j?.stop();
    jobs = [];
  };
  const reload = () => {
    stop();
    const { librarySyncCron, priceRefreshCron } = getSettings(db);
    jobs = [
      job('library sync', librarySyncCron, () => syncAll(db, http)),
      job('price refresh', priceRefreshCron, () => refreshStalePrices(db, http, new Date())),
    ];
  };
  reload();
  return { stop, reload };
}
