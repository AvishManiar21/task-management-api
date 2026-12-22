import { bearer, createE2eApp, E2eContext } from './support/app';
import { SYSTEM_USER_ID, USERS } from './support/fixtures';

const unsigned = (payload: object) =>
  `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.`;

describe('Authentication', () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const me = (headers: Record<string, string> = {}) => ctx.http().get('/api/v1/users/me').set(headers);

  it('accepts a valid token and resolves the user by subject', async () => {
    const res = await me(bearer(ctx.tokens.alice)).expect(200);
    expect(res.body.id).toBe(USERS.alice.id);
    expect(res.body.email).toBe(USERS.alice.email);
  });

  it('rejects a request without a token', async () => {
    await me().expect(401);
  });

  it('rejects a malformed Authorization header', async () => {
    await me({ Authorization: 'Bearer not-a-jwt' }).expect(401);
    await me({ Authorization: `Basic ${ctx.tokens.alice}` }).expect(401);
  });

  it('rejects an expired token', async () => {
    await me(bearer(await ctx.tokenFor('alice', { expiresIn: -60 }))).expect(401);
  });

  it('rejects a token for another audience', async () => {
    await me(bearer(await ctx.tokenFor('alice', { audience: 'https://other-api.example' }))).expect(401);
  });

  it('rejects a token from another issuer', async () => {
    await me(bearer(await ctx.tokenFor('alice', { issuer: 'https://evil.example/' }))).expect(401);
  });

  it('rejects a token signed by an untrusted key', async () => {
    await me(bearer(await ctx.tokenFor('alice', { untrusted: true }))).expect(401);
  });

  it('rejects an unsigned (alg=none) token', async () => {
    const token = unsigned({ sub: USERS.admin.sub, aud: process.env.AUTH0_AUDIENCE, iss: ctx.idp.issuer });
    await me(bearer(token)).expect(401);
  });

  it('rejects a token whose payload was altered after signing', async () => {
    const [header, , signature] = ctx.tokens.alice.split('.');
    const payload = Buffer.from(
      JSON.stringify({ sub: USERS.admin.sub, aud: process.env.AUTH0_AUDIENCE, iss: ctx.idp.issuer, exp: 4102444800 }),
    ).toString('base64url');
    await me(bearer(`${header}.${payload}.${signature}`)).expect(401);
  });

  it('rejects a valid token for a user that does not exist locally', async () => {
    await me(bearer(await ctx.idp.mint('auth0|e2e-nobody'))).expect(401);
  });

  it('rejects a deactivated user', async () => {
    const res = await me(bearer(ctx.tokens.gone)).expect(401);
    expect(res.body.message).toMatch(/deactivated/);
  });

  it('rejects an M2M token without the admin:all scope', async () => {
    const token = await ctx.idp.mint('e2e-client@clients', { scope: 'read:tasks write:tasks' });
    await ctx.http().get('/api/v1/tasks').set(bearer(token)).expect(401);
  });

  it('accepts an M2M token with admin:all as the system user', async () => {
    const token = await ctx.idp.mint('e2e-client@clients', { scope: 'admin:all' });
    await ctx.http().get('/api/v1/tasks').set(bearer(token)).expect(200);
    const res = await me(bearer(token)).expect(200);
    expect(res.body.id).toBe(SYSTEM_USER_ID);
  });

  it('ignores AUTH_DEV_BYPASS (not enabled in this suite)', async () => {
    expect(process.env.AUTH_DEV_BYPASS).toBe('false');
    await ctx.http().get('/api/v1/tasks').expect(401);
  });

  it('fetches the signing keys once and reuses them', async () => {
    const before = ctx.idp.jwksRequests;
    for (let i = 0; i < 3; i++) {
      await me(bearer(ctx.tokens.bob)).expect(200);
    }
    expect(ctx.idp.jwksRequests).toBe(before);
    expect(before).toBeGreaterThanOrEqual(1);
  });

  it('rejects a forged API key', async () => {
    await ctx.http().get('/api/v1/tasks').set(bearer(`tmsk_test_${'0'.repeat(64)}`)).expect(401);
    await ctx.http().get('/api/v1/tasks').set('X-API-Key', `tmsk_live_${'f'.repeat(64)}`).expect(401);
  });
});
