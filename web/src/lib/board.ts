import type { Task, Workflow, WorkflowState } from './types';

export interface Column {
  state: WorkflowState;
  tasks: Task[];
}

const PRIORITY_RANK = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as const;

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const byPriority = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
    if (byPriority) return byPriority;
    const aDue = a.dueDate ? Date.parse(a.dueDate) : Infinity;
    const bDue = b.dueDate ? Date.parse(b.dueDate) : Infinity;
    if (aDue !== bDue) return aDue - bDue;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export const orderedStates = (workflow: Workflow | undefined): WorkflowState[] =>
  [...(workflow?.states ?? [])].sort((a, b) => a.order - b.order);

/**
 * One column per state of every workflow that has tasks (default workflow first,
 * always shown even when empty).
 */
export function buildColumns(tasks: Task[], workflows: Workflow[]): Column[] {
  const byState = new Map<string, Task[]>();
  for (const task of tasks) {
    const list = byState.get(task.currentStateId) ?? [];
    list.push(task);
    byState.set(task.currentStateId, list);
  }

  const used = new Set(tasks.map((task) => task.workflowId));
  const shown = [...workflows]
    .filter((workflow) => workflow.isDefault || used.has(workflow.id))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

  return shown.flatMap((workflow) =>
    orderedStates(workflow).map((state) => ({ state, tasks: sortTasks(byState.get(state.id) ?? []) })),
  );
}

/** States a task may move to next. Without transition data, any other state is offered and the API validates. */
export function nextStates(task: Pick<Task, 'workflowId' | 'currentStateId'>, workflows: Workflow[]): WorkflowState[] {
  const workflow = workflows.find((w) => w.id === task.workflowId);
  const states = orderedStates(workflow);
  if (!workflow?.transitions?.length) return states.filter((state) => state.id !== task.currentStateId);
  const targets = new Set(workflow.transitions.filter((t) => t.fromStateId === task.currentStateId).map((t) => t.toStateId));
  return states.filter((state) => targets.has(state.id));
}

export function stateName(stateId: string, workflows: Workflow[]): string {
  for (const workflow of workflows) {
    const state = workflow.states?.find((s) => s.id === stateId);
    if (state) return state.name;
  }
  return 'Unknown state';
}
