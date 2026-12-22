import { bearer, E2eContext } from './app';
import { UserKey } from './fixtures';

export interface WorkflowStates {
  workflowId: string;
  state: Record<string, string>;
}

/** The seeded default workflow and its state ids by name. */
export async function defaultWorkflow(ctx: E2eContext): Promise<WorkflowStates> {
  const wf = await ctx.http().get('/api/v1/workflows/default').set(bearer(ctx.tokens.admin)).expect(200);
  const full = await ctx.http().get(`/api/v1/workflows/${wf.body.id}`).set(bearer(ctx.tokens.admin)).expect(200);
  const state = Object.fromEntries((full.body.states as Array<{ name: string; id: string }>).map((s) => [s.name, s.id]));
  return { workflowId: wf.body.id, state };
}

export async function createTask(ctx: E2eContext, as: UserKey, body: Record<string, unknown> = {}) {
  const res = await ctx
    .http()
    .post('/api/v1/tasks')
    .set(bearer(ctx.tokens[as]))
    .send({ title: `Task ${Math.random().toString(36).slice(2, 10)}`, ...body })
    .expect(201);
  return res.body as { id: string; version: number; currentStateId: string; creatorId: string; assigneeId: string | null };
}

export async function getTask(ctx: E2eContext, id: string, as: UserKey = 'admin') {
  return (await ctx.http().get(`/api/v1/tasks/${id}`).set(bearer(ctx.tokens[as])).expect(200)).body;
}
