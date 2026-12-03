// JustWatch unofficial GraphQL API (https://apis.justwatch.com/graphql). Verified live 2026-12-03.
//
// Final query (differences from the brief's approximate shape):
//   - `content(country, language)` takes both arguments; `externalIds.tmdbId` is a STRING.
//   - Offers carry `currency` and `monetizationType` next to `retailPriceValue`.
//   - `presentationType` also returns DVD / BLURAY / BLURAY_4K (physical retail); those are skipped.
//   - Show-level `offers` are the complete-series price; each season's `offers` are per-season prices.
//
//   query S($country: Country!, $language: Language!, $q: String!) {
//     popularTitles(country: $country, first: 5, filter: { searchQuery: $q }) {
//       edges { node {
//         objectType
//         content(country: $country, language: $language) { title originalReleaseYear externalIds { imdbId tmdbId } }
//         offers(country: $country, platform: WEB, filter: { monetizationTypes: [BUY] }) { ...O }
//         ... on Show { seasons { content(country: $country, language: $language) { seasonNumber }
//                                 offers(country: $country, platform: WEB, filter: { monetizationTypes: [BUY] }) { ...O } } }
//       } }
//     }
//   }
//   (fragment O is inlined: monetizationType presentationType retailPriceValue currency standardWebURL package { clearName })
import type { HttpFetch } from '../connectors/types.js';
import type { Coverage, Format } from '../domain/types.js';
import { matchConfidence } from './titleMatch.js';
import type { OfferInput, PriceSource, PriceSourceDefinition, TitleQuery } from './types.js';

const ENDPOINT = 'https://apis.justwatch.com/graphql';
const OFFER_FIELDS =
  'monetizationType presentationType retailPriceValue currency standardWebURL package { clearName }';
const OFFERS = `offers(country: $country, platform: WEB, filter: { monetizationTypes: [BUY] }) { ${OFFER_FIELDS} }`;
const QUERY = `query S($country: Country!, $language: Language!, $q: String!) {
  popularTitles(country: $country, first: 5, filter: { searchQuery: $q }) {
    edges { node {
      objectType
      content(country: $country, language: $language) { title originalReleaseYear externalIds { imdbId tmdbId } }
      ${OFFERS}
      ... on Show { seasons { content(country: $country, language: $language) { seasonNumber } ${OFFERS} } }
    } }
  }
}`;

const FORMATS: Record<string, Format> = { SD: 'digital_sd', HD: 'digital_hd', _4K: 'digital_uhd' };

interface JwOffer {
  presentationType?: string;
  retailPriceValue?: number | null;
  currency?: string;
  standardWebURL?: string;
  package?: { clearName?: string };
}
interface JwNode {
  objectType?: string;
  content?: {
    title?: string;
    originalReleaseYear?: number | null;
    externalIds?: { imdbId?: string | null; tmdbId?: string | null };
  };
  offers?: JwOffer[];
  seasons?: { content?: { seasonNumber?: number }; offers?: JwOffer[] }[];
}

async function run(http: HttpFetch, q: string, country: string, language: string): Promise<JwNode[]> {
  const res = await http(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { country, language, q } }),
  });
  if (!res.ok) throw new Error(`JustWatch returned HTTP ${res.status}`);
  const body = (await res.json()) as {
    data?: { popularTitles?: { edges?: { node: JwNode }[] } };
    errors?: { message?: string }[];
  };
  if (body.errors?.length) throw new Error(`JustWatch error: ${body.errors[0]?.message ?? 'unknown'}`);
  return (body.data?.popularTitles?.edges ?? []).map((e) => e.node);
}

function pickNode(nodes: JwNode[], q: TitleQuery): { node: JwNode; confidence: 'high' | 'low' } | null {
  const type = q.kind === 'movie' ? 'MOVIE' : 'SHOW';
  const typed = nodes.filter((n) => n.objectType === type && n.content?.title);
  const byId = typed.find((n) => {
    const ids = n.content?.externalIds;
    return (
      (q.tmdbId !== null && ids?.tmdbId === String(q.tmdbId)) ||
      (q.imdbId !== null && ids?.imdbId === q.imdbId)
    );
  });
  if (byId) return { node: byId, confidence: 'high' };
  let low: JwNode | null = null;
  for (const n of typed) {
    const c = matchConfidence(q, { title: n.content!.title!, year: n.content!.originalReleaseYear ?? null });
    if (c === 'high') return { node: n, confidence: 'high' };
    if (c === 'low' && !low) low = n;
  }
  return low ? { node: low, confidence: 'low' } : null;
}

function create(_config: Record<string, string>, http: HttpFetch): PriceSource {
  return {
    async test() {
      await run(http, 'test', 'US', 'en');
    },
    async search(q: TitleQuery): Promise<OfferInput[]> {
      const nodes = await run(http, q.title, q.market.country, q.market.language);
      const picked = pickNode(nodes, q);
      if (!picked) return [];
      const listingTitle = picked.node.content!.title!;
      const best = new Map<string, OfferInput>();
      const add = (offers: JwOffer[] | undefined, coverage: Coverage) => {
        for (const o of offers ?? []) {
          const format = FORMATS[o.presentationType ?? ''];
          const store = o.package?.clearName;
          if (!format || !store || !o.standardWebURL) continue;
          if (typeof o.retailPriceValue !== 'number' || !(o.retailPriceValue > 0)) continue;
          const priceMinor = Math.round(o.retailPriceValue * 100);
          const key = `${store}|${format}|${JSON.stringify(coverage)}`;
          const prev = best.get(key);
          if (prev && prev.priceMinor <= priceMinor) continue;
          best.set(key, {
            store, listingTitle, format, condition: null, priceMinor,
            currency: o.currency ?? q.market.currency, url: o.standardWebURL, coverage,
            confidence: picked.confidence,
          });
        }
      };
      if (q.kind === 'movie') {
        add(picked.node.offers, { kind: 'movie' });
      } else {
        add(picked.node.offers, { kind: 'complete_series' });
        for (const s of picked.node.seasons ?? []) {
          const n = s.content?.seasonNumber;
          if (typeof n === 'number') add(s.offers, { kind: 'seasons', seasons: [n] });
        }
      }
      return [...best.values()];
    },
  };
}

export const justwatchSource: PriceSourceDefinition = {
  type: 'justwatch',
  label: 'JustWatch',
  kinds: ['digital'],
  supportedCountries: 'any',
  configFields: [],
  create,
};
