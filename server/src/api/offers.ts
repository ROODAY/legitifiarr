import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/db.js';
import { offers } from '../db/schema.js';
import type { Coverage } from '../domain/types.js';
import { coverageSchema } from './purchases.js';
import { idParam, NotFound, parse } from './util.js';

const patchSchema = z.strictObject({
  coverage: coverageSchema.optional(),
  userConfirmed: z.boolean().optional(),
});

export function registerOffers(app: FastifyInstance, db: Db): void {
  app.patch('/offers/:id', async (req) => {
    const id = idParam(req.params);
    if (!db.select({ id: offers.id }).from(offers).where(eq(offers.id, id)).get()) throw new NotFound();
    const body = parse(patchSchema, req.body);
    const set: Partial<typeof offers.$inferInsert> = {};
    if (body.coverage !== undefined) set.coverage = body.coverage as Coverage;
    if (body.userConfirmed !== undefined) set.userConfirmed = body.userConfirmed;
    if (Object.keys(set).length > 0) db.update(offers).set(set).where(eq(offers.id, id)).run();
    return db.select().from(offers).where(eq(offers.id, id)).get();
  });
}
