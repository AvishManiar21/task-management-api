import { bearer, createE2eApp, E2eContext } from './support/app';
import { createTask, defaultWorkflow, getTask, WorkflowStates } from './support/api';
import { USERS, UserKey } from './support/fixtures';

/**
 * Task access rule:
 * - edit / transition: creator, assignee, a team lead on the creator's or
 *   assignee's team, or an admin
 * - delete: creator or an admin
 * - observers are read-only
 *
 * Every case runs against a fresh task created by Alice (team alpha) and
 * assigned to Carol (team alpha).
 */
type Outcome = 'allow' | 'deny';

const matrix: Array<[string, UserKey, { edit: Outcome; transition: Outcome; delete: Outcome }]> = [
  ['creator', 'alice', { edit: 'allow', transition: 'allow', delete: 'allow' }],
  ['assignee', 'carol', { edit: 'allow', transition: 'allow', delete: 'deny' }],
  ['team lead of the same team', 'leadAlpha', { edit: 'allow', transition: 'allow', delete: 'deny' }],
  ['team lead of another team', 'leadBeta', { edit: 'deny', transition: 'deny', delete: 'deny' }],
  ['unrelated member', 'bob', { edit: 'deny', transition: 'deny', delete: 'deny' }],
  ['observer', 'olly', { edit: 'deny', transition: 'deny', delete: 'deny' }],
  ['admin', 'admin', { edit: 'allow', transition: 'allow', delete: 'allow' }],
];

describe('Task access rule', () => {
  let ctx: E2eContext;
  let wf: WorkflowStates;

  beforeAll(async () => {
    ctx = await createE2eApp();
    wf = await defaultWorkflow(ctx);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  const freshTask = () => createTask(ctx, 'alice', { assigneeId: USERS.carol.id });

  describe.each(matrix)('%s', (_label, actor, expected) => {
    it(`edit: ${expected.edit}`, async () => {
      const task = await freshTask();
      const res = await ctx
        .http()
        .put(`/api/v1/tasks/${task.id}`)
        .set(bearer(ctx.tokens[actor]))
        .send({ description: `edited by ${actor}`, version: task.version });
      if (expected.edit === 'allow') {
        expect(res.status).toBe(200);
        expect(res.body.description).toBe(`edited by ${actor}`);
      } else {
        expect(res.status).toBe(403);
        expect((await getTask(ctx, task.id)).version).toBe(task.version);
      }
    });

    it(`transition: ${expected.transition}`, async () => {
      const task = await freshTask();
      const res = await ctx
        .http()
        .patch(`/api/v1/tasks/${task.id}/transition`)
        .set(bearer(ctx.tokens[actor]))
        .send({ toStateId: wf.state.IN_PROGRESS, version: task.version });
      if (expected.transition === 'allow') {
        expect(res.status).toBe(200);
        expect(res.body.currentStateId).toBe(wf.state.IN_PROGRESS);
      } else {
        expect(res.status).toBe(403);
        expect((await getTask(ctx, task.id)).currentStateId).toBe(wf.state.TODO);
      }
    });

    it(`delete: ${expected.delete}`, async () => {
      const task = await freshTask();
      const res = await ctx.http().delete(`/api/v1/tasks/${task.id}`).set(bearer(ctx.tokens[actor]));
      if (expected.delete === 'allow') {
        expect(res.status).toBe(204);
        await ctx.http().get(`/api/v1/tasks/${task.id}`).set(bearer(ctx.tokens.admin)).expect(404);
      } else {
        expect(res.status).toBe(403);
        await getTask(ctx, task.id);
      }
    });

    it('read: allow', async () => {
      const task = await freshTask();
      await ctx.http().get(`/api/v1/tasks/${task.id}`).set(bearer(ctx.tokens[actor])).expect(200);
    });
  });

  it("a team lead may edit a task assigned to someone on the lead's team", async () => {
    // Alice (alpha) assigns to Bob (beta): the beta lead now qualifies
    const task = await createTask(ctx, 'alice', { assigneeId: USERS.bob.id });
    await ctx
      .http()
      .put(`/api/v1/tasks/${task.id}`)
      .set(bearer(ctx.tokens.leadBeta))
      .send({ description: 'beta lead', version: task.version })
      .expect(200);
  });

  it('a member of the same team who is not involved may not edit', async () => {
    const task = await createTask(ctx, 'alice');
    await ctx
      .http()
      .put(`/api/v1/tasks/${task.id}`)
      .set(bearer(ctx.tokens.carol))
      .send({ description: 'carol', version: task.version })
      .expect(403);
  });

  it('an M2M token with admin:all may edit and delete any task', async () => {
    const m2m = await ctx.idp.mint('e2e-client@clients', { scope: 'admin:all' });
    const task = await freshTask();
    await ctx
      .http()
      .put(`/api/v1/tasks/${task.id}`)
      .set(bearer(m2m))
      .send({ priority: 'LOW', version: task.version })
      .expect(200);
    await ctx.http().delete(`/api/v1/tasks/${task.id}`).set(bearer(m2m)).expect(204);
  });
});
