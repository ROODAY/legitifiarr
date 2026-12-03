import { expect, test } from 'vitest';
import { assertValidProfile, episodeState, meetsProfile } from '../../src/domain/formats.js';

const p = (physicalMin: any, digitalMin: any) => ({ id: 1, name: 'x', physicalMin, digitalMin });

test('physical ladder', () => {
  expect(meetsProfile('bluray', p('bluray', null))).toBe(true);
  expect(meetsProfile('uhd_bluray', p('bluray', null))).toBe(true);
  expect(meetsProfile('dvd', p('bluray', null))).toBe(false);
});
test('digital never satisfies a physical-only profile', () => {
  expect(meetsProfile('digital_uhd', p('dvd', null))).toBe(false);
});
test('either target satisfies', () => {
  const prof = p('uhd_bluray', 'digital_hd');
  expect(meetsProfile('digital_hd', prof)).toBe(true);
  expect(meetsProfile('bluray', prof)).toBe(false);
});
test('episodeState', () => {
  const prof = p('bluray', null);
  expect(episodeState([], prof, 'format')).toBe('not_owned');
  expect(episodeState(['dvd'], prof, 'format')).toBe('below_target');
  expect(episodeState(['dvd', 'bluray'], prof, 'format')).toBe('at_target');
  expect(episodeState(['dvd'], prof, 'simple')).toBe('at_target');
});
test('profile needs a target', () => {
  expect(() => assertValidProfile({ physicalMin: null, digitalMin: null })).toThrow('profile needs a physical or digital target');
});
