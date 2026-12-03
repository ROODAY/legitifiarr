import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { episodes, offers, priceSources, profiles, purchaseEpisodes, purchases, titles } from '../db/schema.js';
import { FORMATS, type Coverage, type Condition, type Confidence, type EpisodeRef, type Format, type Profile, type TitleState } from '../domain/types.js';
import { computeTitleStatus, type OfferForStatus, type TitleStatus } from '../domain/status.js';
import { getSettings } from '../settings.js';

export type TitleListItem = {
  id: number;
  kind: 'movie' | 'series';
  title: string;
  year: number | null;
  posterUrl: string | null;
  removedFromArr: boolean;
  profileId: number;
  /** Distinct owned formats (series: only purchases covering a non-removed episode), in FORMATS order. */
  ownedFormats: Format[];
} & TitleStatus;

export interface TitleQueryParams {
  kind?: 'movie' | 'series';
  state?: TitleState;
  search?: string;
  sort?: 'title' | 'cost' | 'progress';
  dir?: 'asc' | 'desc';
}

export interface LibrarySummary {
  titleCount: number;
  atTargetCount: number;
  percentLegit: number;
  costToGoMinor: number;
  titlesWithoutPrice: number;
  spentMinor: number;
  currency: string;
}

type TitleRow = typeof titles.$inferSelect;

function toProfile(p: typeof profiles.$inferSelect): Profile {
  return { id: p.id, name: p.name, physicalMin: p.physicalMin as Profile['physicalMin'], digitalMin: p.digitalMin as Profile['digitalMin'] };
}

function group<T>(rows: T[], key: (r: T) => number): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const r of rows) {
    const k = key(r);
    const l = m.get(k);
    if (l) l.push(r);
    else m.set(k, [r]);
  }
  return m;
}

/** Loads all inputs in a few queries and computes status for the given titles. */
function computeStatuses(db: Db, rows: TitleRow[], now: Date): Map<number, TitleStatus & { profileId: number; ownedFormats: Format[] }> {
  const out = new Map<number, TitleStatus & { profileId: number; ownedFormats: Format[] }>();
  if (rows.length === 0) return out;
  const ids = rows.map((t) => t.id);
  const settings = getSettings(db);

  const allProfiles = db.select().from(profiles).all();
  const defaultProfile = allProfiles.find((p) => p.isDefault) ?? allProfiles[0];
  if (!defaultProfile) throw new Error('no profiles configured');
  const profileById = new Map(allProfiles.map((p) => [p.id, p]));

  const epsByTitle = group(
    db.select().from(episodes).where(and(inArray(episodes.titleId, ids), eq(episodes.removed, false))).all(),
    (e) => e.titleId,
  );
  const purchasesByTitle = group(
    db.select({ id: purchases.id, titleId: purchases.titleId, format: purchases.format }).from(purchases)
      .where(inArray(purchases.titleId, ids)).all(),
    (p) => p.titleId,
  );
  const ownedEpRows = db
    .select({ titleId: purchases.titleId, episodeId: purchaseEpisodes.episodeId, format: purchases.format })
    .from(purchaseEpisodes)
    .innerJoin(purchases, eq(purchases.id, purchaseEpisodes.purchaseId))
    .innerJoin(episodes, eq(episodes.id, purchaseEpisodes.episodeId))
    .where(and(inArray(purchases.titleId, ids), eq(episodes.removed, false)))
    .all();
  const ownedEpByTitle = group(ownedEpRows, (r) => r.titleId);
  const offersByTitle = group(
    db
      .select({
        titleId: offers.titleId, id: offers.id, sourceType: priceSources.type, format: offers.format,
        condition: offers.condition, priceMinor: offers.priceMinor, currency: offers.currency, country: offers.country,
        coverage: offers.coverage, confidence: offers.confidence, userConfirmed: offers.userConfirmed,
      })
      .from(offers)
      .innerJoin(priceSources, eq(priceSources.id, offers.priceSourceId))
      .where(and(inArray(offers.titleId, ids), eq(priceSources.enabled, true)))
      .all(),
    (o) => o.titleId,
  );

  for (const t of rows) {
    const profileRow = (t.profileId !== null ? profileById.get(t.profileId) : undefined) ?? defaultProfile;
    const kind = t.kind as 'movie' | 'series';
    const eps: EpisodeRef[] = (epsByTitle.get(t.id) ?? []).map((e) => ({
      id: e.id, season: e.season, episode: e.episode, airDate: e.airDate,
    }));
    const owned =
      kind === 'movie'
        ? (purchasesByTitle.get(t.id) ?? []).map((p) => ({ episodeId: null, format: p.format as Format }))
        : (ownedEpByTitle.get(t.id) ?? []).map((r) => ({ episodeId: r.episodeId, format: r.format as Format }));
    const offerList: OfferForStatus[] = (offersByTitle.get(t.id) ?? []).map((o) => ({
      id: o.id,
      sourceType: o.sourceType,
      format: o.format as Format,
      condition: o.condition as Condition | null,
      priceMinor: o.priceMinor,
      currency: o.currency,
      country: o.country,
      coverage: o.coverage as Coverage | null,
      confidence: o.confidence as Confidence,
      userConfirmed: o.userConfirmed,
    }));
    const status = computeTitleStatus({
      kind,
      episodes: eps,
      owned,
      profile: toProfile(profileRow),
      mode: settings.displayMode,
      includeSpecials: settings.includeSpecials,
      now,
      offers: offerList,
      filters: settings.offerFilters,
      currency: settings.market.currency,
      country: settings.market.country,
    });
    const ownedSet = new Set(owned.map((o) => o.format));
    out.set(t.id, { ...status, profileId: profileRow.id, ownedFormats: FORMATS.filter((f) => ownedSet.has(f)) });
  }
  return out;
}

