import { bearer, createE2eApp, E2eContext } from './support/app';
import { MISSING_ID, ROLE, TEAM, USERS } from './support/fixtures';

describe('Users, registration and roles', () => {
  let ctx: E2eContext;
  let m2m: string;

  beforeAll(async () => {
    ctx = await createE2eApp();
    m2m = await ctx.idp.mint('e2e-client@clients', { scope: 'admin:all' });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const roleNames = async (userId: string) => {
    const res = await ctx.http().get(`/api/v1/users/${userId}/roles`).set(bearer(ctx.tokens.admin)).expect(200);
    return (res.body as Array<{ name: string }>).map((r) => r.name);
  };

  describe('registration', () => {
    beforeEach(() => ctx.auth0.createUser.mockClear());

    it('rejects an invalid payload without calling Auth0', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email: 'not-an-email', password: 'short', name: 'x' })
        .expect(400);
      expect(JSON.stringify(res.body.message)).toMatch(/email/i);
      expect(ctx.auth0.createUser).not.toHaveBeenCalled();
    });

    it('rejects a weak password and unknown fields', async () => {
      await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email: 'weak@e2e.test', password: 'alllowercase', name: 'Weak Password' })
        .expect(400);
      await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email: 'extra@e2e.test', password: 'secure pass phrase 123', name: 'Extra Field', isAdmin: true })
        .expect(400);
      expect(ctx.auth0.createUser).not.toHaveBeenCalled();
    });

    it('creates the local user with the MEMBER role', async () => {
      const email = `new-${Date.now()}@e2e.test`;
      const res = await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email, password: 'secure pass phrase 123', name: 'New Person' })
        .expect(201);
      expect(res.body.email).toBe(email);
      expect(res.body).not.toHaveProperty('password');
      expect(ctx.auth0.createUser).toHaveBeenCalledWith(email, 'secure pass phrase 123', 'New Person');
      expect(await roleNames(res.body.id)).toEqual(['MEMBER']);
    });

    it('rejects an email that is already registered', async () => {
      await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email: USERS.alice.email, password: 'secure pass phrase 123', name: 'Alice Again' })
        .expect(409);
      expect(ctx.auth0.createUser).not.toHaveBeenCalled();
    });
  });

  describe('profiles', () => {
    it('reads users by id and validates the id', async () => {
      const res = await ctx.http().get(`/api/v1/users/${USERS.alice.id}`).set(bearer(ctx.tokens.bob)).expect(200);
      expect(res.body.id).toBe(USERS.alice.id);
      await ctx.http().get(`/api/v1/users/${MISSING_ID}`).set(bearer(ctx.tokens.bob)).expect(404);
      await ctx.http().get('/api/v1/users/not-a-uuid').set(bearer(ctx.tokens.bob)).expect(400);
    });

    it("lets a user edit their own profile but not someone else's", async () => {
      await ctx
        .http()
        .put(`/api/v1/users/${USERS.carol.id}`)
        .set(bearer(ctx.tokens.carol))
        .send({ displayName: 'Carol C', timezone: 'Europe/London' })
        .expect(200)
        .expect((res) => expect(res.body.displayName).toBe('Carol C'));
      await ctx
        .http()
        .put(`/api/v1/users/${USERS.carol.id}`)
        .set(bearer(ctx.tokens.bob))
        .send({ displayName: 'not carol' })
        .expect(403);
      await ctx
        .http()
        .put(`/api/v1/users/${USERS.carol.id}`)
        .set(bearer(ctx.tokens.carol))
        .send({ email: 'changed@e2e.test' })
        .expect(400);
    });

    it('only lets holders of user:delete deactivate users', async () => {
      await ctx.http().delete(`/api/v1/users/${USERS.bob.id}`).set(bearer(ctx.tokens.alice)).expect(403);
    });
  });

  describe('teams', () => {
    it('lists teams and restricts creating them', async () => {
      const res = await ctx.http().get('/api/v1/users/teams').set(bearer(ctx.tokens.alice)).expect(200);
      expect((res.body as Array<{ id: string }>).map((t) => t.id)).toEqual(expect.arrayContaining([TEAM.alpha, TEAM.beta]));
      await ctx.http().post('/api/v1/users/teams').set(bearer(ctx.tokens.olly)).send({ name: 'Observers' }).expect(403);
      await ctx.http().post('/api/v1/users/teams').set(bearer(ctx.tokens.admin)).send({ name: 'Alpha' }).expect(409);
    });

    it('only lets team managers move users between teams', async () => {
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.bob.id}/team`)
        .set(bearer(ctx.tokens.alice))
        .send({ teamId: TEAM.alpha })
        .expect(403);
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.rita.id}/team`)
        .set(bearer(ctx.tokens.admin))
        .send({ teamId: MISSING_ID })
        .expect(404);
    });
  });

  describe('role assignment', () => {
    it('a member can neither assign roles nor promote themselves', async () => {
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.rita.id}/roles`)
        .set(bearer(ctx.tokens.alice))
        .send({ roleId: ROLE.MEMBER })
        .expect(403);
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.alice.id}/roles`)
        .set(bearer(ctx.tokens.alice))
        .send({ roleId: ROLE.ADMIN })
        .expect(403);
      expect(await roleNames(USERS.alice.id)).toEqual(['MEMBER']);
    });

    it('an admin grants and revokes a role, and permissions follow at once', async () => {
      const ritaReadsTasks = () => ctx.http().get('/api/v1/tasks').set(bearer(ctx.tokens.rita));

      await ritaReadsTasks().expect(403);

      await ctx
        .http()
        .post(`/api/v1/users/${USERS.rita.id}/roles`)
        .set(bearer(ctx.tokens.admin))
        .send({ roleId: ROLE.MEMBER })
        .expect(204);
      expect(await roleNames(USERS.rita.id)).toEqual(['MEMBER']);
      await ritaReadsTasks().expect(200);

      // Assigning again is harmless
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.rita.id}/roles`)
        .set(bearer(ctx.tokens.admin))
        .send({ roleId: ROLE.MEMBER })
        .expect(204);

      await ctx
        .http()
        .delete(`/api/v1/users/${USERS.rita.id}/roles/${ROLE.MEMBER}`)
        .set(bearer(ctx.tokens.admin))
        .expect(204);
      expect(await roleNames(USERS.rita.id)).toEqual([]);
      await ritaReadsTasks().expect(403);

      await ctx
        .http()
        .delete(`/api/v1/users/${USERS.rita.id}/roles/${ROLE.MEMBER}`)
        .set(bearer(ctx.tokens.admin))
        .expect(404);
    });

    it('rejects unknown roles and users', async () => {
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.rita.id}/roles`)
        .set(bearer(ctx.tokens.admin))
        .send({ roleId: MISSING_ID })
        .expect(404);
      await ctx
        .http()
        .post(`/api/v1/users/${MISSING_ID}/roles`)
        .set(bearer(ctx.tokens.admin))
        .send({ roleId: ROLE.MEMBER })
        .expect(404);
    });

    it('an M2M token with admin:all can assign and revoke roles', async () => {
      await ctx
        .http()
        .post(`/api/v1/users/${USERS.mona.id}/roles`)
        .set(bearer(m2m))
        .send({ roleId: ROLE.OBSERVER })
        .expect(204);
      expect(await roleNames(USERS.mona.id)).toEqual(['OBSERVER']);

      await ctx.http().delete(`/api/v1/users/${USERS.mona.id}/roles/${ROLE.OBSERVER}`).set(bearer(m2m)).expect(204);
      expect(await roleNames(USERS.mona.id)).toEqual([]);
    });
  });
});
