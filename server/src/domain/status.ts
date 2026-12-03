import { cheapestCover, type CoverOption } from './cheapestCover.js';
import { MOVIE_UNIT, isCountable, resolveCoverage } from './coverage.js';
import { episodeState, formatTier, meetsProfile } from './formats.js';
import type {
  Condition, Confidence, Coverage, DisplayMode, EpisodeRef, Format, Profile, TitleState,
} from './types.js';

export interface OfferForStatus {
  id: number;
  sourceType: string;
  format: Format;
  condition: Condition | null;
  priceMinor: number;
  currency: string;
  country: string;
  coverage: Coverage | null;
  confidence: Confidence;
  userConfirmed: boolean;
}

export interface OfferFilters {
  formats?: Format[];
  sourceTypes?: string[];
  conditions?: Condition[];
}

export interface TitleStatusInput {
  kind: 'movie' | 'series';
  episodes: EpisodeRef[];
  /** Movie rows use episodeId null. */
  owned: { episodeId: number | null; format: Format }[];
  profile: Profile;
  mode: DisplayMode;
  includeSpecials: boolean;
  now: Date;
  offers: OfferForStatus[];
  filters: OfferFilters;
  /** Active market currency. */
  currency: string;
  /** Active market country; offers fetched for another country are ineligible. */
  country: string;
}

export interface TitleStatus {
  state: TitleState;
  doneCount: number;
  totalCount: number;
  costToGoMinor: number | null;
  suggestedOfferIds: number[];
  partialSeasons: number[];
}

export function isOfferEligible(
  o: OfferForStatus,
  profile: Profile,
  mode: DisplayMode,
  filters: OfferFilters,
  currency: string,
  country: string,
): boolean {
  if (o.coverage === null) return false;
  if (o.confidence !== 'high' && !o.userConfirmed) return false;
  if (o.currency !== currency || o.country !== country) return false;
  if (filters.formats?.length && !filters.formats.includes(o.format)) return false;
  if (filters.sourceTypes?.length && !filters.sourceTypes.includes(o.sourceType)) return false;
  if (filters.conditions?.length && o.condition !== null && !filters.conditions.includes(o.condition)) return false;
  if (mode === 'format' && !meetsProfile(o.format, profile)) return false;
  return true;
}

export function computeTitleStatus(input: TitleStatusInput): TitleStatus {
  const { kind, episodes, owned, profile, mode, offers, filters, currency, country } = input;
  const countable = episodes.filter((e) => isCountable(e, { includeSpecials: input.includeSpecials, now: input.now }));
  const units = kind === 'movie' ? [MOVIE_UNIT] : countable.map((e) => e.id);

  const ownedByUnit = new Map<number, Format[]>();
  for (const row of owned) {
    const unit = kind === 'movie' ? MOVIE_UNIT : row.episodeId;
    if (unit === null) continue;
    const list = ownedByUnit.get(unit) ?? [];
    list.push(row.format);
    ownedByUnit.set(unit, list);
  }

  const formatsOf = (u: number): Format[] => ownedByUnit.get(u) ?? [];
  const doneUnits = units.filter((u) => episodeState(formatsOf(u), profile, mode) === 'at_target');
  const ownedAny = units.filter((u) => formatsOf(u).length > 0);

  let state: TitleState;
  if (doneUnits.length === units.length) state = 'at_target';
  else if (ownedAny.length === 0) state = 'not_owned';
  else if (ownedAny.length === units.length) state = 'below_target';
  else state = 'partial';

  const partialSeasons: number[] = [];
  if (kind === 'series') {
    const seasons = new Map<number, { some: boolean; none: boolean }>();
    for (const e of countable) {
      const s = seasons.get(e.season) ?? { some: false, none: false };
      if (formatsOf(e.id).length > 0) s.some = true;
      else s.none = true;
      seasons.set(e.season, s);
    }
    for (const [season, s] of seasons) if (s.some && s.none) partialSeasons.push(season);
    partialSeasons.sort((a, b) => a - b);
  }

  const doneSet = new Set(doneUnits);
  const needed = units.filter((u) => !doneSet.has(u));
  let costToGoMinor: number | null = 0;
  let suggestedOfferIds: number[] = [];
  if (needed.length > 0) {
    const options: CoverOption[] = offers.flatMap((o) =>
      o.coverage !== null && isOfferEligible(o, profile, mode, filters, currency, country)
        ? [{ offerId: o.id, priceMinor: o.priceMinor, unitIds: resolveCoverage(o.coverage, episodes), rank: formatTier(o.format) }]
        : [],
    );
    const cover = cheapestCover(needed, options);
    costToGoMinor = cover ? cover.totalMinor : null;
    suggestedOfferIds = cover ? cover.offerIds : [];
  }

  return { state, doneCount: doneUnits.length, totalCount: units.length, costToGoMinor, suggestedOfferIds, partialSeasons };
}
