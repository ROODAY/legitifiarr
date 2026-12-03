import type { HttpFetch } from './types.js';

export function arrGetJson(
  http: HttpFetch, label: string, baseUrl: string, apiKey: string,
): (path: string) => Promise<unknown> {
  const base = baseUrl.replace(/\/+$/, '');
  return async (path) => {
    const res = await http(`${base}${path}`, { headers: { 'X-Api-Key': apiKey, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${label} returned HTTP ${res.status}`);
    return res.json();
  };
}

export interface ArrImage { coverType?: string; remoteUrl?: string }

/** The poster's remote (TMDB/TVDB) URL from an *arr `images` array; only http(s) URLs are kept. */
export function posterUrl(images: ArrImage[] | undefined): string | null {
  const url = images?.find((i) => i.coverType === 'poster')?.remoteUrl;
  return url && /^https?:\/\//i.test(url) ? url : null;
}
