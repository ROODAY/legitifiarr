import { afterEach, describe, expect, it, vi } from 'vitest';
import { throttledFetch } from '../../src/sources/http.js';

describe('throttledFetch', () => {
  afterEach(() => vi.useRealTimers());

  it('spaces calls to the same host but not to different hosts', async () => {
    vi.useFakeTimers();
    const starts: { url: string; at: number }[] = [];
    const inner = (async (input: RequestInfo | URL) => {
      starts.push({ url: String(input), at: Date.now() });
      return new Response('{}');
    }) as typeof fetch;
    const f = throttledFetch(inner, 1000);
    const t0 = Date.now();
    const all = Promise.all([f('http://a.test/1'), f('http://a.test/2'), f('http://b.test/1')]);
    await vi.advanceTimersByTimeAsync(1000);
    await all;
    expect(starts.map((s) => [s.url, s.at - t0])).toEqual([
      ['http://a.test/1', 0],
      ['http://b.test/1', 0],
      ['http://a.test/2', 1000],
    ]);
  });
});
