import { bearer, createE2eApp, E2eContext } from './support/app';
import { createTask } from './support/api';
import { USERS, UserKey, WORKSPACE_ID } from './support/fixtures';

/**
 * Workspaces ("teams" in the web client): anyone can create one and owns it,
 * owners and admins invite people, and tasks stay inside their workspace.
 */
describe('Workspaces', () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const as = (user: UserKey) => bearer(ctx.tokens[user]);
  const unique = (label: string) => `${label} ${Math.random().toString(36).slice(2, 8)}`;

  async function newWorkspace(owner: UserKey) {
    const res = await ctx.http().post('/api/v1/workspaces').set(as(owner)).send({ name: unique('Studio') }).expect(201);
    return res.body as { id: string; name: string; role: string; memberCount: number };
  }

  function invite(workspaceId: string, by: UserKey, email: string, role = 'MEMBER') {
    return ctx.http().post(`/api/v1/workspaces/${workspaceId}/invites`).set(as(by)).send({ email, role });
  }

  /** Invites `user` with `role` and accepts the link as them. */
  async function addMember(workspaceId: string, owner: UserKey, user: UserKey, role = 'MEMBER') {
    const created = await invite(workspaceId, owner, USERS[user].email, role).expect(201);
    await ctx.http().post('/api/v1/invites/accept').set(as(user)).send({ token: created.body.token }).expect(200);
  }

  describe('creating', () => {
    it('makes the creator the owner and lists the workspace for them only', async () => {
      const ws = await newWorkspace('alice');
      expect(ws).toMatchObject({ role: 'OWNER', memberCount: 1 });

      const mine = await ctx.http().get('/api/v1/workspaces').set(as('alice')).expect(200);
      expect(mine.body.map((w: { id: string }) => w.id)).toContain(ws.id);

      const bobs = await ctx.http().get('/api/v1/workspaces').set(as('bob')).expect(200);
      expect(bobs.body.map((w: { id: string }) => w.id)).not.toContain(ws.id);
      await ctx.http().get(`/api/v1/workspaces/${ws.id}`).set(as('bob')).expect(404);
    });

    it('rejects an empty name', async () => {
      await ctx.http().post('/api/v1/workspaces').set(as('alice')).send({ name: '   ' }).expect(400);
    });
  });

  describe('task scoping', () => {
    it('hides tasks from people outside the workspace', async () => {
      const ws = await newWorkspace('alice');
      const task = await createTask(ctx, 'alice', { workspaceId: ws.id });

      await ctx.http().get(`/api/v1/tasks/${task.id}`).set(as('bob')).expect(404);
      await ctx.http().put(`/api/v1/tasks/${task.id}`).set(as('bob')).send({ title: 'x', version: task.version }).expect(404);
      const list = await ctx.http().get('/api/v1/tasks?pageSize=100').set(as('bob')).expect(200);
      expect(list.body.tasks.map((t: { id: string }) => t.id)).not.toContain(task.id);
      await ctx.http().get(`/api/v1/tasks?workspaceId=${ws.id}`).set(as('bob')).expect(404);
    });

    it('lists only the named workspace when workspaceId is given', async () => {
      const ws = await newWorkspace('alice');
      const inside = await createTask(ctx, 'alice', { workspaceId: ws.id });
      const shared = await createTask(ctx, 'alice', { workspaceId: WORKSPACE_ID });

      const res = await ctx.http().get(`/api/v1/tasks?workspaceId=${ws.id}`).set(as('alice')).expect(200);
      const ids = res.body.tasks.map((t: { id: string }) => t.id);
      expect(ids).toContain(inside.id);
      expect(ids).not.toContain(shared.id);
      expect(res.body.tasks[0].workspaceId).toBe(ws.id);
    });

    it('only assigns tasks to members who can edit', async () => {
      const ws = await newWorkspace('alice');
      await ctx
        .http()
        .post('/api/v1/tasks')
        .set(as('alice'))
        .send({ title: 'for bob', workspaceId: ws.id, assigneeId: USERS.bob.id })
        .expect(400);

      await addMember(ws.id, 'alice', 'carol', 'VIEWER');
      await ctx
        .http()
        .post('/api/v1/tasks')
        .set(as('alice'))
        .send({ title: 'for carol', workspaceId: ws.id, assigneeId: USERS.carol.id })
        .expect(400);
    });

    it('lets viewers read but not create or change tasks', async () => {
      const ws = await newWorkspace('alice');
      await addMember(ws.id, 'alice', 'bob', 'VIEWER');
      const task = await createTask(ctx, 'alice', { workspaceId: ws.id });

      await ctx.http().get(`/api/v1/tasks/${task.id}`).set(as('bob')).expect(200);
      await ctx.http().post('/api/v1/tasks').set(as('bob')).send({ title: 'nope', workspaceId: ws.id }).expect(403);
      await ctx.http().put(`/api/v1/tasks/${task.id}`).set(as('bob')).send({ title: 'x', version: task.version }).expect(403);
    });

    it('lets a workspace admin change and delete any task in it', async () => {
      const ws = await newWorkspace('alice');
      await addMember(ws.id, 'alice', 'bob', 'ADMIN');
      const task = await createTask(ctx, 'alice', { workspaceId: ws.id });

      await ctx.http().put(`/api/v1/tasks/${task.id}`).set(as('bob')).send({ title: 'by admin', version: task.version }).expect(200);
      await ctx.http().delete(`/api/v1/tasks/${task.id}`).set(as('bob')).expect(204);
    });
  });

  describe('invites', () => {
    it('works end to end: preview, inbox, accept', async () => {
      const ws = await newWorkspace('alice');
      const created = await invite(ws.id, 'alice', 'BOB@e2e.test').expect(201);
      expect(created.body).toMatchObject({ email: 'bob@e2e.test', role: 'MEMBER', workspaceName: ws.name });
      expect(typeof created.body.token).toBe('string');

      const inbox = await ctx.http().get('/api/v1/invites').set(as('bob')).expect(200);
      expect(inbox.body.map((i: { id: string }) => i.id)).toContain(created.body.id);

      const preview = await ctx.http().post('/api/v1/invites/preview').set(as('bob')).send({ token: created.body.token }).expect(200);
      expect(preview.body).toMatchObject({ status: 'pending', forYou: true, invitedBy: { name: USERS.alice.name } });

      const accepted = await ctx.http().post('/api/v1/invites/accept').set(as('bob')).send({ token: created.body.token }).expect(200);
      expect(accepted.body).toMatchObject({ id: ws.id, role: 'MEMBER', memberCount: 2 });

      const members = await ctx.http().get(`/api/v1/workspaces/${ws.id}/members`).set(as('bob')).expect(200);
      expect(members.body.map((m: { userId: string }) => m.userId)).toEqual([USERS.alice.id, USERS.bob.id]);

      // The link is single use
      await ctx.http().post('/api/v1/invites/accept').set(as('bob')).send({ token: created.body.token }).expect(409);
    });

    it('cannot be accepted with a different email address', async () => {
      const ws = await newWorkspace('alice');
      const created = await invite(ws.id, 'alice', USERS.bob.email).expect(201);
      const preview = await ctx.http().post('/api/v1/invites/preview').set(as('carol')).send({ token: created.body.token }).expect(200);
      expect(preview.body.forYou).toBe(false);
      await ctx.http().post('/api/v1/invites/accept').set(as('carol')).send({ token: created.body.token }).expect(403);
    });

    it('stops working once revoked or replaced', async () => {
      const ws = await newWorkspace('alice');
      const first = await invite(ws.id, 'alice', USERS.bob.email).expect(201);
      const second = await invite(ws.id, 'alice', USERS.bob.email).expect(201);
      await ctx.http().post('/api/v1/invites/accept').set(as('bob')).send({ token: first.body.token }).expect(409);

      await ctx.http().delete(`/api/v1/workspaces/${ws.id}/invites/${second.body.id}`).set(as('alice')).expect(204);
      await ctx.http().post('/api/v1/invites/accept').set(as('bob')).send({ token: second.body.token }).expect(409);
      const pending = await ctx.http().get(`/api/v1/workspaces/${ws.id}/invites`).set(as('alice')).expect(200);
      expect(pending.body).toEqual([]);
    });

    it('can be accepted or declined from the inbox by id', async () => {
      const ws = await newWorkspace('alice');
      const toBob = await invite(ws.id, 'alice', USERS.bob.email).expect(201);
      const toCarol = await invite(ws.id, 'alice', USERS.carol.email).expect(201);

      await ctx.http().post(`/api/v1/invites/${toBob.body.id}/accept`).set(as('carol')).expect(404);
      await ctx.http().post(`/api/v1/invites/${toBob.body.id}/accept`).set(as('bob')).expect(200);
      await ctx.http().post(`/api/v1/invites/${toCarol.body.id}/decline`).set(as('carol')).expect(204);
      await ctx.http().get(`/api/v1/workspaces/${ws.id}`).set(as('carol')).expect(404);
    });

    it('rejects an invite for someone already in the workspace', async () => {
      const ws = await newWorkspace('alice');
      await invite(ws.id, 'alice', USERS.alice.email).expect(409);
    });

    it('rejects an unknown token', async () => {
      await ctx.http().post('/api/v1/invites/accept').set(as('bob')).send({ token: 'x'.repeat(43) }).expect(404);
    });
  });

  describe('roles', () => {
    it('only lets admins and owners invite', async () => {
      const ws = await newWorkspace('alice');
      await addMember(ws.id, 'alice', 'bob');
      expect((await invite(ws.id, 'bob', USERS.carol.email)).status).toBe(403);
      await ctx.http().get(`/api/v1/workspaces/${ws.id}/invites`).set(as('bob')).expect(403);
    });

    it('keeps owner-level changes to owners', async () => {
      const ws = await newWorkspace('alice');
      await addMember(ws.id, 'alice', 'bob', 'ADMIN');
      await addMember(ws.id, 'alice', 'carol', 'ADMIN');

      // An admin cannot invite an owner, promote to owner, demote another admin, or remove the owner
      expect((await invite(ws.id, 'bob', 'new.owner@e2e.test', 'OWNER')).status).toBe(403);
      const member = (role: string, target: UserKey, by: UserKey) =>
        ctx.http().patch(`/api/v1/workspaces/${ws.id}/members/${USERS[target].id}`).set(as(by)).send({ role });
      expect((await member('OWNER', 'bob', 'bob')).status).toBe(403);
      expect((await member('MEMBER', 'carol', 'bob')).status).toBe(403);
      await ctx.http().delete(`/api/v1/workspaces/${ws.id}/members/${USERS.alice.id}`).set(as('bob')).expect(403);

      // An admin may step down, and the owner may promote and demote
      expect((await member('MEMBER', 'bob', 'bob')).status).toBe(200);
      expect((await member('OWNER', 'carol', 'alice')).status).toBe(200);
      const members = await ctx.http().get(`/api/v1/workspaces/${ws.id}/members`).set(as('alice')).expect(200);
      expect(Object.fromEntries(members.body.map((m: { userId: string; role: string }) => [m.userId, m.role]))).toEqual({
        [USERS.alice.id]: 'OWNER',
        [USERS.bob.id]: 'MEMBER',
        [USERS.carol.id]: 'OWNER',
      });
    });

    it('never leaves a workspace without an owner', async () => {
      const ws = await newWorkspace('alice');
      await ctx.http().delete(`/api/v1/workspaces/${ws.id}/members/${USERS.alice.id}`).set(as('alice')).expect(409);
      await ctx
        .http()
        .patch(`/api/v1/workspaces/${ws.id}/members/${USERS.alice.id}`)
        .set(as('alice'))
        .send({ role: 'ADMIN' })
        .expect(409);

      await addMember(ws.id, 'alice', 'bob', 'OWNER');
      await ctx.http().delete(`/api/v1/workspaces/${ws.id}/members/${USERS.alice.id}`).set(as('alice')).expect(204);
      await ctx.http().get(`/api/v1/workspaces/${ws.id}`).set(as('alice')).expect(404);
    });

    it('unassigns the tasks of a removed member', async () => {
      const ws = await newWorkspace('alice');
      await addMember(ws.id, 'alice', 'bob');
      const task = await createTask(ctx, 'alice', { workspaceId: ws.id, assigneeId: USERS.bob.id });

      await ctx.http().delete(`/api/v1/workspaces/${ws.id}/members/${USERS.bob.id}`).set(as('alice')).expect(204);
      const after = await ctx.http().get(`/api/v1/tasks/${task.id}`).set(as('alice')).expect(200);
      expect(after.body.assigneeId).toBeNull();
      expect(after.body.version).toBe(task.version + 1);
      await ctx.http().get(`/api/v1/tasks/${task.id}`).set(as('bob')).expect(404);
    });

    it('lets only the owner delete the workspace, which removes its tasks', async () => {
      const ws = await newWorkspace('alice');
      await addMember(ws.id, 'alice', 'bob', 'ADMIN');
      const task = await createTask(ctx, 'alice', { workspaceId: ws.id });

      await ctx.http().delete(`/api/v1/workspaces/${ws.id}`).set(as('bob')).expect(403);
      await ctx.http().delete(`/api/v1/workspaces/${ws.id}`).set(as('alice')).expect(204);
      await ctx.http().get(`/api/v1/workspaces/${ws.id}`).set(as('alice')).expect(404);
      await ctx.http().get(`/api/v1/tasks/${task.id}`).set(as('alice')).expect(404);
    });
  });

  describe('people', () => {
    it('only shows users who share a team with you', async () => {
      const registered = await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email: `loner.${Date.now()}@e2e.test`, password: 'secure pass phrase 123', name: 'Lone Person' })
        .expect(201);
      const sub = (await ctx.auth0.createUser.mock.results.at(-1)!.value).user_id;
      const token = await ctx.idp.mint(sub);

      // Not in any team yet: sees only themselves, and nobody sees them
      const list = await ctx.http().get('/api/v1/users').set(bearer(token)).expect(200);
      expect(list.body.map((u: { id: string }) => u.id)).toEqual([registered.body.id]);
      await ctx.http().get(`/api/v1/users/${USERS.alice.id}`).set(bearer(token)).expect(404);
      await ctx.http().get(`/api/v1/users/${registered.body.id}`).set(as('alice')).expect(404);
      await ctx.http().get(`/api/v1/users/${registered.body.id}/roles`).set(as('alice')).expect(404);
      // Platform admins see everyone
      await ctx.http().get(`/api/v1/users/${registered.body.id}`).set(as('admin')).expect(200);

      // Once they share a team, both see each other
      const ws = await newWorkspace('alice');
      const created = await invite(ws.id, 'alice', registered.body.email).expect(201);
      await ctx.http().post('/api/v1/invites/accept').set(bearer(token)).send({ token: created.body.token }).expect(200);
      await ctx.http().get(`/api/v1/users/${USERS.alice.id}`).set(bearer(token)).expect(200);
      await ctx.http().get(`/api/v1/users/${registered.body.id}`).set(as('alice')).expect(200);
      const after = await ctx.http().get('/api/v1/users').set(bearer(token)).expect(200);
      expect(after.body.map((u: { id: string }) => u.id).sort()).toEqual([USERS.alice.id, registered.body.id].sort());
    });
  });

  describe('defaults', () => {
    it('creates a personal workspace for someone who has none', async () => {
      const registered = await ctx
        .http()
        .post('/api/v1/users/register')
        .send({ email: `solo.${Date.now()}@e2e.test`, password: 'secure pass phrase 123', name: 'Solo Person' })
        .expect(201);
      const sub = ctx.auth0.createUser.mock.results.at(-1)!.value;
      const token = await ctx.idp.mint((await sub).user_id);

      await ctx.http().get('/api/v1/workspaces').set(bearer(token)).expect(200, []);
      const task = await ctx.http().post('/api/v1/tasks').set(bearer(token)).send({ title: 'first' }).expect(201);
      const mine = await ctx.http().get('/api/v1/workspaces').set(bearer(token)).expect(200);
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0]).toMatchObject({ id: task.body.workspaceId, role: 'OWNER', name: "Solo Person's team" });
      expect(registered.body.id).toBeDefined();
    });

    it('requires a workspace for machine tokens', async () => {
      const m2m = await ctx.idp.mint('e2e-client@clients', { scope: 'admin:all' });
      await ctx.http().post('/api/v1/tasks').set(bearer(m2m)).send({ title: 'no ws' }).expect(400);
      await ctx.http().post('/api/v1/tasks').set(bearer(m2m)).send({ title: 'ws', workspaceId: WORKSPACE_ID }).expect(201);
    });
  });
});
