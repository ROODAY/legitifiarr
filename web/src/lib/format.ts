import type { Format } from '@server/domain/types.js';

export function formatMoney(minor: number | null, currency: string, locale?: string): string {
  if (minor === null) return 'No price';
  const nf = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = nf.resolvedOptions().maximumFractionDigits ?? 2;
  return nf.format(minor / 10 ** digits);
}

export const FORMAT_LABELS: Record<Format, string> = {
  uhd_bluray: '4K UHD',
  bluray: 'Blu-ray',
  dvd: 'DVD',
  digital_sd: 'Digital SD',
  digital_hd: 'Digital HD',
  digital_uhd: 'Digital 4K',
};

export function formatLabel(f: Format): string {
  return FORMAT_LABELS[f];
}

/** Number of minor-unit digits for a currency (2 for USD, 0 for JPY). */
export function minorUnitDigits(currency: string): number {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}
