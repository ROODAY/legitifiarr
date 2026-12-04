# <img width="24px" src="./assets/logo/legitifiarr-256.png" alt="Legitifiarr"></img> Legitifiarr

[![CI](https://github.com/ROODAY/legitifiarr/actions/workflows/ci.yml/badge.svg)](https://github.com/ROODAY/legitifiarr/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ROODAY/legitifiarr)](https://github.com/ROODAY/legitifiarr/releases/latest)

Legitifiarr tracks how much of your Plex library you legitimately own. It reads your library from Sonarr and Radarr, searches digital stores and eBay for the cheapest legitimate copy of each title, and shows what it would cost to make your whole library "legit". As you buy things, you mark them as owned and watch your progress go up. It never changes anything in Sonarr or Radarr; it only reads from them.

## Getting Started

- [Installation (Docker)](#docker)
- [First-time setup](#first-time-setup)
- [eBay developer key](#ebay-developer-key)
- [Securing Legitifiarr](#securing-legitifiarr)
- [Releases](https://github.com/ROODAY/legitifiarr/releases)

### Docker

Legitifiarr runs as a single container. Images for `linux/amd64` and `linux/arm64` are published to the GitHub Container Registry:

```sh
docker run -d \
  --name legitifiarr \
  -p 9393:9393 \
  -v /path/to/config:/config \
  --restart unless-stopped \
  ghcr.io/rooday/legitifiarr:latest
```

Or with Docker Compose:

```yaml
services:
  legitifiarr:
    image: ghcr.io/rooday/legitifiarr:latest
    container_name: legitifiarr
    ports:
      - 9393:9393
    volumes:
      - /path/to/config:/config
    restart: unless-stopped
```

Then open http://localhost:9393.

All state lives in a SQLite database (`legitifiarr.db`) in `/config`, so keep that volume between upgrades. Tags follow releases: `latest`, `0.1`, `0.1.5` and so on.

| Variable | Default | Description |
| --- | --- | --- |
| `LEGITIFIARR_CONFIG_DIR` | `/config` | Where the database is stored |
| `PORT` | `9393` | Port the web UI and API listen on |

`/ping` answers without authentication, for Docker health checks and uptime monitors. The image has a health check built in.

### First-time setup

1. **Connect Sonarr and Radarr.** Go to **Settings → Connectors** and add an instance. Enter its URL (for example `http://sonarr:8989`) and its API key, found in Sonarr/Radarr under **Settings → General → Security**. The URL must be reachable from inside the Legitifiarr container, so use the container name or the host's IP, not `localhost`. Save it, open it again and press **Test**, then press **Sync Library**. Sonarr and Radarr are also re-synced every 6 hours. You can add more than one instance of each (for example a separate Radarr for 4K).
2. **Check your price sources.** JustWatch and Apple iTunes are on out of the box and need no keys. eBay needs a free developer key; see [eBay developer key](#ebay-developer-key) below.
3. **Set your market.** In **Settings → General**, the country, currency and language decide which stores are searched and what currency prices are shown in. The default is US / USD / en.
4. **Pick a profile.** In **Settings → Profiles**, set the lowest physical format and the lowest digital quality that you count as legit. Titles you own below that are shown as needing an upgrade.
5. **Get prices.** Prices refresh in the background every hour, a batch of titles at a time. To price everything right away, press **Refresh Prices** on the Dashboard.

### eBay developer key

Physical editions (DVD, Blu-ray, 4K UHD) are priced through the eBay Browse API. A developer account is free.

1. Sign up at https://developer.ebay.com.
2. In the developer portal, create an application keyset for **Production**.
3. Copy the **Client ID** (App ID) and **Client Secret** (Cert ID) into **Settings → Price sources → eBay**. Save, then open it again and press **Test**.

### Securing Legitifiarr

Authentication is off by default, like a fresh *arr install. If Legitifiarr can be reached from outside your home network, turn on **Authentication** in **Settings → General** and set a username and password. Scripts and other tools can use the API key shown on the same page, sent as the `X-Api-Key` header.

## Support

Note: GitHub Issues are for Bugs and Feature Requests Only

- [GitHub - Bugs and Feature Requests Only](https://github.com/ROODAY/legitifiarr/issues)

## Features

### Current Features

- Imports movies from Radarr and series, seasons and episodes from Sonarr, and keeps them in sync on a schedule
- Works with more than one Sonarr or Radarr instance
- Price sources work like indexers: each one can be turned on, configured and tested on its own, and a broken source shows its error without stopping the others
- Digital prices from JustWatch (Apple TV, Amazon, Fandango at Home and others) and the Apple iTunes Search API
- Physical prices from eBay, new and used, for DVD, Blu-ray and 4K UHD
- Finds the cheapest mix of offers that covers a whole series: a complete-series box set, single seasons, or both
- Tracks what you own, in which format, what you paid and where
- Quality profiles that set the lowest format you count as legit, with upgrade status for anything below it
- Cost-to-go-legit totals per title, per series and for the whole library
- Library shown as a list or a poster grid, with light and dark themes
- Optional username/password and API key authentication
- Prices are cached and refreshed on a schedule, never fetched on every page view, so stores are not hammered
- And a UI that looks and works like the other *arrs

### Known Limitations

- Only the US market has been tested. Other countries and currencies are supported in settings but may give poor results.
- JustWatch is queried through the unofficial API its own website uses, and may break without notice.
- The Apple iTunes Search API no longer returns movies, so it is only used for TV seasons. Apple allows about 20 calls a minute, so Legitifiarr waits 3.5 seconds between calls.
- Prices are shown only in your market's currency; there is no currency conversion.

## Contributors & Developers

Legitifiarr is a TypeScript monorepo: a Fastify API with SQLite (Drizzle) in `server/`, and a React web UI built with Vite in `web/`. You need Node.js 22 or newer.

```sh
git clone https://github.com/ROODAY/legitifiarr.git
cd legitifiarr
npm install
npm -w server run dev   # API server with watch mode
npm -w web run dev      # Vite dev server for the UI
npm test                # server and web tests
npm run build           # production build of web and server
```

To build the Docker image yourself:

```sh
docker build -t legitifiarr .
```

Bug reports and pull requests are welcome. Please run `npm test` before opening a pull request.

### License

- [GNU GPL v3](http://www.gnu.org/licenses/gpl.html)
- Copyright 2026
