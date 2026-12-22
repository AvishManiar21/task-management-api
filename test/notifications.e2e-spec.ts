import { bearer, createE2eApp, E2eContext } from './support/app';
import { createTask } from './support/api';
import { USERS } from './support/fixtures';

describe('Notifications and preferences', () => {
  let ctx: E2eContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const send = (userId: string, as: string) =>
    ctx
      .http()
      .post('/api/v1/notifications')
      .set(bearer(as))
      .send({ userId, type: 'TASK_ASSIGNED', title: 'Hello', message: 'Body', channel: 'IN_APP' });

  it('lets a user send a notification to themselves', async () => {
    const res = await send(USERS.alice.id, ctx.tokens.alice).expect(201);
    expect(res.body.userId).toBe(USERS.alice.id);
  });

  it('does not let a member send notifications to someone else', async () => {
    await send(USERS.alice.id, ctx.tokens.bob).expect(403);
  });

  it('lets an admin send notifications to others', async () => {
    const res = await send(USERS.carol.id, ctx.tokens.admin).expect(201);
    expect(res.body.userId).toBe(USERS.carol.id);
  });

  it('rejects an unknown notification type', async () => {
    await ctx
      .http()
      .post('/api/v1/notifications')
      .set(bearer(ctx.tokens.alice))
      .send({ userId: USERS.alice.id, type: 'NOPE', title: 'x', channel: 'IN_APP' })
      .expect(400);
  });

  it("keeps each user's notifications private", async () => {
    const mine = await send(USERS.alice.id, ctx.tokens.alice).expect(201);
    const asBob = bearer(ctx.tokens.bob);
    const base = `/api/v1/notifications/${mine.body.id}`;

    expect([403, 404]).toContain((await ctx.http().get(base).set(asBob)).status);
    expect([403, 404]).toContain((await ctx.http().put(`${base}/read`).set(asBob)).status);
    expect([403, 404]).toContain((await ctx.http().delete(base).set(asBob)).status);

    const list = await ctx.http().get('/api/v1/notifications').set(bearer(ctx.tokens.alice)).expect(200);
    for (const n of list.body.notifications) {
      expect(n.userId).toBe(USERS.alice.id);
    }
  });

  it('tracks read state and deletes', async () => {
    const asCarol = bearer(ctx.tokens.carol);
    const n = await send(USERS.carol.id, ctx.tokens.carol).expect(201);

    const before = await ctx.http().get('/api/v1/notifications/unread/count').set(asCarol).expect(200);
    expect(before.body.count).toBeGreaterThanOrEqual(1);

    await ctx.http().put(`/api/v1/notifications/${n.body.id}/read`).set(asCarol).expect(200);
    await ctx.http().put('/api/v1/notifications/read-all').set(asCarol).expect(200);
    const after = await ctx.http().get('/api/v1/notifications/unread/count').set(asCarol).expect(200);
    expect(after.body.count).toBe(0);

    await ctx.http().delete(`/api/v1/notifications/${n.body.id}`).set(asCarol).expect(204);
    await ctx.http().get(`/api/v1/notifications/${n.body.id}`).set(asCarol).expect(404);
  });

  it('notifies the assignee of a new assignment, not the actor', async () => {
    const task = await createTask(ctx, 'alice', { assigneeId: USERS.bob.id });
    const forTask = (body: { notifications: Array<{ type: string; metadata?: { taskId?: string } }> }) =>
      body.notifications.filter((n) => n.metadata?.taskId === task.id);

    // Listeners run asynchronously after the response
    let bobs: ReturnType<typeof forTask> = [];
    for (let i = 0; i < 20 && bobs.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 100));
      bobs = forTask((await ctx.http().get('/api/v1/notifications?limit=50').set(bearer(ctx.tokens.bob)).expect(200)).body);
    }
    expect(bobs.map((n) => n.type)).toContain('TASK_ASSIGNED');

    const alices = forTask((await ctx.http().get('/api/v1/notifications?limit=50').set(bearer(ctx.tokens.alice)).expect(200)).body);
    expect(alices).toHaveLength(0);
  });

  describe('preferences', () => {
    it('are created on first read and scoped to the caller', async () => {
      const bob = await ctx.http().get('/api/v1/preferences').set(bearer(ctx.tokens.bob)).expect(200);
      expect(bob.body.userId).toBe(USERS.bob.id);

      const leak = await ctx.http().get(`/api/v1/preferences?userId=${USERS.bob.id}`).set(bearer(ctx.tokens.alice));
      if (leak.status === 200) {
        expect(leak.body.userId).toBe(USERS.alice.id);
      } else {
        expect(leak.status).toBe(400);
      }
    });

    it('update and validate', async () => {
      const res = await ctx
        .http()
        .put('/api/v1/preferences')
        .set(bearer(ctx.tokens.leadBeta))
        .send({ emailEnabled: false, enabledEventTypes: ['TASK_ASSIGNED'] })
        .expect(200);
      expect(res.body.emailEnabled).toBe(false);

      await ctx.http().put('/api/v1/preferences').set(bearer(ctx.tokens.leadBeta)).send({ emailEnabled: 'yes' }).expect(400);
    });
  });
});
