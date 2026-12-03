import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { HttpFetch } from '../connectors/types.js';
import type { Db } from '../db/db.js';
import { episodes, offers, profiles, purchaseEpisodes, purchases, titles } from '../db/schema.js';
import { getSummary, getTitleStatus, listTitles } from '../library/status.js';
import { refreshStalePrices, refreshTitlePrices } from '../sources/refresh.js';
import { BadRequest, idParam, NotFound, parse } from './util.js';

const listSchema = z.object({
  kind: z.enum(['movie', 'series']).optional(),
  state: z.enum(['not_owned', 'below_target', 'at_target', 'partial']).optional(),
  search: z.string().optional(),
  sort: z.enum(['title', 'cost', 'progress']).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});
const profileSchema = z.strictObject({ profileId: z.number().int().nullable() });

export function registerTitles(app: FastifyInstance, db: Db, http: HttpFetch, now: () => Date): void {
  const findTitle = (id: number) => {
    const row = db.select().from(titles).where(eq(titles.id, id)).get();
    if (!row) throw new NotFound();
    return row;
  };

  app.get('/titles', async (req) => listTitles(db, parse(listSchema, req.query), now()));

  app.get('/titles/:id', async (req) => {
    const title = findTitle(idParam(req.params));
    const eps = db.select().from(episodes).where(eq(episodes.titleId, title.id))
      .orderBy(asc(episodes.season), asc(episodes.episode)).all();
    const links = db.select().from(purchaseEpisodes)
      .innerJoin(purchases, eq(purchases.id, purchaseEpisodes.purchaseId))
      .where(eq(purchases.titleId, title.id)).all();
    const purchaseList = db.select().from(purchases).where(eq(purchases.titleId, title.id)).all().map((p) => ({
      ...p,
      episodeIds: links.filter((l) => l.purchase_episodes.purchaseId === p.id).map((l) => l.purchase_episodes.episodeId),
    }));
    const allProfiles = db.select().from(profiles).all();
    const profile = allProfiles.find((p) => p.id === title.profileId) ?? allProfiles.find((p) => p.isDefault) ?? null;
    return {
      title,
      episodes: eps,
      purchases: purchaseList,
      offers: db.select().from(offers).where(eq(offers.titleId, title.id)).all(),
      status: getTitleStatus(db, title.id, now()),
      profile,
    };
  });

  app.put('/titles/:id/profile', async (req) => {
    const title = findTitle(idParam(req.params));
    const { profileId } = parse(profileSchema, req.body);
    if (profileId !== null && !db.select().from(profiles).where(eq(profiles.id, profileId)).get()) {
      throw new BadRequest('profileId: profile not found');
    }
    db.update(titles).set({ profileId }).where(eq(titles.id, title.id)).run();
    return { profileId };
  });

  app.post('/titles/:id/refresh-prices', async (req) => {
    const title = findTitle(idParam(req.params));
    return refreshTitlePrices(db, title.id, http, now());
  });

  // Manual "refresh all stale prices": runs in the background; one run at a time.
  let bulkRefresh: Promise<unknown> | null = null;
  app.post('/prices/refresh', async (_req, reply) => {
    if (bulkRefresh) return reply.code(409).send({ error: 'A price refresh is already running', running: true });
    bulkRefresh = refreshStalePrices(db, http, now(), undefined, { all: true })
      .catch((err) => console.error('bulk price refresh failed:', err))
      .finally(() => { bulkRefresh = null; });
    return reply.code(202).send({ running: true });
  });
  app.get('/prices/refresh', async () => ({ running: bulkRefresh !== null }));

  app.get('/summary', async () => getSummary(db, now()));
}
