import { createE2eApp, E2eContext } from './support/app';

describe('Health and metrics', () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('GET /health answers without a token', async () => {
    const res = await ctx.http().get('/health').expect(200);
    expect(res.body.status).toBe('healthy');
  });

  it('GET /ready reports database and cache as healthy', async () => {
    const res = await ctx.http().get('/ready').expect(200);
    expect(res.body.dependencies.database.status).toBe('healthy');
    expect(res.body.dependencies.cache.status).toBe('healthy');
  });

  it('GET /metrics serves Prometheus text', async () => {
    const res = await ctx.http().get('/metrics').expect(200);
    expect(res.text).toContain('# HELP');
  });

  it('sets security headers and hides the framework', async () => {
    const res = await ctx.http().get('/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('serves the API under /api/v1 only', async () => {
    await ctx.http().get('/api/v1/tasks').expect(401);
    await ctx.http().get('/tasks').expect(404);
  });
});
