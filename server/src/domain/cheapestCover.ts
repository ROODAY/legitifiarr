/** rank: optional quality tie-break; among options covering the same units at the same price, higher wins. */
export interface CoverOption { offerId: number; priceMinor: number; unitIds: number[]; rank?: number }
export interface CoverResult { offerIds: number[]; totalMinor: number; exact: boolean }

interface Sol { offerIds: number[]; totalMinor: number }
interface Cand { offerId: number; price: number; rank: number; covers: number[] }

/** True when `a` is a better (cheaper, then fewer offers, then lexicographically smaller ids) result than `b`. */
function better(a: Sol, b: Sol): boolean {
  if (a.totalMinor !== b.totalMinor) return a.totalMinor < b.totalMinor;
  if (a.offerIds.length !== b.offerIds.length) return a.offerIds.length < b.offerIds.length;
  for (let i = 0; i < a.offerIds.length; i++) {
    if (a.offerIds[i] !== b.offerIds[i]) return a.offerIds[i]! < b.offerIds[i]!;
  }
  return false;
}

/** Exact minimum-cost set cover of `needed` using `options`; null when some unit is uncoverable. */
export function cheapestCover(needed: number[], options: CoverOption[]): CoverResult | null {
  const units = [...new Set(needed)].sort((a, b) => a - b);
  if (units.length === 0) return { offerIds: [], totalMinor: 0, exact: true };
  const index = new Map(units.map((u, i) => [u, i]));

  // 1. Intersect with needed; drop options covering nothing.
  let cands: Cand[] = [];
  for (const o of options) {
    const covers = [...new Set(o.unitIds.map((u) => index.get(u)).filter((i): i is number => i !== undefined))].sort((a, b) => a - b);
    if (covers.length > 0) cands.push({ offerId: o.offerId, price: o.priceMinor, rank: o.rank ?? 0, covers });
  }

  // 2. Identical covered set: keep cheapest (then highest rank, then lowest id).
  const bySet = new Map<string, Cand>();
  for (const c of cands) {
    const key = c.covers.join(',');
    const cur = bySet.get(key);
    if (
      !cur || c.price < cur.price ||
      (c.price === cur.price && (c.rank > cur.rank || (c.rank === cur.rank && c.offerId < cur.offerId)))
    ) bySet.set(key, c);
  }
  cands = [...bySet.values()];

  // 3. Drop dominated options (superset cover at price <=). Identical sets already removed.
  const sets = cands.map((c) => new Set(c.covers));
  cands = cands.filter((c, i) =>
    !cands.some((d, j) => j !== i && d.price <= c.price && d.covers.length > c.covers.length && c.covers.every((u) => sets[j]!.has(u))),
  );

  // Collapse units covered by exactly the same options into atoms (ordered by lowest unit).
  const atomOf = new Map<string, number>();
  const unitAtom: number[] = [];
  units.forEach((_, u) => {
    const sig = cands.flatMap((c, ci) => (c.covers.includes(u) ? [ci] : [])).join(',');
    if (sig === '') return void unitAtom.push(-1);
    if (!atomOf.has(sig)) atomOf.set(sig, atomOf.size);
    unitAtom.push(atomOf.get(sig)!);
  });
  if (unitAtom.includes(-1)) return null;
  const nAtoms = atomOf.size;
  const masks = cands.map((c) => c.covers.reduce((m, u) => m | (1n << BigInt(unitAtom[u]!)), 0n));
  const byAtom: number[][] = Array.from({ length: nAtoms }, () => []);
  masks.forEach((m, ci) => { for (let a = 0; a < nAtoms; a++) if ((m >> BigInt(a)) & 1n) byAtom[a]!.push(ci); });
  for (const l of byAtom) l.sort((x, y) => cands[x]!.price - cands[y]!.price || cands[x]!.offerId - cands[y]!.offerId);

  const popcount = (m: bigint): number => { let n = 0; for (; m; m &= m - 1n) n++; return n; };
  const full = (1n << BigInt(nAtoms)) - 1n;
  const finish = (s: Sol, exact: boolean): CoverResult => ({ offerIds: [...s.offerIds].sort((a, b) => a - b), totalMinor: s.totalMinor, exact });

  // Greedy cover: lowest price per newly covered atom. Fallback if the exact search blows up.
  const greedy = (): Sol => {
    let unc = full;
    const ids: number[] = [];
    let total = 0;
    while (unc) {
      let bi = -1;
      let bs = Infinity;
      cands.forEach((c, ci) => {
        const n = popcount(masks[ci]! & unc);
        if (n === 0) return;
        const score = c.price / n;
        if (score < bs) { bs = score; bi = ci; }
      });
      ids.push(cands[bi]!.offerId);
      total += cands[bi]!.price;
      unc &= ~masks[bi]!;
    }
    return { offerIds: ids, totalMinor: total };
  };

  // Memoized exact search over the set of uncovered atoms.
  const MEMO_LIMIT = 200_000;
  const memo = new Map<bigint, Sol>();
  const solve = (unc: bigint): Sol => {
    if (unc === 0n) return { offerIds: [], totalMinor: 0 };
    const hit = memo.get(unc);
    if (hit) return hit;
    if (memo.size >= MEMO_LIMIT) throw new Error('memo limit');
    let pick = -1;
    let pickCount = Infinity;
    for (let a = 0; a < nAtoms; a++) {
      if (!((unc >> BigInt(a)) & 1n)) continue;
      const n = byAtom[a]!.length;
      if (n < pickCount) { pick = a; pickCount = n; }
    }
    let best: Sol | null = null;
    for (const ci of byAtom[pick]!) {
      const sub = solve(unc & ~masks[ci]!);
      const r = { offerIds: [...sub.offerIds, cands[ci]!.offerId].sort((a, b) => a - b), totalMinor: sub.totalMinor + cands[ci]!.price };
      if (!best || better(r, best)) best = r;
    }
    memo.set(unc, best!);
    return best!;
  };
  try {
    return finish(solve(full), true);
  } catch {
    return finish(greedy(), false);
  }
}
