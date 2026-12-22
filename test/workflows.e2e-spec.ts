import { bearer, createE2eApp, E2eContext } from './support/app';
import { createTask, defaultWorkflow, WorkflowStates } from './support/api';
import { MISSING_ID } from './support/fixtures';

describe('Workflows', () => {
  let ctx: E2eContext;
  let wf: WorkflowStates;

  beforeAll(async () => {
    ctx = await createE2eApp();
    wf = await defaultWorkflow(ctx);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const definition = (name: string) => ({
    name,
    isDefault: false,
    states: [
      { name: 'OPEN', isInitial: true, order: 1 },
      { name: 'CLOSED', isTerminal: true, order: 2 },
    ],
    transitions: [{ name: 'Close', fromStateName: 'OPEN', toStateName: 'CLOSED' }],
  });
  const unique = (label: string) => `${label} ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  it('exposes the seeded default workflow with its states and transitions', async () => {
    expect(Object.keys(wf.state)).toEqual(expect.arrayContaining(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']));
    const res = await ctx
      .http()
      .get(`/api/v1/workflows/${wf.workflowId}/states/${wf.state.TODO}/transitions`)
      .set(bearer(ctx.tokens.alice))
      .expect(200);
    expect(res.body.length).toBeGreaterThan(0);
    await ctx.http().get(`/api/v1/workflows/${MISSING_ID}`).set(bearer(ctx.tokens.alice)).expect(404);
  });

  it('lets an admin create a workflow and rejects invalid or duplicate ones', async () => {
    const name = unique('Review flow');
    const res = await ctx.http().post('/api/v1/workflows').set(bearer(ctx.tokens.admin)).send(definition(name)).expect(201);
    expect(res.body.name).toBe(name);

    await ctx.http().post('/api/v1/workflows').set(bearer(ctx.tokens.admin)).send(definition(name)).expect(409);
    await ctx
      .http()
      .post('/api/v1/workflows')
      .set(bearer(ctx.tokens.admin))
      .send({ name: unique('Empty'), isDefault: false, states: [] })
      .expect(400);
  });

  it('does not let observers or members create or delete workflows', async () => {
    await ctx.http().post('/api/v1/workflows').set(bearer(ctx.tokens.olly)).send(definition(unique('Olly'))).expect(403);
    const created = await ctx
      .http()
      .post('/api/v1/workflows')
      .set(bearer(ctx.tokens.admin))
      .send(definition(unique('Protected')))
      .expect(201);
    await ctx.http().delete(`/api/v1/workflows/${created.body.id}`).set(bearer(ctx.tokens.bob)).expect(403);
  });

  it('refuses to delete a workflow that tasks still use (409)', async () => {
    const created = await ctx
      .http()
      .post('/api/v1/workflows')
      .set(bearer(ctx.tokens.admin))
      .send(definition(unique('In use')))
      .expect(201);
    const task = await createTask(ctx, 'alice', { workflowId: created.body.id });
    expect(task.currentStateId).toBe(created.body.states.find((s: { name: string }) => s.name === 'OPEN').id);

    const res = await ctx.http().delete(`/api/v1/workflows/${created.body.id}`).set(bearer(ctx.tokens.admin)).expect(409);
    expect(res.body.message).toMatch(/used by 1 task/);
    await ctx.http().get(`/api/v1/workflows/${created.body.id}`).set(bearer(ctx.tokens.admin)).expect(200);
  });

  it('rejects a task on a workflow that does not exist', async () => {
    await ctx
      .http()
      .post('/api/v1/tasks')
      .set(bearer(ctx.tokens.alice))
      .send({ title: 'Nowhere', workflowId: '9e9e9e9e-0000-4000-8000-000000000998' })
      .expect(400);
  });

  it('deletes an unused workflow', async () => {
    const created = await ctx
      .http()
      .post('/api/v1/workflows')
      .set(bearer(ctx.tokens.admin))
      .send(definition(unique('Unused')))
      .expect(201);
    await ctx.http().delete(`/api/v1/workflows/${created.body.id}`).set(bearer(ctx.tokens.admin)).expect(204);
    await ctx.http().get(`/api/v1/workflows/${created.body.id}`).set(bearer(ctx.tokens.admin)).expect(404);
  });

  it('refuses to delete the default workflow', async () => {
    const res = await ctx.http().delete(`/api/v1/workflows/${wf.workflowId}`).set(bearer(ctx.tokens.admin));
    expect([400, 403, 409]).toContain(res.status);
    await ctx.http().get(`/api/v1/workflows/${wf.workflowId}`).set(bearer(ctx.tokens.admin)).expect(200);
  });
});
