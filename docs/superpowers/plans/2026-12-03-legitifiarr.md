# Legitifiarr Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A self-hosted *arr-style app that imports a Sonarr/Radarr library, finds legit copies (physical/digital) with prices from pluggable sources, tracks ownership against per-title format targets, and shows the cost to go legit.

**Architecture:** One Node process (Fastify) serves a JSON API under `/api/v1`, the built React SPA, and in-process scheduled jobs (library sync, price refresh). SQLite via Drizzle. Pure domain logic (formats, coverage, cheapest cover, title status) is separated from I/O so it can be unit-tested. Connectors and price sources are registry-based plugins that receive an injected `fetch`, so tests run on recorded fixtures.

**Tech Stack:** Node 22, TypeScript (strict, ESM), npm workspaces, Fastify 5, better-sqlite3 + drizzle-orm + drizzle-kit, croner, cheerio, zod, vitest; web: Vite, React 18, Mantine 7, TanStack Query 5, react-router 6.

**Spec:** `docs/superpowers/specs/2026-12-03-legitifiarr-design.md`

## Global Constraints

- **Market-agnostic code, US defaults.**
  - Nothing hard-codes a country, currency or language outside `DEFAULT_MARKET` (`{ country: 'US', currency: 'USD', language: 'en' }` in `domain/market.ts`) and per-source lookup tables.
  - The active market is the `market` setting. Sources read it from `TitleQuery.market`.
  - Each source declares `supportedCountries`, and refresh skips sources that don't support the active country.
  - Every offer and purchase stores its `currency`. Totals count only offers in the active market's currency; there's no FX conversion in v1.
  - The UI formats money with `Intl.NumberFormat` using the currency. No `$` is hard-coded.
- Money is stored and passed as **integer minor units** (e.g. cents) everywhere (`priceMinor`, `pricePaidMinor`, `costToGoMinor`), always alongside a `currency` (ISO 4217). Never floats.
- Sonarr/Radarr are read-only: connectors issue `GET` requests only.
- No paid services. Tests never touch the network: every connector/source takes an injected `fetch` (`HttpFetch = typeof fetch`) and is tested against fixtures in `server/test/fixtures/`.
- Format values (exact strings): `dvd`, `bluray`, `uhd_bluray`, `digital_sd`, `digital_hd`, `digital_uhd`. Physical order `dvd < bluray < uhd_bluray`; digital order `digital_sd < digital_hd < digital_uhd`. Physical and digital are never compared.
- A profile has `physicalMin: PhysicalFormat | null` and `digitalMin: DigitalFormat | null`; at least one non-null. At target = meets **any** non-null target.
- Low-confidence offers, and offers with unknown coverage, are excluded from totals and cheapest path unless `userConfirmed`.
- Unaired episodes (null `airDate` or `airDate` after now) never count. Season 0 counts only when `includeSpecials` is true (default false).
- Titles dedupe on TMDB ID (movies) or TVDB ID (series) across connector instances.
- Single Docker container. Config dir from env `LEGITIFIARR_CONFIG_DIR` (default `./config`, `/config` in Docker), DB file `legitifiarr.db` inside it. Port from env `PORT`, default `9393`.
- Auth is off by default. When on, `/api/*` accepts the `X-Api-Key` header or HTTP Basic credentials. The UI uses Basic.
- Commit messages are conventional (`feat:`, `test:`, `chore:`) and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A re-sync after the user marks ownership must keep the ownership.** Episodes are upserted by `(titleId, season, episode)` and never deleted and recreated. Test: Task 6 `keeps purchases across re-sync`.
2. **An unreachable *arr or a bad API key** fails that connector's sync only. Existing titles stay untouched, and the error is stored on the connector. Test: Task 6 `failed fetch leaves library unchanged and records error`.
3. **One price source throwing or returning garbage** must not lose other sources' offers or that source's previous offers. Its error goes to source health. Test: Task 8 `failing source keeps its old offers and others still refresh`.
4. **A show that no eligible offers can cover** shows "no price" (`costToGoMinor: null`), not $0, and the summary counts it in `titlesWithoutPrice`. Tests: Task 3 `returns null when uncoverable`, Task 7 `summary counts titles without price`.
5. **Same-title remakes** (e.g. *Dune* 1984 vs 2021) must not match the wrong year at high confidence. Tests: Task 8 `remake with different year is low confidence`, Task 9 `listing with wrong year is low confidence`.

---

## File Structure

```
package.json                      root, npm workspaces ["server","web"], scripts: dev, build, test
server/
  package.json, tsconfig.json, vitest.config.ts, drizzle.config.ts
  drizzle/                        generated migrations (drizzle-kit)
  src/
    domain/types.ts               Format, Profile, Coverage, EpisodeRef, states
    domain/formats.ts             format ladders, meetsProfile, episodeState
    domain/coverage.ts            isCountable, resolveCoverage
    domain/cheapestCover.ts       set-cover solver
    domain/status.ts              computeTitleStatus (pure)
    db/schema.ts, db/db.ts        Drizzle schema, openDb + migrate
    settings.ts                   typed app settings over key/value table
    connectors/types.ts, sonarr.ts, radarr.ts, registry.ts
    library/sync.ts               syncConnector, syncAll
    library/status.ts             DB-backed title status, list, summary
    ownership/purchases.ts        createPurchase, bulkMarkOwned, extendSeason, deletePurchase
    sources/types.ts, registry.ts, http.ts, titleMatch.ts, refresh.ts
    sources/itunes.ts, sources/ebay.ts, sources/listingParser.ts, sources/justwatch.ts
    api/*.ts                      Fastify route plugins
    auth.ts, jobs/scheduler.ts, app.ts (buildApp), main.ts, config.ts
  test/                           mirrors src/, plus fixtures/
web/
  package.json, vite.config.ts, tsconfig.json, index.html
  src/main.tsx, App.tsx, api/client.ts, lib/format.ts, lib/offers.ts
  src/pages/Dashboard.tsx, Library.tsx, TitleDetail.tsx, settings/*.tsx
Dockerfile, .dockerignore, README.md
```

Web imports server DTO types with `import type` via the tsconfig path alias `@server/*` → `../server/src/*`.

---

### Task 1: Scaffold + format domain

**Files:**
- Create: root `package.json`, `.gitignore` (node_modules, dist, config, *.db), `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/src/domain/types.ts`, `server/src/domain/market.ts`, `server/src/domain/formats.ts`
- Test: `server/test/domain/formats.test.ts`

