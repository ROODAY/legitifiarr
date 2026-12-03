import type { HttpFetch } from '../connectors/types.js';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Serialises calls per host, leaving at least minIntervalMs between call starts. The first call is immediate. */
export function throttledFetch(inner: HttpFetch, minIntervalMs: number): HttpFetch {
  const tails = new Map<string, Promise<unknown>>();
  const lastStart = new Map<string, number>();
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const host = new URL(input instanceof Request ? input.url : String(input)).host;
    const run = (tails.get(host) ?? Promise.resolve()).then(async () => {
      const last = lastStart.get(host);
      if (last !== undefined) {
        const wait = last + minIntervalMs - Date.now();
        if (wait > 0) await sleep(wait);
      }
      lastStart.set(host, Date.now());
      return inner(input, init);
    });
    tails.set(host, run.catch(() => undefined));
    return run;
  }) as HttpFetch;
}
