import type { Confidence, Coverage, PhysicalFormat } from '../domain/types.js';
import { parseSeasonList } from './seasonText.js';
import { normalizeTitle } from './titleMatch.js';

export interface ParsedListing {
  format: PhysicalFormat;
  coverage: Coverage | null;
  confidence: Confidence;
}

export interface ListingKeywords {
  drop: RegExp;
  uhd: RegExp;
  bluray: RegExp;
  dvd: RegExp;
  completeSeries: RegExp;
  /** Words suggesting a movie listing is really about a series. */
  seriesWords: RegExp;
  /** Words that make a series/movie listing unreliable (partial, lots). */
  lowConfidence: RegExp;
}

export const LISTING_KEYWORDS: Record<string, ListingKeywords> = {
  en: {
    drop: /poster|case only|no disc|digital code only|cover art only|empty case/i,
    uhd: /\b4k\b|uhd/i,
    bluray: /blu-?ray|\bbd\b/i,
    dvd: /dvd/i,
    completeSeries: /complete (series|collection)/i,
    seriesWords: /season|series/i,
    lowConfidence: /episode|ep\.?\s*\d|lot of|disc \d+ only/i,
  },
};

function detectFormat(text: string, kw: ListingKeywords): PhysicalFormat | null {
  if (kw.uhd.test(text)) return 'uhd_bluray';
  if (kw.bluray.test(text)) return 'bluray';
  if (kw.dvd.test(text)) return 'dvd';
  return null;
}

export function parseListing(
  text: string,
  q: { kind: 'movie' | 'series'; title: string; year: number | null },
  language = 'en',
): ParsedListing | null {
  const kw = LISTING_KEYWORDS[language] ?? LISTING_KEYWORDS['en']!;
  if (kw.drop.test(text)) return null;
  const format = detectFormat(text, kw);
  if (!format) return null;
  if (!` ${normalizeTitle(text)} `.includes(` ${normalizeTitle(q.title)} `)) return null;

  if (q.kind === 'movie') {
    let confidence: Confidence = kw.seriesWords.test(text) || kw.lowConfidence.test(text) ? 'low' : 'high';
    if (q.year !== null) {
      for (const m of text.matchAll(/\b(19|20)\d{2}\b/g)) {
        if (Math.abs(Number(m[0]) - q.year) > 1) confidence = 'low';
      }
    }
    return { format, coverage: { kind: 'movie' }, confidence };
  }

  let coverage: Coverage | null = null;
  if (kw.completeSeries.test(text)) {
    coverage = { kind: 'complete_series' };
  } else {
    const seasons = parseSeasonList(text);
    if (seasons) coverage = { kind: 'seasons', seasons };
  }
  const confidence: Confidence = coverage !== null && !kw.lowConfidence.test(text) ? 'high' : 'low';
  return { format, coverage, confidence };
}