**Interfaces:**
- Produces (`domain/types.ts`):
  ```ts
  export type PhysicalFormat = 'dvd' | 'bluray' | 'uhd_bluray';
  export type DigitalFormat = 'digital_sd' | 'digital_hd' | 'digital_uhd';
  export type Format = PhysicalFormat | DigitalFormat;
  export const FORMATS: readonly Format[];
  export interface Profile { id: number; name: string; physicalMin: PhysicalFormat | null; digitalMin: DigitalFormat | null }
  export type EpisodeState = 'not_owned' | 'below_target' | 'at_target';
  export type TitleState = EpisodeState | 'partial';
  export type DisplayMode = 'simple' | 'format';
  export type Coverage =
    | { kind: 'movie' }
    | { kind: 'complete_series' }
    | { kind: 'seasons'; seasons: number[] }
    | { kind: 'episode'; season: number; episode: number };
  export interface EpisodeRef { id: number; season: number; episode: number; airDate: string | null }
  export type Confidence = 'high' | 'low';
  export type Condition = 'new' | 'used';
  ```
- Produces (`domain/market.ts`): `export interface Market { country: string; currency: string; language: string }` (ISO 3166-1 alpha-2, ISO 4217, ISO 639-1) and `export const DEFAULT_MARKET: Market = { country: 'US', currency: 'USD', language: 'en' }`. This is the only place US/USD/en appear as defaults.
- Produces (`domain/formats.ts`): `isPhysical(f: Format): f is PhysicalFormat`, `meetsProfile(f: Format, p: Profile): boolean`, `episodeState(owned: Format[], p: Profile, mode: DisplayMode): EpisodeState`, `assertValidProfile(p: Pick<Profile,'physicalMin'|'digitalMin'>): void` (throws `Error('profile needs a physical or digital target')`).

- [ ] **Step 1: Scaffold.** Root `package.json` with `"private": true, "workspaces": ["server","web"]`, scripts `test: npm -w server test`. Server: `"type": "module"`, deps `fastify @fastify/static better-sqlite3 drizzle-orm croner cheerio zod`, dev deps `typescript tsx vitest drizzle-kit @types/node @types/better-sqlite3`, scripts `dev: tsx watch src/main.ts`, `build: tsc -p .`, `test: vitest run`. tsconfig: `strict`, `module/moduleResolution: NodeNext`, `target ES2022`, `outDir dist`. Run `npm install`.

- [ ] **Step 2: Write the failing tests** in `server/test/domain/formats.test.ts`:
  ```ts
  const p = (physicalMin: any, digitalMin: any) => ({ id: 1, name: 'x', physicalMin, digitalMin });
  test('physical ladder', () => {
    expect(meetsProfile('bluray', p('bluray', null))).toBe(true);
    expect(meetsProfile('uhd_bluray', p('bluray', null))).toBe(true);
    expect(meetsProfile('dvd', p('bluray', null))).toBe(false);
  });
  test('digital never satisfies a physical-only profile', () => {
    expect(meetsProfile('digital_uhd', p('dvd', null))).toBe(false);
  });
  test('either target satisfies', () => {
    const prof = p('uhd_bluray', 'digital_hd');
    expect(meetsProfile('digital_hd', prof)).toBe(true);
    expect(meetsProfile('bluray', prof)).toBe(false);
  });
  test('episodeState', () => {
    const prof = p('bluray', null);
    expect(episodeState([], prof, 'format')).toBe('not_owned');
    expect(episodeState(['dvd'], prof, 'format')).toBe('below_target');
    expect(episodeState(['dvd', 'bluray'], prof, 'format')).toBe('at_target');
    expect(episodeState(['dvd'], prof, 'simple')).toBe('at_target');
  });
  test('profile needs a target', () => {
    expect(() => assertValidProfile({ physicalMin: null, digitalMin: null })).toThrow('profile needs a physical or digital target');
  });
  ```

- [ ] **Step 3: Run** `npm -w server test`. Expected: FAIL (module not found).
- [ ] **Step 4: Implement** `types.ts` and `formats.ts` (rank by index in each ladder array).
- [ ] **Step 5: Run** `npm -w server test`. Expected: PASS.
- [ ] **Step 6: Commit** `chore: scaffold workspace; feat: format ladders and profile evaluation`.

---

### Task 2: Coverage resolution

**Files:**
- Create: `server/src/domain/coverage.ts`
- Test: `server/test/domain/coverage.test.ts`

**Interfaces:**
- Consumes: `Coverage`, `EpisodeRef` (Task 1).
- Produces:
  - `isCountable(ep: EpisodeRef, opts: { includeSpecials: boolean; now: Date }): boolean`. False if `airDate` is null or after `now`, or if `season === 0 && !includeSpecials`.
  - `resolveCoverage(c: Coverage, episodes: EpisodeRef[]): number[]` returns episode ids. `movie` → `[MOVIE_UNIT]`; `complete_series` → all ids; `seasons` → ids whose season is in the list; `episode` → the matching id or `[]`.
  - `export const MOVIE_UNIT = 0`, the sentinel unit id used for a movie.

- [ ] **Step 1: Write failing tests:** a fixture of eps S0E1, S1E1, S1E2, S2E1 (aired 2020-01-01), plus S2E2 (airDate `2099-01-01`) and S2E3 (`null`). Assert:
  - `isCountable` is false for S0E1 by default and true with `includeSpecials`.
  - `isCountable` is false for S2E2 and S2E3 with `now = 2026-12-03`.
  - `resolveCoverage({kind:'seasons',seasons:[1]})` returns the S1 ids.
  - `complete_series` returns all 6 ids.
  - `episode` S2E1 returns its id, and S9E9 returns `[]`.
  - `movie` returns `[0]`.
- [ ] **Step 2: Run** `npm -w server test -- coverage`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: coverage resolution and countable-episode rules`.

---

### Task 3: Cheapest cover solver

**Files:**
- Create: `server/src/domain/cheapestCover.ts`
- Test: `server/test/domain/cheapestCover.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface CoverOption { offerId: number; priceMinor: number; unitIds: number[] }
  export interface CoverResult { offerIds: number[]; totalMinor: number }
  export function cheapestCover(needed: number[], options: CoverOption[]): CoverResult | null
  ```
  - `needed` empty → `{ offerIds: [], totalMinor: 0 }`.
  - Some needed unit is covered by no option → `null`.
  - The result is exact (minimum total). On ties, prefer fewer offers.

- [ ] **Step 1: Write failing tests** (units are episode ids; S4 = [40,41], S5 = [50,51], S6 = [60,61]):
  - `prefers box set when cheaper`: needed = S4+S5+S6; options are S4, S5 and S6 at 2000 each, plus complete series [10,11,40,41,50,51,60,61] at 4500 → offer ids `[completeSeries]`, total 4500.
  - `prefers seasons when cheaper`: same, but seasons at 1000 each → three season offers, total 3000.
  - `fills a single gained episode with an episode offer`: needed = [41]; options are S4 at 2000 and episode [41] at 299 → total 299.
  - `returns null when uncoverable`: needed = [40, 99]; options cover only [40] → `null`.
  - `empty need costs zero`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** using this algorithm (the signature doesn't determine it):
  1. Intersect each option's `unitIds` with `needed`. Drop options that cover nothing.
  2. For options with an identical covered set, keep only the cheapest.
  3. Drop any option dominated by another, i.e. one that covers a superset at a price ≤ this option's.
  4. Branch and bound: pick the uncovered unit with the fewest covering options. Branch over those options in ascending price. Prune when the running cost ≥ the best found. Return the best.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: exact cheapest-cover solver`.

