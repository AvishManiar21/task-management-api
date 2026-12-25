'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApi } from '@/components/Providers';
import { useSession } from '@/components/Session';
import { TaskCard } from '@/components/TaskCard';
import { TaskDrawer } from '@/components/TaskDrawer';
import { TaskForm, type TaskFormValues } from '@/components/TaskForm';
import { TeamOnboarding } from '@/components/team/CreateTeamForm';
import { InviteInbox } from '@/components/team/InviteInbox';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/api';
import { buildColumns } from '@/lib/board';
import { withViewTransition } from '@/lib/motion';
import { canCreateTask, withArticle } from '@/lib/permissions';
import type { Task, Workflow } from '@/lib/types';

type Filter = 'all' | 'mine' | 'created';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All tasks' },
  { id: 'mine', label: 'Assigned to me' },
  { id: 'created', label: 'Created by me' },
];

export default function DashboardPage() {
  const api = useApi();
  const { me, viewer, userById, workspace, assignable } = useSession();
  const workspaceId = workspace?.id ?? null;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const [taskList, workflowList] = await Promise.all([api.listTasks({ workspaceId }), api.listWorkflows()]);
      setTasks(taskList.tasks);
      setWorkflows(workflowList);
      setStatus('ready');
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not load tasks.');
      setStatus('error');
    }
  }, [api, workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the board when the team changes
    setStatus('loading');
    setOpenId(null);
    void load();
  }, [load]);

  // A link such as /dashboard/?task=<id> (from the activity feed) opens that task once loaded
  useEffect(() => {
    if (status !== 'ready') return;
    const params = new URLSearchParams(window.location.search);
    const linked = params.get('task');
    if (!linked) return;
    window.history.replaceState(null, '', window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- open the linked task after the board loads
    if (tasks.some((t) => t.id === linked)) setOpenId(linked);
  }, [status, tasks]);

  // Cards rise in one after another on first load only; later moves glide instead.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    if (status !== 'ready') return;
    const id = setTimeout(() => setIntro(false), 900);
    return () => clearTimeout(id);
  }, [status]);

  const visible = useMemo(() => {
    if (filter === 'mine') return tasks.filter((task) => task.assigneeId === me.id);
    if (filter === 'created') return tasks.filter((task) => task.creatorId === me.id);
    return tasks;
  }, [tasks, filter, me.id]);

  const columns = useMemo(() => buildColumns(visible, workflows), [visible, workflows]);
  const openTask = tasks.find((task) => task.id === openId) ?? null;
  const defaultWorkflow = workflows.find((w) => w.isDefault);
  const mayCreate = canCreateTask(viewer);

  const upsert = (task: Task) =>
    withViewTransition(() =>
      setTasks((current) => (current.some((t) => t.id === task.id) ? current.map((t) => (t.id === task.id ? task : t)) : [task, ...current])),
    );

  const reload = async (id: string) => {
    const fresh = await api.getTask(id);
    upsert(fresh);
  };

  const create = async (values: TaskFormValues) => {
    setCreateError(null);
    try {
      const task = await api.createTask({
        title: values.title,
        ...(values.description ? { description: values.description } : {}),
        priority: values.priority,
        ...(values.dueDate ? { dueDate: values.dueDate } : {}),
        ...(values.assigneeId ? { assigneeId: values.assigneeId } : {}),
        ...(defaultWorkflow ? { workflowId: defaultWorkflow.id } : {}),
        ...(workspaceId ? { workspaceId } : {}),
      });
      upsert(task);
      setCreating(false);
      setNotice(`Created “${task.title}”.`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Could not create the task.');
    }
  };

  if (!workspace) {
    return (
      <div className="space-y-6">
        <InviteInbox />
        <TeamOnboarding />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 empty:hidden">
        <InviteInbox />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            {workspace.name} <span aria-hidden="true">·</span> you&apos;re {withArticle(workspace.role)}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.025em]">Board</h1>
          <p className="tabular mt-1 font-mono text-xs text-slate-500">
            {status === 'ready' ? `${visible.length} ${visible.length === 1 ? 'task' : 'tasks'}` : 'Your tasks, grouped by workflow state.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Filter tasks" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
                className={`rounded px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${filter === option.id ? 'bg-ink text-paper' : 'text-slate-600 hover:text-ink'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {mayCreate ? (
            <Button
              onClick={() => {
                setCreateError(null);
                setCreating(true);
              }}
              disabled={status !== 'ready'}
            >
              <span aria-hidden="true">+</span> New task
            </Button>
          ) : (
            <span className="text-sm text-slate-500">{workspace.role === 'VIEWER' ? 'Viewers can read but not change tasks' : 'Read-only access'}</span>
          )}
        </div>
      </div>

      {notice && (
        <div className="mt-4">
          <Alert
            tone="success"
            action={
              <button type="button" className="text-sm font-medium underline" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            }
          >
            {notice}
          </Alert>
        </div>
      )}

      <div className="mt-6">
        {status === 'loading' && (
          <div className="flex gap-4 overflow-hidden" role="status">
            <span className="sr-only">Loading tasks</span>
            {[3, 2, 2, 1].map((count, column) => (
              <div key={column} className="w-72 shrink-0 space-y-2.5" aria-hidden="true">
                <div className="skeleton h-4 w-24 rounded" />
                {Array.from({ length: count }, (_, i) => (
                  <div key={i} className="skeleton h-20 rounded-md" style={{ animationDelay: `${(column + i) * 120}ms` }} />
                ))}
              </div>
            ))}
          </div>
        )}

        {status === 'error' && (
          <Alert
            tone="error"
            title="Could not load the board"
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setStatus('loading');
                  void load();
                }}
              >
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}

        {status === 'ready' && columns.length === 0 && (
          <Alert tone="warning" title="No workflow found">
            The API returned no workflows, so there are no columns to show.
          </Alert>
        )}

        {status === 'ready' && columns.length > 0 && (
          <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
            {columns.map(({ state, tasks: columnTasks }) => (
              <section
                key={state.id}
                aria-labelledby={`col-${state.id}`}
                className="flex w-[85vw] max-w-xs shrink-0 snap-start flex-col sm:w-72"
              >
                <header className="mb-3 flex items-center justify-between border-b-2 pb-2" style={{ borderColor: state.color || 'var(--color-slate-300)' }}>
                  <h2 id={`col-${state.id}`} className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-800">
                    {state.name.replace(/_/g, ' ')}
                  </h2>
                  <span className="tabular font-mono text-[11px] text-slate-500">{columnTasks.length}</span>
                </header>
                {columnTasks.length === 0 ? (
                  <p className="rounded-md border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500">No tasks here</p>
                ) : (
                  <ul className="space-y-2">
                    {columnTasks.map((task, index) => (
                      <li key={task.id} className={intro ? 'animate-rise' : undefined} style={intro ? { animationDelay: `${Math.min(index, 8) * 40}ms` } : undefined}>
                        <TaskCard task={task} assignee={userById(task.assigneeId)} onOpen={() => setOpenId(task.id)} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}

        {status === 'ready' && tasks.length === 0 && (
          <div className="mt-6 animate-rise rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h2 className="font-semibold tracking-tight">No tasks yet</h2>
            <p className="mt-1 text-sm text-slate-600">{mayCreate ? 'Create your first task to get started.' : 'Tasks shared with you will appear here.'}</p>
            {mayCreate && (
              <Button className="mt-4" onClick={() => setCreating(true)}>
                Create a task
              </Button>
            )}
          </div>
        )}
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="New task">
        {createError && (
          <div className="mb-4">
            <Alert tone="error">{createError}</Alert>
          </div>
        )}
        <TaskForm idPrefix="new-task" users={assignable} submitLabel="Create task" onSubmit={create} onCancel={() => setCreating(false)} />
      </Modal>

      <Modal open={!!openTask} onClose={() => setOpenId(null)} title="Task details" variant="drawer">
        {openTask && (
          <TaskDrawer
            key={openTask.id}
            task={openTask}
            api={api}
            workflows={workflows}
            users={assignable}
            viewer={viewer}
            userById={userById}
            onChanged={upsert}
            onDeleted={(id) => {
              withViewTransition(() => setTasks((current) => current.filter((t) => t.id !== id)));
              setOpenId(null);
              setNotice('Task deleted.');
            }}
            onReload={reload}
          />
        )}
      </Modal>
    </div>
  );
}
