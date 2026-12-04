import { errorMessage } from '../errors.js';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { connectorDefinitions, getConnectorDefinition } from '../connectors/registry.js';
import type { HttpFetch } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { connectors, titleLinks, titles } from '../db/schema.js';
import { syncAll } from '../library/sync.js';
import { idParam, MASK, NotFound, parse } from './util.js';

const createSchema = z.strictObject({
  type: z.enum(['sonarr', 'radarr']),
  name: z.string().min(1),
  url: z.string().min(1),
  apiKey: z.string().min(1),
  enabled: z.boolean().optional(),
});
const updateSchema = createSchema.omit({ type: true }).partial();

const mask = (row: typeof connectors.$inferSelect) => ({ ...row, apiKey: MASK });

export function registerConnectors(app: FastifyInstance, db: Db, http: HttpFetch): void {
  const find = (id: number) => {
    const row = db.select().from(connectors).where(eq(connectors.id, id)).get();
    if (!row) throw new NotFound();
    return row;
  };

  app.get('/connector-types', async () => connectorDefinitions.map(({ type, label }) => ({ type, label })));

  app.get('/connectors', async () => db.select().from(connectors).all().map(mask));

  app.post('/connectors', async (req, reply) => {
    const body = parse(createSchema, req.body);
    const row = db.insert(connectors).values(body).returning().get();
    return reply.code(201).send(mask(row));
  });

  app.put('/connectors/:id', async (req) => {
    const id = idParam(req.params);
    find(id);
    const { apiKey, ...rest } = parse(updateSchema, req.body);
    const set = { ...rest, ...(apiKey !== undefined && apiKey !== MASK ? { apiKey } : {}) };
    if (Object.keys(set).length > 0) db.update(connectors).set(set).where(eq(connectors.id, id)).run();
    return mask(find(id));
  });

  app.delete('/connectors/:id', async (req, reply) => {
    const id = idParam(req.params);
    find(id);
    db.transaction((tx) => {
      const affected = tx.select({ id: titleLinks.titleId }).from(titleLinks)
        .where(eq(titleLinks.connectorId, id)).all().map((l) => l.id);
      tx.delete(titleLinks).where(eq(titleLinks.connectorId, id)).run();
      for (const titleId of affected) {
        const remaining = tx.select().from(titleLinks).where(eq(titleLinks.titleId, titleId)).get();
        if (!remaining) tx.update(titles).set({ removedFromArr: true }).where(eq(titles.id, titleId)).run();
      }
      tx.delete(connectors).where(eq(connectors.id, id)).run();
    });
    return reply.code(204).send();
  });

  app.post('/connectors/:id/test', async (req) => {
    const row = find(idParam(req.params));
    try {
      await getConnectorDefinition(row.type).create({ url: row.url, apiKey: row.apiKey }, http).testConnection();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  });

  app.post('/sync', async () => syncAll(db, http));
}
