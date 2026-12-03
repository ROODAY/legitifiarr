import { eq, ne } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/db.js';
import { profiles, titles } from '../db/schema.js';
import { assertValidProfile } from '../domain/formats.js';
import { BadRequest, idParam, NotFound, parse } from './util.js';

const physical = z.enum(['dvd', 'bluray', 'uhd_bluray']).nullable();
const digital = z.enum(['digital_sd', 'digital_hd', 'digital_uhd']).nullable();
const createSchema = z.strictObject({
  name: z.string().min(1),
  physicalMin: physical,
  digitalMin: digital,
  isDefault: z.boolean().optional(),
});
const updateSchema = createSchema.partial();

export function registerProfiles(app: FastifyInstance, db: Db): void {
  const find = (id: number) => {
    const row = db.select().from(profiles).where(eq(profiles.id, id)).get();
    if (!row) throw new NotFound();
    return row;
  };

  app.get('/profiles', async () => db.select().from(profiles).all());

  app.post('/profiles', async (req, reply) => {
    const body = parse(createSchema, req.body);
    assertValidProfile(body);
    const row = db.transaction((tx) => {
      const created = tx.insert(profiles).values({ ...body, isDefault: body.isDefault ?? false }).returning().get();
      if (created.isDefault) tx.update(profiles).set({ isDefault: false }).where(ne(profiles.id, created.id)).run();
      return created;
    });
    return reply.code(201).send(row);
  });

  app.put('/profiles/:id', async (req) => {
    const id = idParam(req.params);
    const existing = find(id);
    const body = parse(updateSchema, req.body);
    assertValidProfile({
      physicalMin: body.physicalMin !== undefined ? body.physicalMin : existing.physicalMin,
      digitalMin: body.digitalMin !== undefined ? body.digitalMin : existing.digitalMin,
    } as Parameters<typeof assertValidProfile>[0]);
    // The default flag can only be moved by marking another profile as default.
    const { isDefault, ...fields } = body;
    db.transaction((tx) => {
      if (Object.keys(fields).length > 0) tx.update(profiles).set(fields).where(eq(profiles.id, id)).run();
      if (isDefault === true) {
        tx.update(profiles).set({ isDefault: false }).where(ne(profiles.id, id)).run();
        tx.update(profiles).set({ isDefault: true }).where(eq(profiles.id, id)).run();
      }
    });
    return find(id);
  });

  app.delete('/profiles/:id', async (req, reply) => {
    const id = idParam(req.params);
    if (find(id).isDefault) throw new BadRequest('cannot delete the default profile');
    db.transaction((tx) => {
      tx.update(titles).set({ profileId: null }).where(eq(titles.profileId, id)).run();
      tx.delete(profiles).where(eq(profiles.id, id)).run();
    });
    return reply.code(204).send();
  });
}
