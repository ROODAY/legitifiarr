import { describe, expect, it, vi } from 'vitest';
import { priceSources } from '../../src/db/schema.js';
import { makeApp, seedLibrary } from './helpers.js';

describe('titles, purchases, offers api', () => {
  it('titles: list and detail after sync', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    const list = (await app.inject({ method: 'GET', url: '/api/v1/titles?kind=movie&sort=title&dir=asc' })).json();
    expect(list.map((t: { title: string }) => t.title)).toEqual(['Alpha', 'Beta']);
    const bad = await app.inject({ method: 'GET', url: '/api/v1/titles?kind=bogus' });
    expect(bad.statusCode).toBe(400);

    const series = (await app.inject({ method: 'GET', url: '/api/v1/titles?search=show' })).json()[0];
    const detail = (await app.inject({ method: 'GET', url: `/api/v1/titles/${series.id}` })).json();
    expect(detail.title.title).toBe('Show');
    expect(detail.episodes).toHaveLength(2);
    expect(detail.purchases).toEqual([]);
    expect(detail.offers).toEqual([]);
    expect(detail.status.state).toBe('not_owned');
    expect(detail.profile.isDefault).toBe(true);
    expect((await app.inject({ method: 'GET', url: '/api/v1/titles/999' })).statusCode).toBe(404);
  });

  it('purchases: bulk then summary reflects atTargetCount', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    const ids = (await app.inject({ method: 'GET', url: '/api/v1/titles' })).json().map((t: { id: number }) => t.id);
    const bulk = await app.inject({
      method: 'POST', url: '/api/v1/purchases/bulk', payload: { titleIds: ids, format: 'bluray' },
    });
    expect(bulk.statusCode).toBe(200);
    expect(bulk.json().ids).toHaveLength(3);
    const summary = (await app.inject({ method: 'GET', url: '/api/v1/summary' })).json();
    expect(summary.atTargetCount).toBe(3);

    const detail = (await app.inject({ method: 'GET', url: `/api/v1/titles/${ids[2]}` })).json();
    expect(detail.purchases[0].episodeIds).toHaveLength(2);
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/purchases/${detail.purchases[0].id}` });
    expect(del.statusCode).toBe(204);
    expect((await app.inject({ method: 'DELETE', url: '/api/v1/purchases/999' })).statusCode).toBe(404);
  });

  it('purchases: domain errors map to 400, unknown title to 404', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    const series = (await app.inject({ method: 'GET', url: '/api/v1/titles?kind=series' })).json()[0];
    const res = await app.inject({ method: 'POST', url: '/api/v1/purchases', payload: { titleId: series.id, format: 'dvd' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('series purchase needs coverage or episodeIds');
    const ok = await app.inject({
      method: 'POST', url: '/api/v1/purchases',
      payload: { titleId: series.id, format: 'dvd', coverage: { kind: 'seasons', seasons: [1] } },
    });
    expect(ok.statusCode).toBe(201);
    const nf = await app.inject({ method: 'POST', url: '/api/v1/purchases', payload: { titleId: 999, format: 'dvd' } });
    expect(nf.statusCode).toBe(404);
  });

  it('title profile can be set and cleared', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    const t = (await app.inject({ method: 'GET', url: '/api/v1/titles' })).json()[0];
    const p = (await app.inject({
      method: 'POST', url: '/api/v1/profiles', payload: { name: 'UHD', physicalMin: 'uhd_bluray', digitalMin: null },
    })).json();
    const set = await app.inject({ method: 'PUT', url: `/api/v1/titles/${t.id}/profile`, payload: { profileId: p.id } });
    expect(set.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/v1/titles/${t.id}` })).json().profile.id).toBe(p.id);
    const bad = await app.inject({ method: 'PUT', url: `/api/v1/titles/${t.id}/profile`, payload: { profileId: 999 } });
    expect(bad.statusCode).toBe(400);
    await app.inject({ method: 'PUT', url: `/api/v1/titles/${t.id}/profile`, payload: { profileId: null } });
    expect((await app.inject({ method: 'GET', url: `/api/v1/titles/${t.id}` })).json().profile.isDefault).toBe(true);
  });

  it('extend-season returns null when nothing to extend', async () => {
    const { app, db } = makeApp();
    seedLibrary(db);
    const series = (await app.inject({ method: 'GET', url: '/api/v1/titles?kind=series' })).json()[0];
    const res = await app.inject({ method: 'POST', url: `/api/v1/titles/${series.id}/extend-season`, payload: { season: 1 } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ purchaseId: null });
  });
  it('prices/refresh starts one background run at a time', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const { app, db } = makeApp((async () => { await gate; throw new Error('offline'); }) as typeof fetch);
    seedLibrary(db);
    db.insert(priceSources).values({ type: 'justwatch', name: 'jw', enabled: true, config: {} }).run();
    const first = await app.inject({ method: 'POST', url: '/api/v1/prices/refresh' });
    expect(first.statusCode).toBe(202);
    expect((await app.inject({ method: 'POST', url: '/api/v1/prices/refresh' })).statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: '/api/v1/prices/refresh' })).json()).toEqual({ running: true });
    release();
    await vi.waitFor(async () => {
      expect((await app.inject({ method: 'GET', url: '/api/v1/prices/refresh' })).json()).toEqual({ running: false });
    }, { timeout: 8000 });
  });
});
