import { describe, expect, it } from 'vitest';
import { buildColumns, nextStates } from './board';
import type { Task, Workflow } from './types';

const workflow: Workflow = {
  id: 'wf',
  name: 'Standard',
  isDefault: true,
  states: [
    { id: 'done', workflowId: 'wf', name: 'Done', order: 3, isInitial: false, isTerminal: true },
    { id: 'todo', workflowId: 'wf', name: 'To Do', order: 1, isInitial: true, isTerminal: false },
    { id: 'doing', workflowId: 'wf', name: 'In Progress', order: 2, isInitial: false, isTerminal: false },
  ],
  transitions: [
    { id: 't1', workflowId: 'wf', fromStateId: 'todo', toStateId: 'doing', name: 'Start' },
    { id: 't2', workflowId: 'wf', fromStateId: 'doing', toStateId: 'done', name: 'Finish' },
    { id: 't3', workflowId: 'wf', fromStateId: 'doing', toStateId: 'todo', name: 'Stop' },
  ],
};

const makeTask = (id: string, state: string, priority: Task['priority'] = 'MEDIUM'): Task => ({
  workspaceId: 'ws-1',
  id,
  title: id,
  description: null,
  workflowId: 'wf',
  currentStateId: state,
  priority,
  assigneeId: null,
  creatorId: 'u',
  dueDate: null,
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

describe('buildColumns', () => {
  it('orders columns by state order and sorts tasks by priority', () => {
    const columns = buildColumns([makeTask('a', 'todo', 'LOW'), makeTask('b', 'todo', 'URGENT'), makeTask('c', 'done')], [workflow]);
    expect(columns.map((c) => c.state.name)).toEqual(['To Do', 'In Progress', 'Done']);
    expect(columns[0].tasks.map((t) => t.id)).toEqual(['b', 'a']);
    expect(columns[1].tasks).toEqual([]);
  });
});

describe('nextStates', () => {
  it('offers only the transitions the workflow allows', () => {
    expect(nextStates({ workflowId: 'wf', currentStateId: 'doing' }, [workflow]).map((s) => s.id)).toEqual(['todo', 'done']);
    expect(nextStates({ workflowId: 'wf', currentStateId: 'done' }, [workflow])).toEqual([]);
  });

  it('offers every other state when the workflow has no transition data', () => {
    const bare = { ...workflow, transitions: [] };
    expect(nextStates({ workflowId: 'wf', currentStateId: 'todo' }, [bare]).map((s) => s.id)).toEqual(['doing', 'done']);
  });
});