---

### Task 4: Title status (pure)

**Files:**
- Create: `server/src/domain/status.ts`
- Test: `server/test/domain/status.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  ```ts
  export interface OfferForStatus { id: number; sourceType: string; format: Format; condition: Condition | null; priceMinor: number; currency: string; coverage: Coverage | null; confidence: Confidence; userConfirmed: boolean }
  export interface OfferFilters { formats?: Format[]; sourceTypes?: string[]; conditions?: Condition[] }
  export interface TitleStatusInput {
    kind: 'movie' | 'series'; episodes: EpisodeRef[];
    owned: { episodeId: number | null; format: Format }[];   // movie rows use episodeId null
    profile: Profile; mode: DisplayMode; includeSpecials: boolean; now: Date;
    offers: OfferForStatus[]; filters: OfferFilters; currency: string;   // active market currency
  }
  export interface TitleStatus { state: TitleState; doneCount: number; totalCount: number; costToGoMinor: number | null; suggestedOfferIds: number[]; partialSeasons: number[] }
  export function isOfferEligible(o: OfferForStatus, profile: Profile, mode: DisplayMode, filters: OfferFilters, currency: string): boolean
  export function computeTitleStatus(input: TitleStatusInput): TitleStatus
  ```
  Rules:
  - **Units.** For a series, the units are the countable episodes. A movie is a single unit, `MOVIE_UNIT`.
  - **Done.** A unit is done when `episodeState(...) === 'at_target'`.
  - **Title state.**
    - `at_target` if every unit is done.
    - `not_owned` if no unit owns anything.
    - `below_target` if every unit owns something but some aren't done.
    - `partial` otherwise.
    - A series with 0 countable units is `at_target`.
  - **Eligible offers.** An offer is eligible when all of these hold:
    - it has non-null coverage;
    - it is high confidence or `userConfirmed`;
    - its `currency` equals the active currency (no FX in v1);
    - it passes the filters (an empty or absent filter allows all);
    - in `format` mode, it also passes `meetsProfile`.
  - **Cost.** Run `cheapestCover` over the not-done units, using the eligible offers resolved with `resolveCoverage`.
  - **Partial seasons.** `partialSeasons` lists the countable seasons where some units own something and some own nothing, sorted ascending.

- [ ] **Step 1: Write failing tests:**
  - `movie not owned uses cheapest eligible offer`: offers are a bluray at 1500, a dvd at 500, and a low-confidence bluray at 100. Profile is physical bluray. In `format` mode: `costToGoMinor` 1500, state `not_owned`. In `simple` mode: `costToGoMinor` 500.
  - `low confidence counts once user confirmed`: the same 100 offer with `userConfirmed: true` → 100.
  - `series partial with partialSeasons`: S1 fully owned on bluray, S2 has 1 of 2 episodes owned → state `partial`, `doneCount` 3, `totalCount` 4, `partialSeasons` `[2]`.
  - `below_target`: every episode is owned on dvd, profile bluray, `format` mode → `below_target`. Same data in `simple` mode → `at_target`, cost 0.
  - `uncoverable gives null cost`.
  - `filters restrict sources and conditions`: a used eBay offer at 300 and a new offer at 900, with filter `conditions: ['new']` → 900.
  - `ignores offers in another currency`: a GBP offer at 100 and a USD offer at 900, with `currency: 'USD'` → 900.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: pure title status computation`.

---

### Task 5: Database, settings, connectors

**Files:**
- Create: `server/src/db/schema.ts`, `server/src/db/db.ts`, `server/drizzle.config.ts`, `server/src/settings.ts`, `server/src/connectors/types.ts`, `server/src/connectors/sonarr.ts`, `server/src/connectors/radarr.ts`, `server/src/connectors/registry.ts`
- Test: `server/test/db/settings.test.ts`, `server/test/connectors/sonarr.test.ts`, `server/test/connectors/radarr.test.ts`, fixtures `server/test/fixtures/sonarr/{series.json,episodes-1.json}`, `server/test/fixtures/radarr/movie.json`

**Interfaces:**
- Produces (schema, Drizzle `sqliteTable`; integer timestamps as ISO text):
  - `connectors(id pk, type text, name text, url text, apiKey text, enabled int bool default 1, lastSyncAt text null, lastError text null)`
  - `titles(id pk, kind text, title text, year int null, tmdbId int null, tvdbId int null, imdbId text null, profileId int null fk profiles, removedFromArr int bool default 0, pricesFetchedAt text null)`
    - unique index on `tmdbId` where kind = 'movie'
    - unique index on `tvdbId` where kind = 'series'
  - `title_links(titleId fk, connectorId fk, arrId int, pk(titleId, connectorId))`
  - `episodes(id pk, titleId fk, season int, episode int, name text, airDate text null, removed int bool default 0, unique(titleId, season, episode))`
  - `profiles(id pk, name text, physicalMin text null, digitalMin text null, isDefault int bool)`
  - `purchases(id pk, titleId fk, format text, store text null, pricePaidMinor int null, currency text null, purchasedAt text null, notes text null, offerId int null, createdAt text)`
  - `purchase_episodes(purchaseId fk cascade, episodeId fk, pk(purchaseId, episodeId))`
  - `price_sources(id pk, type text, name text, enabled int bool, config text json, lastSuccessAt text null, lastError text null, lastErrorAt text null)`
  - `offers(id pk, titleId fk, priceSourceId fk cascade, store text, listingTitle text, format text, condition text null, priceMinor int, currency text, country text, url text, coverage text json null, confidence text, userConfirmed int bool default 0, fetchedAt text)`
  - `settings(key text pk, value text json)`
- `openDb(file: string): Db` (better-sqlite3 + drizzle) runs migrations from `server/drizzle`. If no profile exists, it seeds a default profile `{name:'Any physical or digital', physicalMin:'dvd', digitalMin:'digital_sd', isDefault:true}`. Exports `type Db`.
- `settings.ts`:
  ```ts
  export interface AppSettings { market: Market; displayMode: DisplayMode; includeSpecials: boolean; offerFilters: OfferFilters;
    authEnabled: boolean; authUsername: string | null; authPasswordHash: string | null; apiKey: string;
    librarySyncCron: string; priceRefreshCron: string; priceStaleDays: number; priceRefreshBatch: number }
  export function getSettings(db: Db): AppSettings
  export function updateSettings(db: Db, patch: Partial<AppSettings>): AppSettings
  ```
  - Defaults: `DEFAULT_MARKET`, `simple`, `false`, `{}`, `false`, `null`, `null`, a 32-hex `apiKey` generated and persisted on first read, `'0 */6 * * *'`, `'15 * * * *'`, `7`, `25`.
