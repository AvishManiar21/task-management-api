import { bearer, createE2eApp, E2eContext } from './support/app';
import { createTask, defaultWorkflow, getTask, WorkflowStates } from './support/api';
import { MISSING_ID, USERS } from './support/fixtures';

describe('Tasks', () => {
  let ctx: E2eContext;
  let wf: WorkflowStates;

  beforeAll(async () => {
    ctx = await createE2eApp();
    wf = await defaultWorkflow(ctx);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const post = (body: unknown, as = ctx.tokens.alice) => ctx.http().post('/api/v1/tasks').set(bearer(as)).send(body as object);

  describe('create', () => {
    it('creates a task in the initial state of the default workflow', async () => {
      const res = await post({
        title: 'Write the e2e suite',
        priority: 'HIGH',
        tags: ['qa'],
        dueDate: '2030-01-15T10:00:00Z',
        assigneeId: USERS.carol.id,
      }).expect(201);
      expect(res.body).toMatchObject({
        title: 'Write the e2e suite',
        priority: 'HIGH',
        creatorId: USERS.alice.id,
        assigneeId: USERS.carol.id,
        workflowId: wf.workflowId,
        currentStateId: wf.state.TODO,
        version: 1,
      });
    });

    it.each([
      ['an empty title', { title: '' }],
      ['a title over 255 characters', { title: 'x'.repeat(256) }],
      ['an unknown priority', { title: 'x', priority: 'NOW' }],
      ['a field the client may not set', { title: 'x', creatorId: USERS.bob.id }],
      ['a malformed assignee id', { title: 'x', assigneeId: 'bob' }],
    ])('rejects %s', async (_label, body) => {
      await post(body).expect(400);
    });

    it('rejects an assignee that does not exist', async () => {
      const res = await post({ title: 'x', assigneeId: MISSING_ID });
      expect([400, 404]).toContain(res.status);
    });

    it('rejects malformed JSON', async () => {
      await ctx
        .http()
        .post('/api/v1/tasks')
        .set(bearer(ctx.tokens.alice))
        .set('Content-Type', 'application/json')
        .send('{bad json')
        .expect(400);
    });

    it('does not let an observer create tasks', async () => {
      await post({ title: 'observer task' }, ctx.tokens.olly).expect(403);
    });
  });

  describe('read and list', () => {
    let ids: string[];

    beforeAll(async () => {
      ids = [];
      for (let i = 0; i < 3; i++) {
        ids.push((await createTask(ctx, 'bob', { title: `Bob list ${i}`, priority: 'LOW' })).id);
      }
    });

    it('gets a task by id and validates the id', async () => {
      const task = await getTask(ctx, ids[0], 'olly');
      expect(task.id).toBe(ids[0]);
      await ctx.http().get(`/api/v1/tasks/${MISSING_ID}`).set(bearer(ctx.tokens.alice)).expect(404);
      await ctx.http().get('/api/v1/tasks/not-a-uuid').set(bearer(ctx.tokens.alice)).expect(400);
    });

    it('paginates', async () => {
      const page1 = await ctx
        .http()
        .get(`/api/v1/tasks?creatorId=${USERS.bob.id}&page=1&pageSize=2`)
        .set(bearer(ctx.tokens.alice))
        .expect(200);
      expect(page1.body).toMatchObject({ page: 1, pageSize: 2 });
      expect(page1.body.tasks).toHaveLength(2);
      expect(page1.body.total).toBeGreaterThanOrEqual(3);
      expect(page1.body.totalPages).toBe(Math.ceil(page1.body.total / 2));

      const page2 = await ctx
        .http()
        .get(`/api/v1/tasks?creatorId=${USERS.bob.id}&page=2&pageSize=2`)
        .set(bearer(ctx.tokens.alice))
        .expect(200);
      const firstIds = page1.body.tasks.map((t: { id: string }) => t.id);
      for (const t of page2.body.tasks) {
        expect(firstIds).not.toContain(t.id);
      }
    });

    it('filters by creator and priority', async () => {
      const res = await ctx
        .http()
        .get(`/api/v1/tasks?creatorId=${USERS.bob.id}&priority=LOW&pageSize=100`)
        .set(bearer(ctx.tokens.alice))
        .expect(200);
      expect(res.body.tasks.map((t: { id: string }) => t.id)).toEqual(expect.arrayContaining(ids));
      for (const t of res.body.tasks) {
        expect(t).toMatchObject({ creatorId: USERS.bob.id, priority: 'LOW' });
      }
    });

    it.each([
      ['page=0', 'page=0'],
      ['page=-1', 'page=-1'],
      ['pageSize=0', 'pageSize=0'],
      ['pageSize over 100', 'pageSize=101'],
      ['an unknown priority', `priority=${encodeURIComponent("HIGH' OR '1'='1")}`],
      ['a malformed creator id', 'creatorId=nope'],
    ])('rejects %s', async (_label, query) => {
      await ctx.http().get(`/api/v1/tasks?${query}`).set(bearer(ctx.tokens.alice)).expect(400);
    });
  });

  describe('update and transition', () => {
    it('updates with optimistic locking', async () => {
      const task = await createTask(ctx, 'alice');
      const res = await ctx
        .http()
        .put(`/api/v1/tasks/${task.id}`)
        .set(bearer(ctx.tokens.alice))
        .send({ title: 'Renamed', version: 1 })
        .expect(200);
      expect(res.body).toMatchObject({ title: 'Renamed', version: 2 });

      await ctx
        .http()
        .put(`/api/v1/tasks/${task.id}`)
        .set(bearer(ctx.tokens.alice))
        .send({ title: 'Stale', version: 1 })
        .expect(409);
      await ctx
        .http()
        .put(`/api/v1/tasks/${task.id}`)
        .set(bearer(ctx.tokens.alice))
        .send({ title: 'No version' })
        .expect(400);
      expect((await getTask(ctx, task.id)).title).toBe('Renamed');
    });

    it('follows the workflow and marks the task completed at the end', async () => {
      const task = await createTask(ctx, 'alice');
      const move = (toStateId: string, version: number) =>
        ctx
          .http()
          .patch(`/api/v1/tasks/${task.id}/transition`)
          .set(bearer(ctx.tokens.alice))
          .send({ toStateId, version });

      const started = await move(wf.state.IN_PROGRESS, 1).expect(200);
      expect(started.body.currentStateId).toBe(wf.state.IN_PROGRESS);

      // Skipping review is not an allowed transition
      await move(wf.state.DONE, started.body.version).expect(400);
      // A state from no workflow
      const foreign = await move(MISSING_ID, started.body.version);
      expect([400, 404]).toContain(foreign.status);

      const review = await move(wf.state.IN_REVIEW, started.body.version).expect(200);
      const done = await move(wf.state.DONE, review.body.version).expect(200);
      expect(done.body.isCompleted).toBe(true);

      const list = await ctx
        .http()
        .get(`/api/v1/tasks?isCompleted=true&creatorId=${USERS.alice.id}&pageSize=100`)
        .set(bearer(ctx.tokens.alice))
        .expect(200);
      expect(list.body.tasks.map((t: { id: string }) => t.id)).toContain(task.id);
    });

    it('requires a comment on transitions marked requiresComment', async () => {
      const task = await createTask(ctx, 'alice');
      const cancel = (body: Record<string, unknown>) =>
        ctx
          .http()
          .patch(`/api/v1/tasks/${task.id}/transition`)
          .set(bearer(ctx.tokens.alice))
          .send({ toStateId: wf.state.CANCELLED, version: 1, ...body });

      const missing = await cancel({}).expect(400);
      expect(JSON.stringify(missing.body)).toContain('requires a comment');
      await cancel({ comment: '   ' }).expect(400);
      expect((await getTask(ctx, task.id)).currentStateId).toBe(wf.state.TODO);

      const cancelled = await cancel({ comment: 'Duplicate of another task' }).expect(200);
      expect(cancelled.body.currentStateId).toBe(wf.state.CANCELLED);
    });
  });

  describe('delete', () => {
    it('removes the task from reads and lists', async () => {
      const task = await createTask(ctx, 'bob');
      await ctx.http().delete(`/api/v1/tasks/${task.id}`).set(bearer(ctx.tokens.bob)).expect(204);
      await ctx.http().get(`/api/v1/tasks/${task.id}`).set(bearer(ctx.tokens.bob)).expect(404);
      await ctx.http().delete(`/api/v1/tasks/${task.id}`).set(bearer(ctx.tokens.bob)).expect(404);

      const list = await ctx
        .http()
        .get(`/api/v1/tasks?creatorId=${USERS.bob.id}&pageSize=100`)
        .set(bearer(ctx.tokens.bob))
        .expect(200);
      expect(list.body.tasks.map((t: { id: string }) => t.id)).not.toContain(task.id);
    });
  });
});
