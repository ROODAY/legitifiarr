import type {
  Connector, ConnectorInput, ConnectorType, ConnectorUpdate, Coverage, Format, LibrarySummary, Offer,
  PriceSource, PriceSourceInput, PriceSourceType, PriceSourceUpdate, Profile, ProfileInput, PurchaseInput,
  Settings, SettingsUpdate, SourceRunResult, SyncAllResult, SystemStatus, TestResult, TitleDetail,
  TitleListItem, TitleQueryParams,
} from './types';

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let message: string | undefined;
    try {
      message = ((await res.json()) as { error?: string }).error;
    } catch {
      // non-JSON error body
    }
    throw new Error(message ?? res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {});
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
const del = (path: string) => request<void>('DELETE', path);

function query(params: object): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const api = {
  system: { status: () => get<SystemStatus>('/system/status') },
  connectors: {
    types: () => get<ConnectorType[]>('/connector-types'),
    list: () => get<Connector[]>('/connectors'),
    create: (body: ConnectorInput) => post<Connector>('/connectors', body),
    update: (id: number, body: ConnectorUpdate) => put<Connector>(`/connectors/${id}`, body),
    remove: (id: number) => del(`/connectors/${id}`),
    test: (id: number) => post<TestResult>(`/connectors/${id}/test`),
    syncAll: () => post<SyncAllResult>('/sync'),
  },
  sources: {
    types: () => get<PriceSourceType[]>('/price-source-types'),
    list: () => get<PriceSource[]>('/price-sources'),
    create: (body: PriceSourceInput) => post<PriceSource>('/price-sources', body),
    update: (id: number, body: PriceSourceUpdate) => put<PriceSource>(`/price-sources/${id}`, body),
    remove: (id: number) => del(`/price-sources/${id}`),
    test: (id: number) => post<TestResult>(`/price-sources/${id}/test`),
  },
  profiles: {
    list: () => get<Profile[]>('/profiles'),
    create: (body: ProfileInput) => post<Profile>('/profiles', body),
    update: (id: number, body: Partial<ProfileInput>) => put<Profile>(`/profiles/${id}`, body),
    remove: (id: number) => del(`/profiles/${id}`),
  },
  settings: {
    get: () => get<Settings>('/settings'),
    update: (body: SettingsUpdate) => put<Settings>('/settings', body),
  },
  titles: {
    list: (q: TitleQueryParams = {}) => get<TitleListItem[]>(`/titles${query(q)}`),
    get: (id: number) => get<TitleDetail>(`/titles/${id}`),
    setProfile: (id: number, profileId: number | null) => put<{ profileId: number | null }>(`/titles/${id}/profile`, { profileId }),
    refreshPrices: (id: number) => post<SourceRunResult[]>(`/titles/${id}/refresh-prices`),
    extendSeason: (id: number, season: number) => post<{ purchaseId: number }>(`/titles/${id}/extend-season`, { season }),
  },
  prices: {
    refreshAll: () => post<{ running: boolean }>('/prices/refresh'),
    refreshStatus: () => get<{ running: boolean }>('/prices/refresh'),
  },
  purchases: {
    create: (body: PurchaseInput) => post<{ id: number }>('/purchases', body),
    bulk: (body: { titleIds: number[]; format: Format; store?: string }) => post<{ ids: number[] }>('/purchases/bulk', body),
    remove: (id: number) => del(`/purchases/${id}`),
  },
  offers: {
    patch: (id: number, body: { coverage?: Coverage; userConfirmed?: boolean }) => request<Offer>('PATCH', `/offers/${id}`, body),
  },
  summary: () => get<LibrarySummary>('/summary'),
};
