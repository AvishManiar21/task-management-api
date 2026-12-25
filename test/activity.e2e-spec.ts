import { bearer, createE2eApp, E2eContext } from './support/app';
import { createTask, defaultWorkflow, WorkflowStates } from './support/api';
import { USERS, UserKey } from './support/fixtures';

/**
 * The timeline: every change to a task, with who made it and why, readable
 * per task and as a team's activity feed.
 */
describe('Activity timeline', () => {
  let ctx: E2eContext;
  let wf: WorkflowStates;

  beforeAll(async () => {
    ctx = await createE2eApp();
    wf = await defaultWorkflow(ctx);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const as = (user: UserKey) => bearer(ctx.tokens[user]);

  async function newWorkspace(owner: UserKey) {
    const res = await ctx.http().post('/api/v1/workspaces').set(as(owner)).send({ name: `Studio ${Date.now()}` }).expect(201);
    return res.body.id as string;
  }

  async function addMember(workspaceId: string, owner: UserKey, user: UserKey, role = 'MEMBER') {
    const created = await ctx
      .http()
      .post(`/api/v1/workspaces/${workspaceId}/invites`)
      .set(as(owner))
      .send({ email: USERS[user].email, role })
      .expect(201);
    await ctx.http().post('/api/v1/invites/accept').set(as(user)).send({ token: created.body.token }).expect(200);
  }

  async function move(id: string, version: number, toStateId: string, by: UserKey, comment?: string) {
    const res = await ctx
      .http()
      .patch(`/api/v1/tasks/${id}/transition`)
      .set(as(by))
      .send({ toStateId, version, ...(comment ? { comment } : {}) })
      .expect(200);
    return res.body.version as number;
  }

  it('records who did what, readable state and people names, and the reason', async () => {
    const ws = await newWorkspace('alice');
    await addMember(ws, 'alice', 'bob');
    const task = await createTask(ctx, 'alice', { workspaceId: ws, title: 'Ship the timeline' });

    let version = (
      await ctx
        .http()
        .put(`/api/v1/tasks/${task.id}`)
        .set(as('alice'))
        .send({ version: task.version, assigneeId: USERS.bob.id, description: 'secret plans' })
        .expect(200)
    ).body.version;
    version = await move(task.id, version, wf.state.IN_PROGRESS, 'bob', 'Starting after standup');
    await move(task.id, version, wf.state.CANCELLED, 'bob', 'Client dropped the feature');

    const res = await ctx.http().get(`/api/v1/tasks/${task.id}/history`).set(as('alice')).expect(200);
    const entries = res.body as Array<Record<string, any>>;

    expect(entries[entries.length - 1]).toMatchObject({ type: 'created', actor: { id: USERS.alice.id } });
    expect(entries[0]).toMatchObject({
      type: 'moved',
      from: 'IN_PROGRESS',
      to: 'CANCELLED',
      comment: 'Client dropped the feature',
      actor: { id: USERS.bob.id, name: expect.any(String) },
      task: { id: task.id, title: 'Ship the timeline', deleted: false },
    });
    expect(entries[1]).toMatchObject({ type: 'moved', to: 'IN_PROGRESS', comment: 'Starting after standup' });

    const assigned = entries.find((e) => e.field === 'assigneeId');
    expect(assigned).toMatchObject({ type: 'updated', from: null, to: expect.any(String) });
    // Long fields say they changed, not what they changed to
    const described = entries.find((e) => e.field === 'description');
    expect(described).toMatchObject({ type: 'updated', from: null, to: null });
    expect(JSON.stringify(entries)).not.toContain('secret plans');
  });

  it('keeps the history of a task to the people in its team', async () => {
    const ws = await newWorkspace('alice');
    await addMember(ws, 'alice', 'olly', 'VIEWER');
    const task = await createTask(ctx, 'alice', { workspaceId: ws });

    await ctx.http().get(`/api/v1/tasks/${task.id}/history`).set(as('olly')).expect(200);
    await ctx.http().get(`/api/v1/tasks/${task.id}/history`).set(as('bob')).expect(404);
    await ctx.http().get(`/api/v1/workspaces/${ws}/activity`).set(as('bob')).expect(404);
  });

  it('lists a team feed newest first, in pages, including deleted tasks', async () => {
    const ws = await newWorkspace('carol');
    const other = await newWorkspace('carol');
    const tasks = [];
    for (let i = 0; i < 3; i++) {
      tasks.push(await createTask(ctx, 'carol', { workspaceId: ws, title: `Feed ${i}` }));
    }
    await createTask(ctx, 'carol', { workspaceId: other, title: 'Elsewhere' });
    await ctx.http().delete(`/api/v1/tasks/${tasks[0].id}`).set(as('carol')).expect(204);

    const first = await ctx.http().get(`/api/v1/workspaces/${ws}/activity?limit=2`).set(as('carol')).expect(200);
    expect(first.body.entries).toHaveLength(2);
    expect(first.body.entries[0]).toMatchObject({ type: 'deleted', task: { id: tasks[0].id, deleted: true } });
    expect(first.body.nextBefore).toEqual(expect.any(String));

    const rest = await ctx
      .http()
      .get(`/api/v1/workspaces/${ws}/activity`)
      .query({ before: first.body.nextBefore })
      .set(as('carol'))
      .expect(200);
    const all = [...first.body.entries, ...rest.body.entries];
    expect(all.map((e: { type: string }) => e.type)).toEqual(['deleted', 'created', 'created', 'created']);
    expect(all.some((e: { task: { title: string } }) => e.task.title === 'Elsewhere')).toBe(false);
    expect(rest.body.nextBefore).toBeNull();

    const future = new Date(Date.now() + 60_000).toISOString();
    const none = await ctx.http().get(`/api/v1/workspaces/${ws}/activity`).query({ since: future }).set(as('carol')).expect(200);
    expect(none.body.entries).toEqual([]);
  });

  it('validates the paging options', async () => {
    const ws = await newWorkspace('alice');
    await ctx.http().get(`/api/v1/workspaces/${ws}/activity?limit=500`).set(as('alice')).expect(400);
    await ctx.http().get(`/api/v1/workspaces/${ws}/activity?before=yesterday`).set(as('alice')).expect(400);
  });
});
