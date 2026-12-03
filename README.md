<p align="center"><img src="assets/logo/legitifiarr-256.png" alt="Legitifiarr logo" width="128" height="128"></p>

# Legitifiarr

A self-hosted, *arr-style app that tracks how much of your Plex library you legitimately own. It reads your Sonarr and Radarr libraries, looks up the cheapest legitimate way to buy each missing title (digital stores, physical editions via eBay, and so on), and shows you what it would cost to make your library "legit".

## Run with Docker

```sh
docker build -t legitifiarr .
docker run -p 9393:9393 -v ./config:/config legitifiarr
```

Open http://localhost:9393. All state (SQLite database `legitifiarr.db`) lives in `/config`, so mount it as a volume.

Environment variables: `LEGITIFIARR_CONFIG_DIR` (default `/config` in the image) and `PORT` (default `9393`).

## Setup

### Add Sonarr / Radarr

1. In Legitifiarr, go to Settings and add a Sonarr and/or Radarr instance.
2. Enter its base URL (for example `http://sonarr:8989`) and its API key (in Sonarr/Radarr: Settings -> General -> Security -> API Key).
3. Save and test the connection, then run a library sync.
4. JustWatch and Apple iTunes are switched on out of the box (no keys needed). Prices refresh in the background every hour; to price everything now, press **Refresh prices** on the Dashboard.

Movies and Series can be shown as a list or as a poster grid (toggle at the top right, remembered per page). Posters come from the artwork links Sonarr/Radarr provide, so your browser loads them from TMDB/TVDB.

### eBay developer key (free)

Physical-edition pricing uses the eBay Browse API.

1. Create a free account at https://developer.ebay.com.
2. In the developer portal, create an application keyset (Production).
3. Copy the **Client ID** (App ID) and **Client secret** (Cert ID) into Legitifiarr's eBay settings.

### Market settings

The market setting (country, currency, language) controls which storefronts are queried and which currency prices are shown in. Only the US market is verified for v1; other markets may work but are untested.

## Price sources and caveats

- **JustWatch** is the main digital source. It uses an unofficial API and may break without notice.
- **Apple iTunes Search API** returns no movie results today, so it is only queried for TV seasons, at most one call every 3.5 s (Apple allows about 20 a minute).
- **eBay** covers physical editions and needs the developer key above.

## Development

```sh
npm install
npm -w server run dev   # API server with watch mode
npm -w web run dev      # Vite dev server
npm test                # server and web tests
npm run build           # production build of web and server
```
