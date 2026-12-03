# Legitifiarr — Design

Date: 2026-12-03
Status: Draft, awaiting approval

## Intent

A self-hosted, *arr-style web app that helps a Plex user make their library "legit": see which titles they legitimately own, find where to buy legit copies of the rest (physical media or digital licenses), see what it would cost, and work through it step by step.

It connects to the user's existing *arr apps (Sonarr, Radarr) to learn what's in the library, searches price sources for purchasable copies, and keeps its own database of ownership and progress.

## Goals

- Import the library from Sonarr (TV) and Radarr (movies); keep it synced.
- Extensible connectors: adding another *arr (e.g. Lidarr, Readarr) later should be a new connector module, not a rewrite.
- Modular **price sources**, like indexers in Sonarr/Radarr: each source is a plugin that can be enabled/configured independently.
- Search for legit copies, filterable by kind (DVD, Blu-ray, 4K UHD, digital) and sorted by price.
- Track ownership in the app's own DB, including format.
- Show cost to go legit: per title, per show, and library-wide totals.
- Support working through it incrementally (mark things bought as you go, see progress).

## Non-goals (v1)

- Actively supporting markets outside the US (only US is tested/verified in v1).
- Auto-buying anything, carts, or checkout.
- Price-drop alerts/notifications (nice later, not v1).
- Music/books (connector architecture should allow it later).
- Multi-user / auth beyond an optional single API key/basic auth like the *arrs.

## Anti-goals

- Must not depend on paid services costing more than cents per month. Free APIs preferred, scraping acceptable.
- Must not hammer stores: prices are cached and refreshed on a schedule, never fetched on every page view.
- Must not modify the user's Sonarr/Radarr (read-only use of their APIs).

## Constraints

- US market first, but **written to extend easily to other markets, stores and currencies** (user requirement). The market (country, currency, language) is a setting defaulting to US/USD/en. Price sources declare which countries they support and receive the market in each query. Money is stored as integer minor units with an ISO currency on every offer and purchase. Totals use only the active market's currency (no FX conversion in v1). The UI formats money via `Intl.NumberFormat`. Nothing outside the defaults and per-source lookup tables hard-codes US/USD.
- Runs as a single Docker container, like other *arrs. Config + SQLite DB in a mounted `/config` volume.
- Stack (agreed): TypeScript backend, React web UI, SQLite.

## Approaches considered

- **A. Single Node process (chosen).** One server hosts the API, serves the built React UI, and runs in-process background jobs (library sync, scheduled price refresh). Scraping uses plain HTTP + an HTML parser, no headless browser. Small image, simple ops, mirrors how the *arrs are built. Trade-off: JS-heavy sites can't be scraped until a browser-based source is added later.
- **B. Next.js full-stack.** Fast start, but awkward for long-running scheduled jobs, which are central here; would end up needing a separate worker.
- **C. API + separate scraper worker with headless browser.** Handles any site, but much heavier image, more moving parts, overkill when most sources are APIs.

User picked **A**.

## Decided design

### Data sources for the library

- **Radarr** connector: movies, with TMDB ID, IMDb ID, title, year.
- **Sonarr** connector: series with TVDB ID (and TMDB/IMDb where available), seasons, and episodes (season/episode numbers, titles, air dates). The app keeps the full episode list per show from Sonarr, including episodes not on disk.
- Connector interface is generic: a connector configured with URL + API key, can test connection, and returns normalized library items. Multiple instances of the same connector type are allowed (e.g. Radarr and Radarr-4K).
- Library sync runs on a schedule and on demand. Titles removed from the *arr are kept in the DB but flagged, so ownership history isn't lost.

### Price sources (modular)

Each price source is a plugin with: name, kind(s) it can return (physical / digital), config fields (e.g. API key), enable toggle, a "test" action, and a search function that takes a title (with external IDs) and returns normalized offers.

v1 sources (US):

1. **JustWatch** (unofficial GraphQL API used by its website): digital buy prices across Apple TV, Amazon, Fandango at Home (Vudu), Google, etc. Primary digital source.
2. **Apple iTunes Search API** (free, official): digital movie and TV season purchase prices. Fallback/cross-check for digital.
3. **eBay Browse API** (free developer key): physical media, new and used: DVD, Blu-ray, 4K UHD.
4. **One scraped retail source** for physical (e.g. Blu-ray.com price listings), plain HTTP + HTML parsing.

Explicitly excluded for now: Amazon PA-API (requires an affiliate account with sales), Keepa (~$20/mo), direct Amazon scraping (bot protection).

Scrapers and unofficial APIs will break sometimes; a failing source must surface its error in the UI (like *arr indexer health) and not break other sources.

### Offers

An **offer** is a normalized result: source, store/retailer, title, format (DVD / Blu-ray / 4K UHD / digital-SD / digital-HD / digital-4K, as available), condition (new/used, physical only), price (USD), URL, what it covers, and when it was fetched.

**Coverage**: what the offer includes. For movies: the movie. For TV: complete series, a single season, a range/set of seasons, or a single episode. Coverage resolves to a set of episodes.

