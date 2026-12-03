import { describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db/db.js';
import { startScheduler } from '../src/jobs/scheduler.js';
import { updateSettings } from '../src/settings.js';

const created = vi.hoisted(() => [] as { pattern: string; stopped: boolean }[]);
vi.mock('croner', () => ({
  Cron: class {
    private rec: { pattern: string; stopped: boolean };
    constructor(pattern: string) {
      this.rec = { pattern, stopped: false };
      created.push(this.rec);
    }
    stop() {
      this.rec.stopped = true;
    }
  },
}));

describe('scheduler', () => {
  it('reload stops old jobs and re-reads crons from settings', () => {
    created.length = 0;
    const db = openDb(':memory:');
    const s = startScheduler(db, (async () => new Response('{}')) as typeof fetch);
    expect(created.map((c) => c.pattern)).toEqual(['0 */6 * * *', '15 * * * *']);

    updateSettings(db, { librarySyncCron: '0 3 * * *', priceRefreshCron: '30 * * * *' });
    s.reload();
    expect(created.slice(0, 2).every((c) => c.stopped)).toBe(true);
    expect(created.slice(2).map((c) => [c.pattern, c.stopped])).toEqual([['0 3 * * *', false], ['30 * * * *', false]]);

    s.stop();
    expect(created.every((c) => c.stopped)).toBe(true);
  });
});
