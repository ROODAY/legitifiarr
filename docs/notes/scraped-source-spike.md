# Scraped retail source spike (Task 15)

Date: 2026-12-03. Outcome: **no viable scraped source for v1.** eBay stays the only
physical-media price source, which the spec allows.

Method: about 8 polite plain-HTTP GETs in total, desktop Chrome User-Agent, robots.txt
read first. No challenge or bot protection was bypassed or attempted.

## Blu-ray.com (not viable: robots.txt forbids search)

- `GET /robots.txt` returned 200. For `User-agent: *` it contains:
  `Disallow: /search/`, `Disallow: /movies/search.php`, `Disallow: /news/search.php`,
  `Disallow: /cgi-bin/`, `Disallow: /link/`, plus several `/community/*` pages.
  Only a few named bots (AmazonAdBot, Mediapartners-Google) are allowed everywhere;
  bingbot, msnbot, Applebot and Yandex get `Crawl-delay: 10`.
- The search URL in the brief (`/search/?quicksearch=1&...`) is therefore disallowed, and
  so is the older `/movies/search.php`. I did not request either.
- `GET /` returned 200, so the site is not blocking us, but with search off-limits there is
  no allowed way to map a TMDB title to a product page. Product pages (`/movies/...`) are
  not disallowed, but we would need to guess or crawl IDs, which is not a reasonable
  fetch-by-title strategy.

## Alternative 1: DeepDiscount (not viable: Cloudflare block)

- `GET /robots.txt` returned `403 Forbidden` (body "No response.") from Cloudflare
  (`Server: cloudflare`, `__cf_bm` cookie set). Even robots.txt is blocked for a plain
  client, so the site is not scrapable without a browser or bypass. Not attempted further.

## Alternative 2: Movies Unlimited (not viable: agent traffic gated, rate limited)

- Shopify storefront behind Cloudflare. `robots.txt` allows `/` for `*` (disallows
  cart/checkout/account, `/cart.js`, `/services`) and lists many AI crawlers as
  disallowed (ClaudeBot, anthropic-ai, GPTBot and others), with `Content-Signal:
  search=yes, ai-train=no, use=reference`.
- `/agents.md` says agent or server-to-server traffic must identify itself with Web Bot
  Auth (or use the UCP/MCP interface) and to back off on 429.
- `GET /search?q=dune+blu-ray&type=product` returned `429` with body `local_rate_limited`
  on the first request. `GET /collections/all` also returned 429. Retrying would not be
  polite, and implementing Web Bot Auth or UCP/MCP is outside this spike's scope (and not
  plain HTTP scraping).

## Conclusion and possible follow-ups

None of the three candidates can be fetched by title with plain HTTP while respecting
robots.txt and bot protection. Options for a later version:

- Use a retailer's official affiliate or product API, if one exists.
- Movies Unlimited via its UCP/MCP endpoint (`/api/ucp/mcp`) with proper agent identity.
- Revisit Blu-ray.com only with permission from the site owner.
