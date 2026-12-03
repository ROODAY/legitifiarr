import { describe, expect, it } from 'vitest';
import { formatLabel, formatMoney, minorUnitDigits } from './format';

describe('formatMoney', () => {
  it('formats 2-decimal currencies', () => expect(formatMoney(1649, 'USD', 'en-US')).toBe('$16.49'));
  it('formats 0-decimal currencies without scaling', () => expect(formatMoney(1649, 'JPY', 'en-US')).toBe('¥1,649'));
  it('returns "No price" for null', () => expect(formatMoney(null, 'USD')).toBe('No price'));
});

describe('formatLabel', () => {
  it('labels every format', () => {
    expect(formatLabel('uhd_bluray')).toBe('4K UHD');
    expect(formatLabel('bluray')).toBe('Blu-ray');
    expect(formatLabel('dvd')).toBe('DVD');
    expect(formatLabel('digital_sd')).toBe('Digital SD');
    expect(formatLabel('digital_hd')).toBe('Digital HD');
    expect(formatLabel('digital_uhd')).toBe('Digital 4K');
  });
});

describe('minorUnitDigits', () => {
  it('returns currency fraction digits', () => {
    expect(minorUnitDigits('USD')).toBe(2);
    expect(minorUnitDigits('JPY')).toBe(0);
  });
});
