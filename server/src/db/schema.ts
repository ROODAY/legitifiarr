import { sql } from 'drizzle-orm';
import { integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { Coverage } from '../domain/types.js';

export const connectors = sqliteTable('connectors', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  apiKey: text('apiKey').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  lastSyncAt: text('lastSyncAt'),
  lastError: text('lastError'),
});

export const profiles = sqliteTable('profiles', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  physicalMin: text('physicalMin'),
  digitalMin: text('digitalMin'),
  isDefault: integer('isDefault', { mode: 'boolean' }).notNull(),
});

export const titles = sqliteTable(
  'titles',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    year: integer('year'),
    tmdbId: integer('tmdbId'),
    tvdbId: integer('tvdbId'),
    imdbId: text('imdbId'),
    posterUrl: text('posterUrl'),
    profileId: integer('profileId').references(() => profiles.id),
    removedFromArr: integer('removedFromArr', { mode: 'boolean' }).notNull().default(false),
    pricesFetchedAt: text('pricesFetchedAt'),
  },
  (t) => [
    uniqueIndex('titles_tmdb_movie_uq').on(t.tmdbId).where(sql`${t.kind} = 'movie'`),
    uniqueIndex('titles_tvdb_series_uq').on(t.tvdbId).where(sql`${t.kind} = 'series'`),
  ],
);

export const titleLinks = sqliteTable(
  'title_links',
  {
    titleId: integer('titleId').notNull().references(() => titles.id),
    connectorId: integer('connectorId').notNull().references(() => connectors.id),
    arrId: integer('arrId').notNull(),
  },
  (t) => [primaryKey({ columns: [t.titleId, t.connectorId] })],
);

export const episodes = sqliteTable(
  'episodes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    titleId: integer('titleId').notNull().references(() => titles.id),
    season: integer('season').notNull(),
    episode: integer('episode').notNull(),
    name: text('name').notNull(),
    airDate: text('airDate'),
    removed: integer('removed', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [uniqueIndex('episodes_title_season_episode_uq').on(t.titleId, t.season, t.episode)],
);

export const priceSources = sqliteTable('price_sources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull(),
  config: text('config', { mode: 'json' }).notNull().$type<Record<string, unknown>>(),
  lastSuccessAt: text('lastSuccessAt'),
  lastError: text('lastError'),
  lastErrorAt: text('lastErrorAt'),
});

export const offers = sqliteTable('offers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  titleId: integer('titleId').notNull().references(() => titles.id),
  priceSourceId: integer('priceSourceId').notNull().references(() => priceSources.id, { onDelete: 'cascade' }),
  store: text('store').notNull(),
  listingTitle: text('listingTitle').notNull(),
  format: text('format').notNull(),
  condition: text('condition'),
  priceMinor: integer('priceMinor').notNull(),
  currency: text('currency').notNull(),
  country: text('country').notNull(),
  url: text('url').notNull(),
  coverage: text('coverage', { mode: 'json' }).$type<Coverage>(),
  confidence: text('confidence').notNull(),
  userConfirmed: integer('userConfirmed', { mode: 'boolean' }).notNull().default(false),
  fetchedAt: text('fetchedAt').notNull(),
});

export const purchases = sqliteTable('purchases', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  titleId: integer('titleId').notNull().references(() => titles.id),
  format: text('format').notNull(),
  store: text('store'),
  pricePaidMinor: integer('pricePaidMinor'),
  currency: text('currency'),
  purchasedAt: text('purchasedAt'),
  notes: text('notes'),
  offerId: integer('offerId'),
  createdAt: text('createdAt').notNull(),
});

export const purchaseEpisodes = sqliteTable(
  'purchase_episodes',
  {
    purchaseId: integer('purchaseId').notNull().references(() => purchases.id, { onDelete: 'cascade' }),
    episodeId: integer('episodeId').notNull().references(() => episodes.id),
  },
  (t) => [primaryKey({ columns: [t.purchaseId, t.episodeId] })],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull().$type<unknown>(),
});
