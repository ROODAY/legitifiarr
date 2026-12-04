import type { HttpFetch } from '../connectors/types.js';
import type { Market } from '../domain/market.js';
import type { Condition, Confidence, Coverage, Format } from '../domain/types.js';

export interface TitleQuery {
  titleId: number;
  kind: 'movie' | 'series';
  title: string;
  year: number | null;
  tmdbId: number | null;
  tvdbId: number | null;
  imdbId: string | null;
  market: Market;
  /**
   * Longer titles of the same kind in the library that start with this one ("Cars 2" for "Cars").
   * A listing naming one of them is about that title, not this one.
   */
  otherTitles?: string[];
}

export interface OfferInput {
  store: string;
  listingTitle: string;
  format: Format;
  condition: Condition | null;
  priceMinor: number;
  currency: string;
  url: string;
  coverage: Coverage | null;
  confidence: Confidence;
}

export interface PriceSource {
  test(): Promise<void>;
  search(q: TitleQuery): Promise<OfferInput[]>;
}

export interface ConfigField {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
}

export interface PriceSourceDefinition {
  type: string;
  label: string;
  kinds: ('physical' | 'digital')[];
  supportedCountries: string[] | 'any';
  configFields: ConfigField[];
  /** Title kinds worth querying; omitted means all. Refresh skips the source for other kinds. */
  titleKinds?: TitleQuery['kind'][];
  /** Minimum gap between this source's calls (per host). Defaults to 1000 ms. */
  minIntervalMs?: number;
  create(config: Record<string, string>, http: HttpFetch): PriceSource;
}