- `connectors/types.ts`:
  ```ts
  export type HttpFetch = typeof fetch;
  export interface LibraryMovie { kind: 'movie'; arrId: number; title: string; year: number | null; tmdbId: number; imdbId: string | null }
  export interface LibraryEpisode { season: number; episode: number; name: string; airDate: string | null }
  export interface LibrarySeries { kind: 'series'; arrId: number; title: string; year: number | null; tvdbId: number; tmdbId: number | null; imdbId: string | null; episodes: LibraryEpisode[] }
  export type LibraryItem = LibraryMovie | LibrarySeries;
  export interface ArrConnector { testConnection(): Promise<void>; fetchLibrary(): Promise<LibraryItem[]> }
  export interface ConnectorDefinition { type: 'sonarr' | 'radarr'; label: string; create(cfg: { url: string; apiKey: string }, http: HttpFetch): ArrConnector }
  ```
- `registry.ts`: `connectorDefinitions: ConnectorDefinition[]`, `getConnectorDefinition(type: string): ConnectorDefinition` (throws `Error('unknown connector type: <type>')`).
- **Sonarr calls:** `GET {url}/api/v3/system/status` (test), `GET {url}/api/v3/series`, then `GET {url}/api/v3/episode?seriesId={id}` per series. Header `X-Api-Key`. Use `airDateUtc` for `airDate`, and `id`/`tvdbId`/`tmdbId`/`imdbId`/`title`/`year`.
- **Radarr calls:** `GET {url}/api/v3/movie`. Strip trailing slash from `url`. A non-2xx response throws `Error('<label> returned HTTP <status>')`.

- [ ] **Step 1: Write fixtures** from the Sonarr/Radarr v3 API docs (2 series with a few episodes, including an unaired one, and 2 movies). Write the failing tests:
  - Settings: defaults round-trip, `updateSettings` persists, and `apiKey` is stable across `getSettings` calls on the same db (use `openDb(':memory:')`).
  - Sonarr: a fake fetch serves the fixtures by URL → 2 series with the right episode counts, and the `X-Api-Key` header is sent.
  - Radarr: maps `tmdbId`/`year`.
  - Both: a 401 response makes `fetchLibrary` reject with `'Sonarr returned HTTP 401'`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the schema, then run `npx drizzle-kit generate` (dialect sqlite, out `./drizzle`). Then implement `db.ts`, `settings.ts` and the connectors.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: sqlite schema, settings, sonarr/radarr connectors`.

---

### Task 6: Library sync

**Files:**
- Create: `server/src/library/sync.ts`
- Test: `server/test/library/sync.test.ts`

**Interfaces:**
- Consumes: `Db`, schema, `ArrConnector`, `LibraryItem`.
- Produces:
  ```ts
  export interface SyncResult { added: number; updated: number; removed: number }
  export function syncConnector(db: Db, connectorId: number, items: LibraryItem[]): SyncResult
  export async function syncAll(db: Db, http: HttpFetch): Promise<Record<number, SyncResult | { error: string }>>
  ```
  - `syncConnector` runs in one transaction:
    - Upsert titles by `tmdbId` for movies, `tvdbId` for series.
    - Upsert `title_links(titleId, connectorId, arrId)`.
    - Upsert episodes by `(titleId, season, episode)`, updating name and airDate and setting `removed=0`. Episodes missing from the item get `removed=1`.
    - Delete links from this connector for titles it no longer returns. A title left with no links gets `removedFromArr=1`; a title that has links gets `removedFromArr=0`.
  - `syncAll` handles each enabled connector in turn: create it via the registry, `fetchLibrary()`, then `syncConnector`. On success it sets `lastSyncAt` and clears `lastError`. On a throw it stores `lastError = err.message` and writes nothing else for that connector.
  - Removed episodes are excluded from status units (Task 7).

- [ ] **Step 1: Write failing tests:**
  - `dedupes a movie across two radarr instances`: the same TMDB ID from connectors 1 and 2 → one title, two links.
  - `keeps purchases across re-sync`: sync, create a purchase row covering an episode, sync again with the same items → the purchase and `purchase_episodes` row still exist with the same episode id.
  - `flags titles removed from arr`.
  - `new episode appears as new row`.
  - `failed fetch leaves library unchanged and records error`: `syncAll` with a fetch that rejects → title count unchanged, and `connectors.lastError` contains the message.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: library sync with dedupe and removal flags`.

---

### Task 7: Ownership + DB-backed status and summary

**Files:**
- Create: `server/src/ownership/purchases.ts`, `server/src/library/status.ts`
- Test: `server/test/ownership/purchases.test.ts`, `server/test/library/status.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 4, 5, 6.
- Produces (`purchases.ts`):
  ```ts
  export interface PurchaseInput { titleId: number; format: Format; coverage?: Coverage; episodeIds?: number[]; store?: string; pricePaidMinor?: number; purchasedAt?: string; notes?: string; offerId?: number }
  export function createPurchase(db: Db, input: PurchaseInput): number
  export function bulkMarkOwned(db: Db, input: { titleIds: number[]; format: Format; store?: string }): number[]
  export function extendSeason(db: Db, input: { titleId: number; season: number }): number | null
  export function deletePurchase(db: Db, id: number): void
  ```
  - `createPurchase` resolves `coverage` (or uses explicit `episodeIds`) against the title's non-removed episodes and inserts `purchase_episodes`. For a movie it inserts no episode rows.
  - `createPurchase` on a series with neither `coverage` nor `episodeIds` throws `Error('series purchase needs coverage or episodeIds')`.
  - `bulkMarkOwned` gives a series `complete_series` coverage.
  - `extendSeason` finds the most recent purchase with episodes in that season. It then creates a new purchase with the same format and store, a null price, and the season's countable episodes that aren't owned. If there's nothing to add, it returns null.
- Produces (`library/status.ts`):
  ```ts
  export type TitleListItem = { id: number; kind: 'movie'|'series'; title: string; year: number | null; removedFromArr: boolean; profileId: number } & TitleStatus
  export interface TitleQueryParams { kind?: 'movie'|'series'; state?: TitleState; search?: string; sort?: 'title'|'cost'|'progress'; dir?: 'asc'|'desc' }
  export function getTitleStatus(db: Db, titleId: number, now: Date): TitleStatus
  export function listTitles(db: Db, q: TitleQueryParams, now: Date): TitleListItem[]
  export interface LibrarySummary { titleCount: number; atTargetCount: number; percentLegit: number; costToGoMinor: number; titlesWithoutPrice: number; spentMinor: number; currency: string }
  export function getSummary(db: Db, now: Date): LibrarySummary
  ```
  - The profile is the title's `profileId`, or the default profile if null.
  - `mode`, `includeSpecials` and `filters` come from `getSettings`.
  - Removed episodes are excluded.
  - `listTitles` excludes `removedFromArr` titles unless they have purchases.
  - With `sort: 'cost'`, titles whose cost is null go last.
  - `percentLegit` = `atTargetCount / titleCount * 100`, rounded to 1 decimal (0 when no titles).
  - `costToGoMinor` sums the non-null costs.
  - `spentMinor` sums `pricePaidMinor` of purchases whose `currency` is the active currency or null.
  - `currency` is the active market currency (`getSettings(db).market.currency`). `createPurchase` defaults `currency` to it when a price is given.

- [ ] **Step 1: Write failing tests** (seed with `syncConnector` from Task 6 plus direct offer inserts):
  - `createPurchase by seasons`: S1 coverage marks only the S1 episodes.
  - `bulkMarkOwned marks whole series`.
  - `extendSeason covers gained episodes`: buy S1 on bluray, then re-sync with an added S1E3 → `getTitleStatus` has `partialSeasons` `[1]`. After `extendSeason`, the S1E3 purchase has format `bluray` and the season is no longer partial.
  - `summary counts titles without price`: one movie with an offer at 1000 and one without → `costToGoMinor` 1000, `titlesWithoutPrice` 1.
  - `spentMinor sums prices paid`.
  - `listTitles sort cost puts null last`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: purchases, bulk marking, season extend, status and summary`.

