import type { DigitalFormat, DisplayMode, EpisodeState, Format, PhysicalFormat, Profile } from './types.js';

const PHYSICAL_LADDER: readonly PhysicalFormat[] = ['dvd', 'bluray', 'uhd_bluray'];
const DIGITAL_LADDER: readonly DigitalFormat[] = ['digital_sd', 'digital_hd', 'digital_uhd'];

export function isPhysical(f: Format): f is PhysicalFormat {
  return (PHYSICAL_LADDER as readonly string[]).includes(f);
}

/** Quality tier within the format's own ladder (0 = lowest). */
export function formatTier(f: Format): number {
  return isPhysical(f) ? PHYSICAL_LADDER.indexOf(f) : DIGITAL_LADDER.indexOf(f);
}

export function meetsProfile(f: Format, p: Profile): boolean {
  if (isPhysical(f)) {
    return p.physicalMin !== null && PHYSICAL_LADDER.indexOf(f) >= PHYSICAL_LADDER.indexOf(p.physicalMin);
  }
  return p.digitalMin !== null && DIGITAL_LADDER.indexOf(f) >= DIGITAL_LADDER.indexOf(p.digitalMin);
}

export function episodeState(owned: Format[], p: Profile, mode: DisplayMode): EpisodeState {
  if (owned.length === 0) return 'not_owned';
  if (mode === 'simple') return 'at_target';
  return owned.some((f) => meetsProfile(f, p)) ? 'at_target' : 'below_target';
}

export function assertValidProfile(p: Pick<Profile, 'physicalMin' | 'digitalMin'>): void {
  if (p.physicalMin === null && p.digitalMin === null) {
    throw new Error('profile needs a physical or digital target');
  }
}
