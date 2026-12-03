// DTOs for the Legitifiarr REST API. Types are imported (type-only) from the server so they cannot drift.
import type { connectors, episodes, offers, priceSources, profiles, titles } from '@server/db/schema.js';
import type { Coverage, Format } from '@server/domain/types.js';
import type { TitleStatus } from '@server/domain/status.js';
import type { LibrarySummary, TitleListItem, TitleQueryParams } from '@server/library/status.js';
import type { SyncResult } from '@server/library/sync.js';
import type { PurchaseInput } from '@server/ownership/purchases.js';
import type { SourceRunResult } from '@server/sources/refresh.js';
import type { ConfigField } from '@server/sources/types.js';
import type { AppSettings } from '@server/settings.js';

export type { Coverage, Format, LibrarySummary, PurchaseInput, SourceRunResult, SyncResult, TitleListItem, TitleQueryParams, TitleStatus };

export type Connector = typeof connectors.$inferSelect;
export type ConnectorInput = { type: 'sonarr' | 'radarr'; name: string; url: string; apiKey: string; enabled?: boolean };
export type ConnectorUpdate = Partial<Omit<ConnectorInput, 'type'>>;
export interface ConnectorType { type: string; label: string }

export type PriceSource = Omit<typeof priceSources.$inferSelect, 'config'> & { config: Record<string, string> };
export interface PriceSourceType {
  type: string;
  label: string;
  kinds: ('physical' | 'digital')[];
  configFields: ConfigField[];
  /** Not returned by the server today; when present the UI flags sources that exclude the market country. */
  supportedCountries?: string[] | 'any';
}
export interface PriceSourceInput { type: string; name: string; enabled?: boolean; config: Record<string, string> }
export interface PriceSourceUpdate { name?: string; enabled?: boolean; config?: Record<string, string> }

export type Profile = typeof profiles.$inferSelect;
export interface ProfileInput {
  name: string;
  physicalMin: 'dvd' | 'bluray' | 'uhd_bluray' | null;
  digitalMin: 'digital_sd' | 'digital_hd' | 'digital_uhd' | null;
  isDefault?: boolean;
}

export type Settings = Omit<AppSettings, 'authPasswordHash'>;
export type SettingsUpdate = Partial<Omit<Settings, 'apiKey'>> & { authPassword?: string };

export type Offer = typeof offers.$inferSelect;
export type Episode = typeof episodes.$inferSelect;
export type Title = typeof titles.$inferSelect;
export interface PurchaseDto {
  id: number; titleId: number; format: string; store: string | null; pricePaidMinor: number | null;
  currency: string | null; purchasedAt: string | null; notes: string | null; offerId: number | null;
  createdAt: string; episodeIds: number[];
}
export interface TitleDetail {
  title: Title;
  episodes: Episode[];
  purchases: PurchaseDto[];
  offers: Offer[];
  status: TitleStatus;
  profile: Profile | null;
}

export interface SystemStatus { version: string; connectorCount: number; sourceCount: number }
export interface TestResult { ok: boolean; error?: string }
export type SyncAllResult = Record<number, SyncResult | { error: string }>;