Offers are cached in the DB. Prices refresh on a schedule, and the user can manually refresh one title. Old offers are replaced on refresh.

### Ownership

- Ownership is tracked at the most granular level: **per movie** and **per episode** for TV.
- An ownership record holds: format, store/source (for digital, e.g. "Apple"), optional price paid, optional date, and optional notes.
- When the user marks an offer (or a manual entry) as bought, every episode it covers becomes owned in that format.
- A title can have multiple ownership records (e.g. owns DVD and digital HD).

### Format targets (profiles)

- Like Radarr quality profiles: a **default profile** with per-title overrides. Multiple named profiles may exist.
- A profile has **separate physical and digital targets** (user decision), so users can prefer one, the other, or not care:
  - Physical target: minimum tier on DVD < Blu-ray < 4K UHD, or "not wanted".
  - Digital target: minimum tier on SD < HD < 4K, or "not wanted".
  - At least one must be set.
  - A title/episode is **at target if any enabled target is met**. Physical and digital are never compared against each other.
- Each title/episode is in one of three states: **Not owned**, **Owned below target** (owns something, but nothing that meets an enabled target: an upgrade candidate), **Owned at/above target**.
- In format-aware mode, an offer counts toward "cost to go legit" only if it would meet an enabled target. Example: with a profile of "physical: Blu-ray+, digital: not wanted", only Blu-ray/4K disc offers count.

### Display mode (user setting)

- **Simple**: owned yes/no. Cost totals = cost to own everything at least once.
- **Format-aware**: shows owned format per title plus an upgrade badge. Cost totals = cost to reach every title's target.

### Cheapest path for TV

For each show, the app computes the cheapest combination of currently cached offers that covers the episodes not yet owned (or not yet at target, in format-aware mode), e.g. comparing buying the missing seasons individually vs. a complete series box set. That cheapest combination is the show's "cost to go legit" and is shown as a suggested shopping list. Movies are the trivial case (cheapest qualifying offer).

Filters (format kinds, new/used, sources) apply to which offers are considered.

### UI (React SPA, *arr-style)

- **Library**: movies and series lists with owned state/progress (e.g. "142/180 episodes"), cost to go legit, filters and sort (including by price).
- **Title detail**: ownership records, target format, offers list filterable by kind and sorted by price, cheapest-path suggestion (TV), per-season/episode ownership view, "mark as bought" from an offer or manually.
- **Overview/dashboard**: library-wide totals: % legit, total cost to go legit, money spent so far.
- **Settings**: connectors, price sources (with health/test), profiles/default target, display mode, refresh schedules.

### Runtime

- Single Node process: HTTP API + static UI + in-process scheduler.
- SQLite file in `/config`. Schema migrations on startup.
- Docker image, one container, port configurable.

## Builder's calls (made during design review — user may override)

- **First run / bulk ownership:** newly synced titles start as **Not owned**. The UI must support bulk marking: a whole show, a season, or a multi-selection in the library list, in a chosen format. Entering ownership one by one is not acceptable for 1,000+ title libraries. No Plex connector in v1. Plex doesn't know what's legit, so it adds nothing beyond Sonarr/Radarr.
- **Low-confidence offers:** each offer carries a match/coverage confidence. Low-confidence offers (e.g. unparseable eBay listing text) are shown, flagged, and **excluded from cost totals and cheapest-path by default**. The user can confirm or correct an offer's coverage, which makes it count.
- **Scraped retail source:** not a hard v1 requirement. Spike it early. If nothing is reachable without a browser, v1 ships with eBay as the only physical source.
- **JustWatch fragility:** it's just one swappable source behind the plugin interface. If it breaks, iTunes remains as the digital source (with narrower store coverage), and its health shows as failing in Settings. Tests use recorded fixtures, never live APIs.
- **Duplicates across *arr instances:** titles are deduped by external ID (TMDB for movies, TVDB for series). One title in the app can be linked to several connector instances.
- **Specials and unaired episodes:** unaired episodes are never counted in totals or progress. Season 0 (specials) is excluded by default, with a setting to include it.
- **Shows that gain new episodes:** ownership is per episode, so newly synced episodes appear as Not owned even in a season previously marked bought. The UI should make "this season gained episodes" obvious so the user can extend ownership in one click.
- **Auth:** optional, like the *arrs. An API key for the API (sent as a header), plus optional basic/forms login for the UI. Off by default.

## Left to the builder

- Exact libraries (HTTP framework, ORM/query builder, scheduler, UI component library).
- DB schema details beyond the concepts above.
- Exact default refresh intervals and per-source rate limiting/backoff.
- Title matching strategy per source (prefer external IDs: TMDB/IMDb, then fall back to title + year), and how to resolve offer coverage from listing text (e.g. parsing "Season 1-3" or "Complete Series" from eBay titles). Low-confidence matches should be visible to the user rather than silently trusted.
- Cheapest-path algorithm (a set-cover; library sizes per show are small, so exact or greedy-with-check is fine).
- Which specific scraped retail source to use first, after checking what's reachable without a browser.
