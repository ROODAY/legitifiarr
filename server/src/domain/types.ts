export type PhysicalFormat = 'dvd' | 'bluray' | 'uhd_bluray';
export type DigitalFormat = 'digital_sd' | 'digital_hd' | 'digital_uhd';
export type Format = PhysicalFormat | DigitalFormat;
export const FORMATS: readonly Format[] = [
  'dvd', 'bluray', 'uhd_bluray', 'digital_sd', 'digital_hd', 'digital_uhd',
];

export interface Profile {
  id: number;
  name: string;
  physicalMin: PhysicalFormat | null;
  digitalMin: DigitalFormat | null;
}

export type EpisodeState = 'not_owned' | 'below_target' | 'at_target';
export type TitleState = EpisodeState | 'partial';
export type DisplayMode = 'simple' | 'format';

export type Coverage =
  | { kind: 'movie' }
  | { kind: 'complete_series' }
  | { kind: 'seasons'; seasons: number[] }
  | { kind: 'episode'; season: number; episode: number };

export interface EpisodeRef {
  id: number;
  season: number;
  episode: number;
  airDate: string | null;
}

export type Confidence = 'high' | 'low';
export type Condition = 'new' | 'used';