---

### Task 8: Price source framework, refresh, iTunes source

**Files:**
- Create: `server/src/sources/types.ts`, `registry.ts`, `http.ts`, `titleMatch.ts`, `refresh.ts`, `itunes.ts`
- Test: `server/test/sources/titleMatch.test.ts`, `refresh.test.ts`, `itunes.test.ts`; fixtures `server/test/fixtures/itunes/{movie-dune.json,tv-breaking-bad.json}`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export interface TitleQuery { titleId: number; kind: 'movie'|'series'; title: string; year: number | null; tmdbId: number | null; tvdbId: number | null; imdbId: string | null; market: Market }
  export interface OfferInput { store: string; listingTitle: string; format: Format; condition: Condition | null; priceMinor: number; currency: string; url: string; coverage: Coverage | null; confidence: Confidence }
  export interface PriceSource { test(): Promise<void>; search(q: TitleQuery): Promise<OfferInput[]> }
  export interface ConfigField { key: string; label: string; secret?: boolean; required?: boolean }
  export interface PriceSourceDefinition { type: string; label: string; kinds: ('physical'|'digital')[]; supportedCountries: string[] | 'any'; configFields: ConfigField[]; create(config: Record<string, string>, http: HttpFetch): PriceSource }
  ```
- `registry.ts`: `sourceDefinitions`, `getSourceDefinition(type)` (same error pattern as connectors). Later tasks append to `sourceDefinitions`.
- `http.ts`: `throttledFetch(inner: HttpFetch, minIntervalMs: number): HttpFetch` serialises calls per host with a minimum gap. Refresh uses 1000 ms per source.
- `titleMatch.ts`:
  - `normalizeTitle(s: string): string` lowercases, replaces `&` with `and`, strips punctuation, collapses whitespace and drops a leading `the `.
  - `matchConfidence(q: {title: string; year: number | null}, c: {title: string; year: number | null}): Confidence | null`
    - `null` when the normalized titles differ.
    - `high` when they are equal and the years are within ±1, or either year is null.
    - otherwise `low`.
- `refresh.ts`:
  ```ts
  export interface SourceRunResult { priceSourceId: number; ok: boolean; count: number; error?: string }
  export async function refreshTitlePrices(db: Db, titleId: number, http: HttpFetch, now: Date): Promise<SourceRunResult[]>
  export async function refreshStalePrices(db: Db, http: HttpFetch, now: Date): Promise<number>
  ```
  - The `TitleQuery.market` comes from `getSettings(db).market`. Sources whose `supportedCountries` excludes `market.country` are skipped and reported as `{ ok: false, error: 'not available in <country>' }` with no DB changes. Offers are stored with their `currency` and `country = market.country`.
  - For each enabled source, `search` runs inside a try block.
  - **On success:** in one transaction, delete that source's offers for the title and insert the new ones. If a new offer has the same `url` as an old offer with `userConfirmed=1`, it keeps the old `coverage` and `userConfirmed`. Then set `lastSuccessAt` and clear `lastError`.
  - **On failure:** leave the old offers and set `lastError`/`lastErrorAt`.
  - Set `titles.pricesFetchedAt = now` afterwards.
  - `refreshStalePrices` refreshes up to `priceRefreshBatch` non-removed titles with `pricesFetchedAt` null or older than `priceStaleDays`, oldest first. It returns the count.
- **iTunes** (`type: 'itunes'`, label `Apple TV (iTunes)`, kinds `['digital']`, `supportedCountries: 'any'`, no config):
  - **Movies:** `GET https://itunes.apple.com/search?term=<title>&media=movie&entity=movie&country=<market.country lowercased>&limit=25`.
  - Use the response's `currency` field for the offer `currency`.
    - Map `trackName`, the year from `releaseDate`, and `trackViewUrl`.
    - `trackHdPrice` → `digital_hd` and `trackPrice` → `digital_sd`. Skip missing or non-positive prices.
    - Coverage is `movie`.
  - **Series:** `media=tvShow&entity=tvSeason`.
    - Match on `artistName` (year null).
    - Parse the season from `collectionName` with `/Season (\d+)/`.
    - `collectionHdPrice` / `collectionPrice` give the prices, and `collectionViewUrl` the URL.
    - Coverage is `seasons: [n]`.
  - Drop results whose `matchConfidence` is null. Store is `Apple TV`. `test()` searches the term `"test"` and resolves on HTTP 200.

