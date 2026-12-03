import type { Confidence } from '../domain/types.js';

export function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the /, '');
}

type Titled = { title: string; year: number | null };

export function matchConfidence(q: Titled, c: Titled): Confidence | null {
  if (normalizeTitle(q.title) !== normalizeTitle(c.title)) return null;
  if (q.year === null || c.year === null || Math.abs(q.year - c.year) <= 1) return 'high';
  return 'low';
}
