import type { Condition, Format } from '@server/domain/types.js';
import type { Offer } from '../api/types';

export type OfferRow = Offer;

export interface OfferFilter {
  formats: Format[];
  conditions: Condition[];
  sourceTypes: string[];
  showLowConfidence: boolean;
}

/** Filters (empty array allows all) and sorts offers by price ascending. Sources are matched on `sourceOf`. */
export function filterAndSortOffers(
  offers: OfferRow[],
  f: OfferFilter,
  sourceOf: (o: OfferRow) => string | undefined = () => undefined,
): OfferRow[] {
  return offers
    .filter((o) => {
      if (o.confidence === 'low' && !o.userConfirmed && !f.showLowConfidence) return false;
      if (f.formats.length && !f.formats.includes(o.format as Format)) return false;
      if (f.conditions.length && o.condition !== null && !f.conditions.includes(o.condition as Condition)) return false;
      if (f.sourceTypes.length) {
        const s = sourceOf(o);
        if (s === undefined || !f.sourceTypes.includes(s)) return false;
      }
      return true;
    })
    .sort((a, b) => a.priceMinor - b.priceMinor);
}
