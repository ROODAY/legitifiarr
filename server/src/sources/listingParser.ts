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

/** Right after the title, these usually mean a sequel or a multi-film set ("Alien 3", "Creed II", "Part 2"). */
const SEQUEL_MARKER = /^(?:[2-9]|i{2,3}|iv|v|vi{1,3}|ix|x|part|chapter|vol|volume)$/;

export function parseListing(
  text: string,
  q: { kind: 'movie' | 'series'; title: string; year: number | null; otherTitles?: string[] },
  language = 'en',
): ParsedListing | null {
  const kw = LISTING_KEYWORDS[language] ?? LISTING_KEYWORDS['en']!;
  if (kw.drop.test(text)) return null;
  const format = detectFormat(text, kw);
  if (!format) return null;
  const paddedText = ` ${normalizeTitle(text)} `;
  const paddedTitle = ` ${normalizeTitle(q.title)} `;
  if (!paddedText.includes(paddedTitle)) return null;
  // Names a longer title from the library ("The Matrix Resurrections" when looking for "The Matrix").
  if (q.otherTitles?.some((t) => paddedText.includes(` ${normalizeTitle(t)} `))) return null;
  const nextWord = paddedText.slice(paddedText.indexOf(paddedTitle) + paddedTitle.length).split(' ')[0] ?? '';
  const sequelLike = SEQUEL_MARKER.test(nextWord);

  if (q.kind === 'movie') {
    let confidence: Confidence =
      sequelLike || kw.seriesWords.test(text) || kw.lowConfidence.test(text) ? 'low' : 'high';
    if (q.year !== null) {
      // Strip the title itself so years inside it ("Blade Runner 2049") are not mistaken for release years.
      const rest = paddedText.replace(paddedTitle, ' ');
      for (const m of rest.matchAll(/\b(19|20)\d{2}\b/g)) {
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
  const confidence: Confidence = coverage !== null && !sequelLike && !kw.lowConfidence.test(text) ? 'high' : 'low';
  return { format, coverage, confidence };
}
