/** ISO 3166-1 alpha-2 country, ISO 4217 currency, ISO 639-1 language. */
export interface Market {
  country: string;
  currency: string;
  language: string;
}

export const DEFAULT_MARKET: Market = { country: 'US', currency: 'USD', language: 'en' };
