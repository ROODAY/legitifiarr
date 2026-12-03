const LIST = /\bseasons?\s+(\d+(?:\s*(?:,|&|and|-|–|—|to|thru|through)\s*\d+)*)/i;
const TOKEN = /(\d+)|(-|–|—|\bto\b|\bthru\b|\bthrough\b)/gi;

/** Parses "Season 5", "Seasons 1 & 2", "Seasons 1-3" etc. into sorted unique season numbers, or null. */
export function parseSeasonList(text: string): number[] | null {
  const m = LIST.exec(text);
  if (!m) return null;
  const seasons = new Set<number>();
  let prev: number | null = null;
  let range = false;
  for (const t of m[1]!.matchAll(TOKEN)) {
    if (t[1] !== undefined) {
      const n = Number(t[1]);
      if (range && prev !== null && n >= prev && n - prev <= 100) {
        for (let i = prev; i <= n; i++) seasons.add(i);
      } else {
        seasons.add(n);
      }
      prev = n;
      range = false;
    } else {
      range = true;
    }
  }
  return [...seasons].sort((a, b) => a - b);
}