export function getTitleStatus(db: Db, titleId: number, now: Date): TitleStatus {
  const row = db.select().from(titles).where(eq(titles.id, titleId)).get();
  if (!row) throw new Error(`title ${titleId} not found`);
  const { profileId: _profileId, ownedFormats: _ownedFormats, ...status } = computeStatuses(db, [row], now).get(titleId)!;
  return status;
}

export function listTitles(db: Db, q: TitleQueryParams, now: Date): TitleListItem[] {
  let rows = db.select().from(titles).all();
  if (q.kind) rows = rows.filter((t) => t.kind === q.kind);
  if (q.search) {
    const s = q.search.toLowerCase();
    rows = rows.filter((t) => t.title.toLowerCase().includes(s));
  }
  const withPurchases = new Set(db.select({ id: purchases.titleId }).from(purchases).all().map((p) => p.id));
  rows = rows.filter((t) => !t.removedFromArr || withPurchases.has(t.id));

  const statuses = computeStatuses(db, rows, now);
  let items: TitleListItem[] = rows.map((t) => ({
    id: t.id,
    kind: t.kind as 'movie' | 'series',
    title: t.title,
    year: t.year,
    posterUrl: t.posterUrl,
    removedFromArr: t.removedFromArr,
    ...statuses.get(t.id)!,
  }));
  if (q.state) items = items.filter((i) => i.state === q.state);

  const sign = q.dir === 'desc' ? -1 : 1;
  const byTitle = (a: TitleListItem, b: TitleListItem) => a.title.localeCompare(b.title);
  if (q.sort === 'cost') {
    items.sort((a, b) => {
      if (a.costToGoMinor === null && b.costToGoMinor === null) return byTitle(a, b);
      if (a.costToGoMinor === null) return 1;
      if (b.costToGoMinor === null) return -1;
      return sign * (a.costToGoMinor - b.costToGoMinor) || byTitle(a, b);
    });
  } else if (q.sort === 'progress') {
    const ratio = (i: TitleListItem) => (i.totalCount === 0 ? 0 : i.doneCount / i.totalCount);
    items.sort((a, b) => sign * (ratio(a) - ratio(b)) || byTitle(a, b));
  } else {
    items.sort((a, b) => sign * byTitle(a, b));
  }
  return items;
}

export function getSummary(db: Db, now: Date): LibrarySummary {
  const { currency } = getSettings(db).market;
  // Series with nothing aired yet are not "owned"; keep them out of the headline numbers.
  const items = listTitles(db, {}, now).filter((i) => !(i.kind === 'series' && i.totalCount === 0));
  const atTargetCount = items.filter((i) => i.state === 'at_target').length;
  const costs = items.map((i) => i.costToGoMinor);
  const spentMinor = db
    .select({ price: purchases.pricePaidMinor, currency: purchases.currency })
    .from(purchases)
    .all()
    .reduce((sum, p) => (p.price !== null && (p.currency === null || p.currency === currency) ? sum + p.price : sum), 0);
  return {
    titleCount: items.length,
    atTargetCount,
    percentLegit: items.length === 0 ? 0 : Math.round((atTargetCount / items.length) * 1000) / 10,
    costToGoMinor: costs.reduce<number>((s, c) => s + (c ?? 0), 0),
    titlesWithoutPrice: costs.filter((c) => c === null).length,
    spentMinor,
    currency,
  };
}
