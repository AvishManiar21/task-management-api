import { bearer, createE2eApp, E2eContext } from './support/app';
import { MISSING_ID } from './support/fixtures';

// A documentation address (TEST-NET-3): public, so it passes the address check,
// and never routed, so nothing is ever delivered anywhere.
const PUBLIC_TARGET = 'https://203.0.113.10/hook';

describe('Webhooks', () => {
  let ctx: E2eContext;
  const created: string[] = [];

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    // Leave no subscriptions behind for the other suites
    for (const id of created) {
      await ctx.http().delete(`/api/v1/webhooks/subscriptions/${id}`).set(bearer(ctx.tokens.alice));
    }
    await ctx?.close();
  });

  const subscribe = (body: Record<string, unknown>, as = ctx.tokens.alice) =>
    ctx.http().post('/api/v1/webhooks/subscriptions').set(bearer(as)).send(body);

  const aliceSubscription = async () => {
    const res = await subscribe({ url: PUBLIC_TARGET, events: ['workflow.updated'] });
    expect(res.status).toBe(201);
    created.push(res.body.id);
    return res.body as { id: string; secret: string };
  };

  it('creates a subscription and returns its signing secret once', async () => {
    const sub = await aliceSubscription();
    expect(sub.secret.length).toBeGreaterThanOrEqual(32);

    const list = await ctx.http().get('/api/v1/webhooks/subscriptions').set(bearer(ctx.tokens.alice)).expect(200);
    expect(list.body.map((s: { id: string }) => s.id)).toContain(sub.id);
    for (const s of list.body) {
      expect(s.secret).toBeUndefined();
    }
  });

  it.each([
    ['plain http', 'http://203.0.113.10/hook'],
    ['localhost', 'https://localhost/hook'],
    ['the loopback address', 'https://127.0.0.1/hook'],
    ['the IPv6 loopback', 'https://[::1]/hook'],
    ['an IPv4-mapped loopback', 'https://[::ffff:127.0.0.1]/hook'],
    ['an IPv4-mapped metadata address', 'https://[::ffff:169.254.169.254]/latest/meta-data'],
    ['an IPv4-compatible loopback', 'https://[::127.0.0.1]/hook'],
    ['a private network address', 'https://10.0.0.5/hook'],
    ['a 192.168 address', 'https://192.168.1.10/hook'],
    ['the cloud metadata endpoint', 'https://169.254.169.254/latest/meta-data'],
    ['a .internal host', 'https://db.internal/hook'],
    ['embedded credentials', 'https://user:pass@203.0.113.10/hook'],
  ])('rejects %s (SSRF)', async (_label, url) => {
    const res = await subscribe({ url, events: ['task.created'] });
    if (res.status === 201) created.push(res.body.id);
    expect(res.status).toBe(400);
  });

  it('rejects an unknown event type', async () => {
    expect((await subscribe({ url: PUBLIC_TARGET, events: ['task.exploded'] })).status).toBe(400);
  });

  it('applies the address check to updates too', async () => {
    const sub = await aliceSubscription();
    await ctx
      .http()
      .put(`/api/v1/webhooks/subscriptions/${sub.id}`)
      .set(bearer(ctx.tokens.alice))
      .send({ url: 'https://127.0.0.1/steal' })
      .expect(400);
  });

  it("answers 404 for other users' subscriptions", async () => {
    const sub = await aliceSubscription();
    const asBob = bearer(ctx.tokens.bob);
    const base = `/api/v1/webhooks/subscriptions/${sub.id}`;

    await ctx.http().get(base).set(asBob).expect(404);
    await ctx.http().put(base).set(asBob).send({ url: 'https://203.0.113.66/x' }).expect(404);
    await ctx.http().post(`${base}/regenerate-secret`).set(asBob).expect(404);
    await ctx.http().get(`${base}/deliveries`).set(asBob).expect(404);
    await ctx.http().delete(base).set(asBob).expect(404);

    const bobs = await ctx.http().get('/api/v1/webhooks/subscriptions').set(asBob).expect(200);
    expect(bobs.body.map((s: { id: string }) => s.id)).not.toContain(sub.id);
    await ctx.http().get(base).set(bearer(ctx.tokens.alice)).expect(200);
  });

  it('lets the owner update, rotate the secret and delete', async () => {
    const sub = await aliceSubscription();
    const base = `/api/v1/webhooks/subscriptions/${sub.id}`;
    const asAlice = bearer(ctx.tokens.alice);

    const updated = await ctx.http().put(base).set(asAlice).send({ isActive: false, description: 'paused' }).expect(200);
    expect(updated.body.isActive).toBe(false);

    const rotated = await ctx.http().post(`${base}/regenerate-secret`).set(asAlice);
    expect([200, 201]).toContain(rotated.status);
    expect(rotated.body.secret).toBeDefined();
    expect(rotated.body.secret).not.toBe(sub.secret);

    await ctx.http().get(`${base}/deliveries?limit=10`).set(asAlice).expect(200);
    await ctx.http().get(`/api/v1/webhooks/deliveries/${MISSING_ID}`).set(asAlice).expect(404);

    await ctx.http().delete(base).set(asAlice).expect(204);
    await ctx.http().get(base).set(asAlice).expect(404);
  });

  it('is not available to observers', async () => {
    expect((await subscribe({ url: PUBLIC_TARGET, events: ['task.created'] }, ctx.tokens.olly)).status).toBe(403);
  });
});
