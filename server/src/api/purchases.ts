import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/db.js';
import { purchases, titles } from '../db/schema.js';
import { FORMATS } from '../domain/types.js';
import { bulkMarkOwned, createPurchase, deletePurchase, extendSeason } from '../ownership/purchases.js';
import { idParam, NotFound, parse } from './util.js';

export const coverageSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('movie') }),
  z.object({ kind: z.literal('complete_series') }),
  z.object({ kind: z.literal('seasons'), seasons: z.array(z.number().int()) }),
  z.object({ kind: z.literal('episode'), season: z.number().int(), episode: z.number().int() }),
]);

const format = z.enum(FORMATS as [string, ...string[]]);
const purchaseSchema = z.strictObject({
  titleId: z.number().int(),
  format,
  coverage: coverageSchema.optional(),
  episodeIds: z.array(z.number().int()).optional(),
  store: z.string().optional(),
  pricePaidMinor: z.number().int().nonnegative().optional(),
  purchasedAt: z.string().optional(),
  notes: z.string().optional(),
  offerId: z.number().int().optional(),
});
const bulkSchema = z.strictObject({
  titleIds: z.array(z.number().int()),
  format,
  store: z.string().optional(),
});
const seasonSchema = z.strictObject({ season: z.number().int() });

type Input = Parameters<typeof createPurchase>[1];

export function registerPurchases(app: FastifyInstance, db: Db): void {
  const requireTitle = (id: number) => {
    if (!db.select({ id: titles.id }).from(titles).where(eq(titles.id, id)).get()) throw new NotFound();
  };

  app.post('/purchases', async (req, reply) => {
    const body = parse(purchaseSchema, req.body) as Input;
    requireTitle(body.titleId);
    return reply.code(201).send({ id: createPurchase(db, body) });
  });

  app.post('/purchases/bulk', async (req) => {
    const body = parse(bulkSchema, req.body) as Parameters<typeof bulkMarkOwned>[1];
    for (const id of body.titleIds) requireTitle(id);
    return { ids: bulkMarkOwned(db, body) };
  });

  app.post('/titles/:id/extend-season', async (req) => {
    const titleId = idParam(req.params);
    requireTitle(titleId);
    const { season } = parse(seasonSchema, req.body);
    return { purchaseId: extendSeason(db, { titleId, season }) };
  });

  app.delete('/purchases/:id', async (req, reply) => {
    const id = idParam(req.params);
    if (!db.select({ id: purchases.id }).from(purchases).where(eq(purchases.id, id)).get()) throw new NotFound();
    deletePurchase(db, id);
    return reply.code(204).send();
  });
}
