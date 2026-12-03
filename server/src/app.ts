import { existsSync } from 'node:fs';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerConnectors } from './api/connectors.js';
import { registerOffers } from './api/offers.js';
import { registerProfiles } from './api/profiles.js';
import { registerPurchases } from './api/purchases.js';
import { registerSettings } from './api/settings.js';
import { registerSources } from './api/sources.js';
import { registerSystem } from './api/system.js';
import { registerTitles } from './api/titles.js';
import { PING_PATH, registerAuth } from './auth.js';
import type { HttpFetch } from './connectors/types.js';
import type { Db } from './db/db.js';

export interface AppDeps {
  db: Db;
  http: HttpFetch;
  now?: () => Date;
  webDist?: string;
  logger?: boolean;
  /** Called after a settings change that affects the schedulers (cron expressions). */
  onSettingsChanged?: () => void;
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const { db, http } = deps;
  const now = deps.now ?? (() => new Date());
  const app = Fastify({ logger: deps.logger ?? false });

  registerAuth(app, db);
  // logLevel warn: Docker probes this every 30s; keep it out of the request log.
  app.get(PING_PATH, { logLevel: 'warn' }, async () => ({ status: 'OK' }));

  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    // Plain Errors come from domain code (validation-style messages); anything else is a bug.
    if (error.constructor === Error) return reply.code(400).send({ error: error.message });
    req.log.error(error);
    return reply.code(500).send({ error: 'internal server error' });
  });

  app.register(
    async (api) => {
      registerSystem(api);
      registerConnectors(api, db, http);
      registerSources(api, db, http);
      registerProfiles(api, db);
      registerSettings(api, db, deps.onSettingsChanged);
      registerTitles(api, db, http, now);
      registerPurchases(api, db);
      registerOffers(api, db);
    },
    { prefix: '/api/v1' },
  );

  const webDist = deps.webDist && existsSync(deps.webDist) ? deps.webDist : undefined;
  if (webDist) app.register(fastifyStatic, { root: webDist });

  app.setNotFoundHandler((req, reply) => {
    if (webDist && req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not found' });
  });

  return app;
}
