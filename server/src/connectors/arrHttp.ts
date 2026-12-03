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
