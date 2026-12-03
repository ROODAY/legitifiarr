import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { openDb } from './db/db.js';
import { startScheduler } from './jobs/scheduler.js';

const { configDir, port } = loadConfig();
mkdirSync(configDir, { recursive: true });
const db = openDb(join(configDir, 'legitifiarr.db'), { seedSources: true });

let scheduler: ReturnType<typeof startScheduler> | undefined;
const app = buildApp({
  db,
  http: fetch,
  webDist: fileURLToPath(new URL('../../web/dist', import.meta.url)),
  logger: true,
  onSettingsChanged: () => scheduler?.reload(),
});
scheduler = startScheduler(db, fetch);

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  scheduler?.stop();
  await app.close();
  (db as unknown as { $client: { close(): void } }).$client.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ host: '0.0.0.0', port });
console.log(`Legitifiarr listening on http://localhost:${port}`);
