import type { HttpFetch } from '../connectors/types.js';
import { parseSeasonList } from './seasonText.js';
import { matchConfidence } from './titleMatch.js';
import type { OfferInput, PriceSource, PriceSourceDefinition, TitleQuery } from './types.js';

const STORE = 'Apple TV';
const SEARCH_URL = 'https://itunes.apple.com/search';

interface ItunesResult {
  currency?: string;
  releaseDate?: string;
  trackName?: string;
  trackViewUrl?: string;
  trackPrice?: number;
  trackHdPrice?: number;
  artistName?: string;
  collectionName?: string;
  collectionViewUrl?: string;
  collectionPrice?: number;
  collectionHdPrice?: number;
}

function toMinor(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;
}

async function query(http: HttpFetch, params: Record<string, string>): Promise<ItunesResult[]> {
  const res = await http(`${SEARCH_URL}?${new URLSearchParams(params).toString()}`);
  if (!res.ok) throw new Error(`iTunes returned HTTP ${res.status}`);
  const body = (await res.json()) as { results?: ItunesResult[] };
  return body.results ?? [];
}

function create(_config: Record<string, string>, http: HttpFetch): PriceSource {
  return {
    async test() {
      await query(http, { term: 'test', media: 'movie', limit: '1' });
    },
    async search(q: TitleQuery): Promise<OfferInput[]> {
      const country = q.market.country.toLowerCase();
      const out: OfferInput[] = [];
      const push = (
        r: ItunesResult, listingTitle: string, url: string | undefined,
        sd: unknown, hd: unknown, coverage: OfferInput['coverage'], confidence: OfferInput['confidence'],
      ) => {
        if (!url) return;
        for (const [format, price] of [['digital_hd', hd], ['digital_sd', sd]] as const) {
          const priceMinor = toMinor(price);
          if (priceMinor === null) continue;
          out.push({
            store: STORE, listingTitle, format, condition: null, priceMinor,
            currency: r.currency ?? q.market.currency, url, coverage, confidence,
          });
        }
      };

      if (q.kind === 'movie') {
        const results = await query(http, {
          term: q.title, media: 'movie', entity: 'movie', country, limit: '25',
        });
        for (const r of results) {
          if (!r.trackName) continue;
          const year = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) || null : null;
          const confidence = matchConfidence(q, { title: r.trackName, year });
          if (!confidence) continue;
          push(r, r.trackName, r.trackViewUrl, r.trackPrice, r.trackHdPrice, { kind: 'movie' }, confidence);
        }
      } else {
        const results = await query(http, {
          term: q.title, media: 'tvShow', entity: 'tvSeason', country, limit: '25',
        });
        for (const r of results) {
          if (!r.artistName || !r.collectionName) continue;
          const confidence = matchConfidence(q, { title: r.artistName, year: null });
          if (!confidence) continue;
          const seasons = parseSeasonList(r.collectionName);
          if (!seasons) continue;
          push(
            r, r.collectionName, r.collectionViewUrl, r.collectionPrice, r.collectionHdPrice,
            { kind: 'seasons', seasons }, confidence,
          );
        }
      }
      return out;
    },
  };
}

export const itunesSource: PriceSourceDefinition = {
  type: 'itunes',
  label: 'Apple TV (iTunes)',
  kinds: ['digital'],
  supportedCountries: 'any',
  configFields: [],
  // Apple's movie search returns nothing purchasable for US titles today (0 offers over a real
  // 943-movie library), so only TV seasons are queried. The movie mapping is kept and tested:
  // add 'movie' back if that changes.
  titleKinds: ['series'],
  // The Search API allows roughly 20 calls a minute per client and answers 403 beyond that.
  minIntervalMs: 3500,
  create,
};
