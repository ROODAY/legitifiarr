export interface CoverOption { offerId: number; priceMinor: number; unitIds: number[] }
export interface CoverResult { offerIds: number[]; totalMinor: number }

interface Cand { offerId: number; price: number; covers: number[] }

/** True when `a` is a better (cheaper, then fewer offers, then lexicographically smaller ids) result than `b`. */
function better(a: CoverResult, b: CoverResult): boolean {
  if (a.totalMinor !== b.totalMinor) return a.totalMinor < b.totalMinor;
  if (a.offerIds.length !== b.offerIds.length) return a.offerIds.length < b.offerIds.length;
  for (let i = 0; i < a.offerIds.length; i++) {
    if (a.offerIds[i] !== b.offerIds[i]) return a.offerIds[i]! < b.offerIds[i]!;
  }
  return false;
}

/** Exact minimum-cost set cover of `needed` using `options`; null when some unit is uncoverable. */
export function cheapestCover(needed: number[], options: CoverOption[]): CoverResult | null {
  const units = [...new Set(needed)];
  if (units.length === 0) return { offerIds: [], totalMinor: 0 };
  const index = new Map(units.map((u, i) => [u, i]));

  // 1. Intersect with needed; drop options covering nothing.
  let cands: Cand[] = [];
  for (const o of options) {
    const covers = [...new Set(o.unitIds.map((u) => index.get(u)).filter((i): i is number => i !== undefined))].sort((a, b) => a - b);
    if (covers.length > 0) cands.push({ offerId: o.offerId, price: o.priceMinor, covers });
  }

  // 2. Identical covered set: keep cheapest (then lowest id).
  const bySet = new Map<string, Cand>();
  for (const c of cands) {
    const key = c.covers.join(',');
    const cur = bySet.get(key);
    if (!cur || c.price < cur.price || (c.price === cur.price && c.offerId < cur.offerId)) bySet.set(key, c);
  }
  cands = [...bySet.values()];

  // 3. Drop dominated options (superset cover at price <=). Identical sets already removed.
  const sets = cands.map((c) => new Set(c.covers));
  cands = cands.filter((c, i) =>
    !cands.some((d, j) => j !== i && d.price <= c.price && d.covers.length > c.covers.length && c.covers.every((u) => sets[j]!.has(u))),
  );

  const byUnit: Cand[][] = units.map(() => []);
  for (const c of cands) for (const u of c.covers) byUnit[u]!.push(c);
  if (byUnit.some((l) => l.length === 0)) return null;
  for (const l of byUnit) l.sort((a, b) => a.price - b.price || a.offerId - b.offerId);

  // 4. Branch and bound.
  const covered = new Array<number>(units.length).fill(0);
  const chosen: number[] = [];
  let remaining = units.length;
  let best: CoverResult | null = null;

  const search = (cost: number): void => {
    if (remaining === 0) {
      const r = { offerIds: [...chosen].sort((a, b) => a - b), totalMinor: cost };
      if (!best || better(r, best)) best = r;
      return;
    }
    // More offers are needed, so an equal-cost, no-fewer-offers branch can't win.
    if (best && (cost > best.totalMinor || (cost === best.totalMinor && chosen.length + 1 > best.offerIds.length))) return;
    let pick = -1;
    let pickCount = Infinity;
    for (let u = 0; u < units.length; u++) {
      if (covered[u]) continue;
      const n = byUnit[u]!.length;
      if (n < pickCount) { pick = u; pickCount = n; }
    }
    for (const c of byUnit[pick]!) {
      for (const u of c.covers) { if (covered[u]++ === 0) remaining--; }
      chosen.push(c.offerId);
      search(cost + c.price);
      chosen.pop();
      for (const u of c.covers) { if (--covered[u] === 0) remaining++; }
    }
  };
  search(0);
  return best;
}