- [ ] **Step 1: Capture fixtures.** Fetch the two iTunes URLs (Dune; Breaking Bad) once and save the responses. These are the only live calls in this task.
- [ ] **Step 2: Write failing tests:**
  - `titleMatch`: `"The Lord of the Rings: The Return of the King"` matches `"Lord of the Rings - The Return of the King"` as high; `remake with different year is low confidence` (Dune 2021 vs 1984 → `low`); a different title → `null`.
  - `itunes`: the Dune 2021 query yields high-confidence `digital_hd` offers with `priceMinor` as integers. Breaking Bad yields `seasons: [1]`…`[5]` offers.
  - `refresh`:
    - `failing source keeps its old offers and others still refresh`: two sources registered as fake definitions, one throwing → the failing source's old offers remain, its `lastError` is set, and the other source's offers are replaced.
    - `confirmed coverage survives refresh` (same url).
    - `refreshStalePrices picks oldest first and respects batch`.
    - `skips sources that do not support the market`: a fake source with `supportedCountries: ['GB']` and the market set to US → not called, result `ok: false`, old offers untouched.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: price source framework, refresh with health, iTunes source`.

---

### Task 9: Listing parser + eBay source

**Files:**
- Create: `server/src/sources/listingParser.ts`, `server/src/sources/ebay.ts`; register in `registry.ts`
- Test: `server/test/sources/listingParser.test.ts`, `server/test/sources/ebay.test.ts`; fixtures `server/test/fixtures/ebay/{token.json,search-office.json,search-dune.json}`

**Interfaces:**
- Produces:
  ```ts
  export interface ParsedListing { format: PhysicalFormat; coverage: Coverage | null; confidence: Confidence }
  export function parseListing(text: string, q: { kind: 'movie'|'series'; title: string; year: number | null }): ParsedListing | null
  ```
  - All keyword regexes live in one exported `LISTING_KEYWORDS` object keyed by language (`en` only for v1). `parseListing` takes an optional `language = 'en'` parameter, so another language is just a new entry.
  - **Drop the listing (return null)** when the text matches `/poster|case only|no disc|digital code only|cover art only|empty case/i`, or when it has no format.
  - **Format.**
    - `/\b4k\b|uhd/i` → `uhd_bluray`.
    - Otherwise `/blu-?ray|\bbd\b/i` → `bluray`. Blu-ray + DVD combos count as `bluray`.
    - Otherwise `/dvd/i` → `dvd`.
  - **Title check.** The normalized listing must contain the normalized query title, or the result is null.
  - **Movie.** Coverage is `movie`. Confidence is `low` if the text contains `/season|series/i`, or if it contains a 4-digit year (1900–2099) that differs from `q.year` by more than 1. Otherwise it is `high`.
  - **Series coverage.**
    - `/complete (series|collection)/i` → `complete_series`.
    - `/seasons?\s+(\d+)\s*(?:-|–|to|thru|through)\s*(\d+)/i` → a season range.
    - `/seasons?\s+((?:\d+\s*(?:,|&|and)\s*)+\d+)/i` → a season list.
    - `/season\s+(\d+)/i` → a single season.
    - Otherwise `null` with `low` confidence.
    - Confidence is `high` when coverage is non-null and the text has no `/episode|ep\.?\s*\d|lot of|disc \d+ only/i`. Otherwise it is `low`.
- **eBay** (`type: 'ebay'`, label `eBay`, kinds `['physical']`, config `clientId`, `clientSecret`, both secret and required):
  - **Markets:** `EBAY_MARKETPLACES: Record<string, string> = { US: 'EBAY_US', GB: 'EBAY_GB', CA: 'EBAY_CA', AU: 'EBAY_AU', DE: 'EBAY_DE' }`. `supportedCountries` = its keys. The domain is `api.ebay.com` for all of these. Category 617 is the US "DVDs & Blu-ray Discs" category; keep category ids in a per-marketplace map too (only US is verified for v1; other entries reuse 617 with a `// TODO verify` comment).
  - **Token:** `POST https://api.ebay.com/identity/v1/oauth2/token` with Basic `clientId:clientSecret` and body `grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope`. Cache the token until `expires_in - 60` s.
  - **Search:** `GET https://api.ebay.com/buy/browse/v1/item_summary/search?q=<title>&category_ids=617&filter=buyingOptions:{FIXED_PRICE},deliveryCountry:<market.country>&limit=50` with header `X-EBAY-C-MARKETPLACE-ID: <EBAY_MARKETPLACES[country]>`.
  - The offer `currency` comes from `price.currency`.
  - **Mapping:**
    - `priceMinor` = `round((price.value + first shippingOptions.shippingCost.value or 0) * 100)`. Shipping is included; that's the builder's call.
    - `condition`: `'new'` if the `condition` starts with `New`, else `'used'`.
    - `url` from `itemWebUrl`, `listingTitle` from `title`. Store is `eBay`.
  - `test()` obtains a token.

- [ ] **Step 1: Write failing tests** for `parseListing`:
  - `"The Office: The Complete Series (DVD, 2013, 38-Disc Set)"` → `dvd` / `complete_series` / `high`.
  - `"The Office Seasons 1-3 Blu-ray"` → seasons `[1,2,3]`.
  - `"The Office Season 1 & 2 DVD"` → `[1,2]`.
  - `"Dune 4K UHD Blu-ray 2021"` (q.year 2021) → `uhd_bluray` / `high`.
  - `listing with wrong year is low confidence`: `"Dune DVD 1984"` with q.year 2021 → `low`.
  - `"Dune poster 24x36"` → `null`.
  - `"The Office DVD lot of 5"` → `low`.

  For eBay: the token is requested once across two searches; the price includes shipping (`12.99 + 3.50` → `1649`); the marketplace header is `EBAY_US` for the US market and `EBAY_GB` when the query's market is GB.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Create the fixtures by hand following eBay's Browse API `item_summary/search` response shape. No live key is needed.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: listing parser and eBay Browse source`.

---

### Task 10: JustWatch source

**Files:**
- Create: `server/src/sources/justwatch.ts`; register in `registry.ts`
- Test: `server/test/sources/justwatch.test.ts`; fixtures `server/test/fixtures/justwatch/{search-dune.json,search-breaking-bad.json}`

**Interfaces:**
- **Source:** `type: 'justwatch'`, label `JustWatch`, kinds `['digital']`, `supportedCountries: 'any'`, no config. It POSTs GraphQL to `https://apis.justwatch.com/graphql` with `country` and `language` taken from `TitleQuery.market` (passed as GraphQL variables, not inlined). The offer `currency` comes from the offer's `currency` field.
- **Query shape** (verify against justwatch.com network traffic at implementation time; the API is unofficial):
  - `popularTitles(country: $country, first: 5, filter: { searchQuery })`
  - Each node returns:
    - `objectType`, plus `content { title originalReleaseYear externalIds { imdbId tmdbId } }`.
    - `offers(country: $country, platform: WEB, filter: { monetizationTypes: [BUY] }) { presentationType retailPriceValue package { clearName } standardWebURL }`.
    - For shows, also `seasons { content { seasonNumber } offers(...same...) }`.
- **Matching:**
  - Pick the node whose `externalIds.tmdbId` equals `q.tmdbId`, or whose `imdbId` equals `q.imdbId`; that gives `high` confidence.
  - Otherwise use `matchConfidence` on title and year.
  - `objectType` must be `MOVIE` for movies and `SHOW` for series.
- **Mapping:**
  - `presentationType` `SD` / `HD` / `_4K` → `digital_sd` / `digital_hd` / `digital_uhd`.
  - Store is `package.clearName` and the URL is `standardWebURL`.
  - Coverage is `movie`, or `seasons: [seasonNumber]` for a series.
  - Skip offers whose `retailPriceValue` is null.

