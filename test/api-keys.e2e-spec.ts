import { bearer, createE2eApp, E2eContext } from './support/app';
import { MISSING_ID, USERS } from './support/fixtures';

describe('API keys', () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const createKey = async (body: Record<string, unknown>, as = ctx.tokens.alice) =>
    ctx.http().post('/api/v1/api-keys').set(bearer(as)).send(body);

  const readOnlyKey = async () => {
    const res = await createKey({ name: `reader ${Date.now()}`, permissions: ['task:read'], environment: 'test' });
    expect(res.status).toBe(201);
    return res.body as { id: string; key: string };
  };

  it('shows the plaintext key once and never again', async () => {
    const key = await readOnlyKey();
    expect(key.key).toMatch(/^tmsk_test_/);

    const one = await ctx.http().get(`/api/v1/api-keys/${key.id}`).set(bearer(ctx.tokens.alice)).expect(200);
    expect(one.body.key).toBeUndefined();
    expect(one.body.keyHash).toBeUndefined();

    const list = await ctx.http().get('/api/v1/api-keys').set(bearer(ctx.tokens.alice)).expect(200);
    for (const k of list.body) {
      expect(k.key).toBeUndefined();
      expect(k.keyHash).toBeUndefined();
    }
  });

  it.each([
    ['no permissions', { name: 'x', permissions: [] }],
    ['a malformed permission', { name: 'x', permissions: ['everything'] }],
    ['an expiry in the past', { name: 'x', permissions: ['task:read'], expiresAt: '2000-01-01T00:00:00Z' }],
  ])('rejects a key with %s', async (_label, body) => {
    expect((await createKey(body)).status).toBe(400);
  });

  it('cannot grant permissions the creator lacks', async () => {
    expect((await createKey({ name: 'escalate', permissions: ['task:delete'] })).status).toBe(403);
    const admin = await createKey({ name: 'escalate', permissions: ['admin:all'] });
    expect([400, 403]).toContain(admin.status);
    const wildcard = await createKey({ name: 'escalate', permissions: ['*'] });
    expect([400, 403]).toContain(wildcard.status);
  });

  it('authenticates as its owner, by Bearer or X-API-Key', async () => {
    const key = await readOnlyKey();
    const me = await ctx.http().get('/api/v1/users/me').set(bearer(key.key)).expect(200);
    expect(me.body.id).toBe(USERS.alice.id);
    await ctx.http().get('/api/v1/tasks').set('X-API-Key', key.key).expect(200);
  });

  it('is limited to its own permissions', async () => {
    const key = await readOnlyKey();
    await ctx.http().get('/api/v1/tasks').set(bearer(key.key)).expect(200);
    // Alice may create tasks, but this key may not
    await ctx.http().post('/api/v1/tasks').set(bearer(key.key)).send({ title: 'via key' }).expect(403);
    // Writes on routes without a declared permission are closed to keys
    await ctx.http().put(`/api/v1/users/${USERS.alice.id}`).set(bearer(key.key)).send({ displayName: 'via key' }).expect(403);
  });

  it('cannot create other keys, even with api_key:manage', async () => {
    const res = await createKey({ name: 'manager', permissions: ['api_key:manage', 'task:read'] });
    expect(res.status).toBe(201);
    const child = await ctx
      .http()
      .post('/api/v1/api-keys')
      .set(bearer(res.body.key))
      .send({ name: 'child', permissions: ['task:read'] });
    expect(child.status).toBe(403);
  });

  it("hides other users' keys", async () => {
    const key = await readOnlyKey();
    const asBob = bearer(ctx.tokens.bob);
    expect([403, 404]).toContain((await ctx.http().get(`/api/v1/api-keys/${key.id}`).set(asBob)).status);
    expect([403, 404]).toContain((await ctx.http().put(`/api/v1/api-keys/${key.id}`).set(asBob).send({ name: 'bob' })).status);
    expect([403, 404]).toContain((await ctx.http().post(`/api/v1/api-keys/${key.id}/revoke`).set(asBob)).status);
    expect([403, 404]).toContain((await ctx.http().delete(`/api/v1/api-keys/${key.id}`).set(asBob)).status);

    const bobs = await ctx.http().get('/api/v1/api-keys').set(asBob).expect(200);
    expect(bobs.body.map((k: { id: string }) => k.id)).not.toContain(key.id);
    // Still works for its owner
    await ctx.http().get('/api/v1/tasks').set(bearer(key.key)).expect(200);
  });

  it('stops authenticating once revoked, and can then be deleted', async () => {
    const key = await readOnlyKey();
    await ctx.http().post(`/api/v1/api-keys/${key.id}/revoke`).set(bearer(ctx.tokens.alice)).expect(200);
    await ctx.http().get('/api/v1/tasks').set(bearer(key.key)).expect(401);

    const shown = await ctx.http().get(`/api/v1/api-keys/${key.id}`).set(bearer(ctx.tokens.alice)).expect(200);
    expect(shown.body.isActive).toBe(false);

    await ctx.http().delete(`/api/v1/api-keys/${key.id}`).set(bearer(ctx.tokens.alice)).expect(204);
    await ctx.http().get(`/api/v1/api-keys/${key.id}`).set(bearer(ctx.tokens.alice)).expect(404);
  });

  it('validates the reporting endpoints', async () => {
    await ctx.http().get('/api/v1/api-keys/expiring/30').set(bearer(ctx.tokens.alice)).expect(200);
    await ctx.http().get('/api/v1/api-keys/unused/30').set(bearer(ctx.tokens.alice)).expect(200);
    await ctx.http().get('/api/v1/api-keys/expiring/abc').set(bearer(ctx.tokens.alice)).expect(400);
    await ctx.http().get('/api/v1/api-keys/unused/0').set(bearer(ctx.tokens.alice)).expect(400);
    await ctx.http().get(`/api/v1/api-keys/${MISSING_ID}`).set(bearer(ctx.tokens.alice)).expect(404);
  });

  it('is not available to observers', async () => {
    expect((await createKey({ name: 'olly', permissions: ['task:read'] }, ctx.tokens.olly)).status).toBe(403);
  });
});
