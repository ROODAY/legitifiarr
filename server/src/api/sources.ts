import { errorMessage } from '../errors.js';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { HttpFetch } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { priceSources } from '../db/schema.js';
import { getSourceDefinition, sourceDefinitions } from '../sources/registry.js';
import { idParam, MASK, NotFound, parse, BadRequest } from './util.js';

const configSchema = z.record(z.string(), z.string());
const createSchema = z.strictObject({
  type: z.string().min(1),
  name: z.string().min(1),
  enabled: z.boolean().optional(),
  config: configSchema,
});
const updateSchema = z.strictObject({
  name: z.string().min(1).optional(),
  enabled: z.boolean().optional(),
  config: configSchema.optional(),
});

type Row = typeof priceSources.$inferSelect;

function secretKeys(type: string): Set<string> {
  try {
    return new Set(getSourceDefinition(type).configFields.filter((f) => f.secret).map((f) => f.key));
  } catch {
    return new Set();
  }
}

function mask(row: Row): Row {
  const secrets = secretKeys(row.type);
  const config = Object.fromEntries(
    Object.entries(row.config).map(([k, v]) => [k, secrets.has(k) && v ? MASK : v]),
  );
  return { ...row, config };
}

function checkRequired(type: string, config: Record<string, unknown>): void {
  for (const f of getSourceDefinition(type).configFields) {
    if (f.required && !config[f.key]) throw new BadRequest(`config.${f.key}: required`);
  }
}

export function registerSources(app: FastifyInstance, db: Db, http: HttpFetch): void {
  const find = (id: number) => {
    const row = db.select().from(priceSources).where(eq(priceSources.id, id)).get();
    if (!row) throw new NotFound();
    return row;
  };

  app.get('/price-source-types', async () =>
    sourceDefinitions.map(({ type, label, kinds, supportedCountries, configFields }) => ({
      type, label, kinds, supportedCountries, configFields,
    })),
  );

  app.get('/price-sources', async () => db.select().from(priceSources).all().map(mask));

  app.post('/price-sources', async (req, reply) => {
    const body = parse(createSchema, req.body);
    checkRequired(body.type, body.config);
    const row = db
      .insert(priceSources)
      .values({ type: body.type, name: body.name, enabled: body.enabled ?? true, config: body.config })
      .returning()
      .get();
    return reply.code(201).send(mask(row));
  });

  app.put('/price-sources/:id', async (req) => {
    const id = idParam(req.params);
    const existing = find(id);
    const body = parse(updateSchema, req.body);
    const set: Partial<Row> = {};
    if (body.name !== undefined) set.name = body.name;
    if (body.enabled !== undefined) set.enabled = body.enabled;
    if (body.config) {
      const secrets = secretKeys(existing.type);
      const config = Object.fromEntries(
        Object.entries(body.config).map(([k, v]) => [k, secrets.has(k) && v === MASK ? existing.config[k] : v]),
      );
      checkRequired(existing.type, config);
      set.config = config;
    }
    if (Object.keys(set).length > 0) db.update(priceSources).set(set).where(eq(priceSources.id, id)).run();
    return mask(find(id));
  });

  app.delete('/price-sources/:id', async (req, reply) => {
    const id = idParam(req.params);
    find(id);
    db.delete(priceSources).where(eq(priceSources.id, id)).run();
    return reply.code(204).send();
  });

  app.post('/price-sources/:id/test', async (req) => {
    const row = find(idParam(req.params));
    try {
      await getSourceDefinition(row.type).create(row.config as Record<string, string>, http).test();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  });
}