- [ ] **Step 1: Capture fixtures** with one live query each for Dune (2021) and Breaking Bad. If the query shape differs from the one above, adapt to the live schema and note the differences in a comment at the top of `justwatch.ts`.
- [ ] **Step 2: Write failing tests:**
  - Dune with `tmdbId` 438631 → high-confidence offers across at least 2 stores, with integer minor units and `currency: 'USD'`.
  - The request body's variables carry the market's country and language.
  - Breaking Bad → season-coverage offers.
  - A non-200 response rejects with `'JustWatch returned HTTP <status>'`.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: JustWatch digital price source`.

---

### Task 11: HTTP API, auth, scheduler, entrypoint

**Files:**
- Create: `server/src/app.ts`, `server/src/auth.ts`, `server/src/config.ts`, `server/src/jobs/scheduler.ts`, `server/src/main.ts`, `server/src/api/{system,connectors,sources,profiles,settings,titles,purchases,offers}.ts`
- Test: `server/test/api/*.test.ts` (Fastify `inject`), `server/test/auth.test.ts`

**Interfaces:**
- `buildApp(deps: { db: Db; http: HttpFetch; now?: () => Date; webDist?: string }): FastifyInstance`
  - If `webDist` is set and exists, it serves the SPA via `@fastify/static` with an `index.html` fallback for non-`/api` routes.
- **Routes:** all under `/api/v1`. Bodies are validated with zod. Validation failure → 400 `{ error: string }`; unknown id → 404.

  | Method & path | Behavior |
  |---|---|
  | `GET /system/status` | `{ version, connectorCount, sourceCount }` |
  | `GET/POST /connectors`, `PUT/DELETE /connectors/:id`, `POST /connectors/:id/test` | `test` → `{ ok: boolean, error?: string }`. `apiKey` is masked as `"********"` in GET responses; a PUT carrying `"********"` keeps the existing key. |
  | `GET /connector-types` | `connectorDefinitions` metadata |
  | `POST /sync` | runs `syncAll`, returns its result |
  | `GET/POST /price-sources`, `PUT/DELETE /price-sources/:id`, `POST /price-sources/:id/test` | secret config fields are masked the same way |
  | `GET /price-source-types` | type, label, kinds, configFields |
  | `GET/POST /profiles`, `PUT/DELETE /profiles/:id` | `assertValidProfile` → 400. Deleting the default profile → 400. |
  | `GET/PUT /settings` | never returns `authPasswordHash`. A PUT with `authPassword` sets the hash. |
  | `GET /titles?kind&state&search&sort&dir` | `listTitles` |
  | `GET /titles/:id` | `{ title, episodes, purchases (with episodeIds), offers, status, profile }` |
  | `PUT /titles/:id/profile` | `{ profileId: number \| null }` |
  | `POST /titles/:id/refresh-prices` | `refreshTitlePrices` |
  | `POST /purchases` | `PurchaseInput` |
  | `POST /purchases/bulk` | `{ titleIds, format, store? }` |
  | `POST /titles/:id/extend-season` | `{ season }` |
  | `DELETE /purchases/:id` | |
  | `PATCH /offers/:id` | `{ coverage?: Coverage; userConfirmed?: boolean }` |
  | `GET /summary` | `getSummary` |
- **Auth** (`auth.ts`): `hashPassword(pw: string): string` (scrypt, `salt:hash` hex) and `verifyPassword(pw, stored): boolean`. Also a Fastify `onRequest` hook: when `authEnabled`, requests to `/api/*` and to UI routes need a matching `X-Api-Key` header or valid Basic credentials. Otherwise reply 401 with `WWW-Authenticate: Basic realm="Legitifiarr"`.
- **Scheduler:** `startScheduler(db: Db, http: HttpFetch): { stop(): void }`, using croner with `librarySyncCron` → `syncAll` and `priceRefreshCron` → `refreshStalePrices`. Catch errors and log them. Never let them throw.
- **Entrypoint:** `config.ts` reads `LEGITIFIARR_CONFIG_DIR` (default `./config`) and `PORT` (default `9393`). `main.ts` creates the config dir, `openDb(join(dir,'legitifiarr.db'))`, `buildApp`, listens on `0.0.0.0:PORT` and starts the scheduler. Use `webDist` = `../web/dist` relative to the compiled server.

- [ ] **Step 1: Write failing tests:**
  - `connectors: create, list masks apiKey, put with mask keeps key`.
  - `profiles: rejects profile with no target (400)`.
  - `titles: list and detail after sync` (seed via `syncConnector`).
  - `purchases: bulk then summary reflects atTargetCount`.
  - `offers: patch coverage and confirm`.
  - `auth: disabled allows; enabled rejects with 401 + WWW-Authenticate; accepts X-Api-Key; accepts Basic`.
  - `settings: never leaks authPasswordHash`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm -w server test`. Expected: all PASS. Then run `npm -w server run dev` and `curl localhost:9393/api/v1/system/status`; expect JSON.
- [ ] **Step 5: Commit** `feat: REST API, optional auth, scheduler, entrypoint`.

---

### Task 12: Web app shell, API client, settings pages

**Files:**
- Create: `web/package.json`, `web/vite.config.ts` (proxy `/api` → `http://localhost:9393`), `web/tsconfig.json` (path alias `@server/*`), `web/index.html`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/api/client.ts`, `web/src/lib/format.ts`, `web/src/pages/settings/{Connectors,PriceSources,Profiles,General}.tsx`
- Test: `web/src/lib/format.test.ts`

**Interfaces:**
- `api/client.ts` contains typed fetch helpers for every Task 11 route, e.g. `api.titles.list(q)` and `api.purchases.bulk(body)`. Types come via `import type` from `@server/...`. On non-2xx it throws `Error(body.error ?? statusText)`.
- `lib/format.ts`: `formatMoney(minor: number | null, currency: string, locale?: string): string`. It uses `Intl.NumberFormat(locale, { style: 'currency', currency })` and divides by `10 ** resolvedOptions().maximumFractionDigits`. Examples: `(1649, 'USD', 'en-US')` → `"$16.49"`, `(1649, 'JPY', 'en-US')` → `"¥1,649"`, `(null, 'USD')` → `"No price"`. and `formatLabel(f: Format): string` (`uhd_bluray` → `"4K UHD"`, `bluray` → `"Blu-ray"`, `dvd` → `"DVD"`, `digital_sd` → `"Digital SD"`, `digital_hd` → `"Digital HD"`, `digital_uhd` → `"Digital 4K"`).
- **Layout:** Mantine `AppShell` with a sidebar like the *arrs. Links: Dashboard `/`, Movies `/movies`, Series `/series`, and Settings (`/settings/connectors`, `/settings/sources`, `/settings/profiles`, `/settings/general`).
- **Settings pages:**
  - **Connectors:** add or edit (type, name, URL, API key), a Test button with the result, and a "Sync now" button. Shows `lastSyncAt`/`lastError`.
  - **Price sources:** add from types, config fields rendered from `configFields`, an enable toggle, a Test button, and health (`lastSuccessAt`, `lastError` in red).
  - **Profiles:** name plus two selects, physical and digital (each allows "Not wanted"), and a default marker.
  - **General:**
    - market: country, currency and language. The settings form takes ISO codes, and the currency defaults from the country via a small map with US→USD, GB→GBP, CA→CAD, AU→AUD, DE→EUR. Changing the market hides price sources that don't support it.
    - display mode (Simple / Format-aware), include specials;
    - default offer filters (formats, sources, new/used);
    - auth enable with username/password, and the API key (shown with a copy button);
    - schedules.

- [ ] **Step 1: Scaffold Vite React TS.** Install `react react-dom react-router-dom @mantine/core @mantine/hooks @tanstack/react-query` and dev deps `vitest`. Write the failing tests for `formatMoney`/`formatLabel` with the values above.
- [ ] **Step 2: Run** `npm -w web test`. Expected: FAIL.
- [ ] **Step 3: Implement** the format helpers, client, shell and settings pages.
- [ ] **Step 4: Run** `npm -w web test` (PASS) and `npm -w web run build` (no type errors).
- [ ] **Step 5: Commit** `feat: web shell, API client, settings pages`.

---

### Task 13: Library, title detail, dashboard

**Files:**
- Create: `web/src/lib/offers.ts`, `web/src/pages/{Dashboard,Library,TitleDetail}.tsx`
- Test: `web/src/lib/offers.test.ts`

**Interfaces:**
- `lib/offers.ts`: `filterAndSortOffers(offers: OfferRow[], f: { formats: Format[]; conditions: Condition[]; sourceTypes: string[]; showLowConfidence: boolean }): OfferRow[]`. An empty filter array allows all. Low-confidence unconfirmed offers are hidden unless `showLowConfidence`. Sort by `priceMinor` ascending. `OfferRow` is the offer type from the title detail response.
- **Library** (`/movies`, `/series`, a single component with a `kind` prop):
  - Table columns: title, year, state badge, progress (`doneCount/totalCount` for series), cost to go (`formatMoney`).
  - Search, a state filter, and sorting by title/cost/progress.
  - The state badge follows the display mode. Simple shows "Owned"/"Not owned"/"Partial". Format shows the owned formats plus an "Upgrade" badge for `below_target`.
  - Row checkboxes and a **Mark owned…** action (choose a format) call `purchases.bulk`.
  - Removed-from-arr titles show a muted "removed" tag.
- **Title detail** (`/title/:id`):
  - **Header:** state, profile selector, "Refresh prices".
  - **Cheapest path card:** the suggested offers and total. "No price available" when null.
  - **Offers table:** filter chips (format, new/used, source), "show unsure matches", price-sorted, with a link out. Each row has a **Bought** button that opens a modal prefilled with format, price, store and coverage, then posts `/purchases` with `offerId`. Low-confidence rows have an **Edit coverage** control (complete series / seasons multi-select / episode) that PATCHes the offer with `userConfirmed: true`.
  - **Series:** a season accordion showing per-episode owned format. A **Mark season owned** action. An **Extend** button on each season in `partialSeasons`.
  - **Purchases list** with delete.
  - **Manual "Add ownership"** for things bought elsewhere.
- All money uses `formatMoney(value, currency)`. The currency comes from the response (`summary.currency`, or the offer's/purchase's `currency`), or from `settings.market.currency` for list cost columns.
- **Dashboard** (`/`): stat cards for % legit, titles at target / total, cost to go legit, titles without price, and spent so far (from `/summary`). Below that, a "Cheapest wins" list: the top 10 titles by lowest non-null cost, from `titles.list({ sort: 'cost', dir: 'asc' })`.

- [ ] **Step 1: Write failing tests:**
  - `filterAndSortOffers` sorts ascending.
  - It hides a low-confidence unconfirmed offer unless the flag is set.
  - It shows a confirmed low-confidence offer.
  - It filters by condition.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `offers.ts` and the pages.
- [ ] **Step 4: Run** `npm -w web test` (PASS) and `npm -w web run build`. Then start both servers (`npm -w server run dev`, `npm -w web run dev`). Seed via the API with a fake connector pointed at the Sonarr/Radarr fixtures, or real instances if available. Click through: bulk mark, title detail, mark bought, dashboard totals change.
- [ ] **Step 5: Commit** `feat: library, title detail and dashboard pages`.

---

### Task 14: Docker image + README

**Files:**
- Create: `Dockerfile`, `.dockerignore`, `README.md`; root `package.json` script `build: npm -w web run build && npm -w server run build`

**Interfaces:**
- **Dockerfile.**
  - Multi-stage on `node:22-slim`. The build stage runs `npm ci` and `npm run build`. The runtime stage copies `server/dist`, `server/drizzle`, `server/package.json`, `web/dist` and the production `node_modules` (`npm ci --omit=dev -w server`).
  - Env `LEGITIFIARR_CONFIG_DIR=/config`, `PORT=9393`. `VOLUME /config`, `EXPOSE 9393`. CMD `node server/dist/main.js`.
  - The `webDist` path in `main.ts` must resolve to `/app/web/dist` in the image.
- **README:**
  - what it does;
  - `docker run -p 9393:9393 -v ./config:/config legitifiarr`;
  - how to add Sonarr/Radarr;
  - how to get a free eBay developer key (client ID/secret);
  - a note that JustWatch uses an unofficial API and may break.

- [ ] **Step 1: Write** the Dockerfile and README.
- [ ] **Step 2: Verify:** `docker build -t legitifiarr .`, then `docker run --rm -p 9393:9393 -v "$PWD/config-test:/config" legitifiarr`. `curl localhost:9393/api/v1/system/status` should return JSON, `curl localhost:9393/` should return HTML, and `config-test/legitifiarr.db` should exist. If Docker isn't available, report that and verify `npm run build && node server/dist/main.js` instead.
- [ ] **Step 3: Commit** `chore: docker image and README`.

---

### Task 15 (spike, optional for v1): Scraped retail source

The spec calls for one scraped physical retailer, but it isn't a hard requirement.

- [ ] **Step 1: Probe.** With plain `fetch` and a normal desktop User-Agent, check whether Blu-ray.com search/price pages (e.g. `https://www.blu-ray.com/search/?quicksearch=1&quicksearch_country=US&quicksearch_keyword=dune&section=bluraymovies`) return parseable HTML with prices and no JS challenge. Read the site's robots.txt and respect it. If Blu-ray.com is blocked, try one alternative US disc retailer in the same way.
- [ ] **Step 2: Decide.**
  - If a source is viable, implement `server/src/sources/<name>.ts` with cheerio and `parseListing` for format/coverage. Save a fixture, write tests in the Task 9 style (one high-confidence movie offer, one season offer), register it with an explicit `supportedCountries` (e.g. `['US']`), and commit `feat: <name> scraped price source`.
  - If none is viable, write `docs/notes/scraped-source-spike.md` saying what was tried and why it failed, and commit `docs: scraped source spike findings`. v1 then ships with eBay as the only physical source, as the spec allows.
