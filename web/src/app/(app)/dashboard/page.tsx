'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApi } from '@/components/Providers';
import { useSession } from '@/components/Session';
import { TaskCard } from '@/components/TaskCard';
import { TaskDrawer } from '@/components/TaskDrawer';
import { TaskForm, type TaskFormValues } from '@/components/TaskForm';
import { Alert } from '@/components/ui/Alert';
import { Button, Spinner } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/api';
import { buildColumns } from '@/lib/board';
import { canCreateTask } from '@/lib/permissions';
import type { Task, Workflow } from '@/lib/types';

type Filter = 'all' | 'mine' | 'created';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All tasks' },
  { id: 'mine', label: 'Assigned to me' },
  { id: 'created', label: 'Created by me' },
];

export default function DashboardPage() {
  const api = useApi();
  const { me, users, viewer, userById } = useSession();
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
    try {
      const [taskList, workflowList] = await Promise.all([api.listTasks(), api.listWorkflows()]);
      setTasks(taskList.tasks);
      setWorkflows(workflowList);
      setStatus('ready');
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not load tasks.');
      setStatus('error');
    }
  }, [api]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void load();
  }, [load]);

  const visible = useMemo(() => {
    if (filter === 'mine') return tasks.filter((task) => task.assigneeId === me.id);
    if (filter === 'created') return tasks.filter((task) => task.creatorId === me.id);
    return tasks;
  }, [tasks, filter, me.id]);

  const columns = useMemo(() => buildColumns(visible, workflows), [visible, workflows]);
  const openTask = tasks.find((task) => task.id === openId) ?? null;
  const defaultWorkflow = workflows.find((w) => w.isDefault);
  const mayCreate = canCreateTask(viewer);

  const upsert = (task: Task) => setTasks((current) => (current.some((t) => t.id === task.id) ? current.map((t) => (t.id === task.id ? task : t)) : [task, ...current]));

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
      });
      upsert(task);
      setCreating(false);
      setNotice(`Created “${task.title}”.`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Could not create the task.');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Board</h1>
          <p className="mt-1 text-sm text-slate-600">
            {status === 'ready' ? `${visible.length} ${visible.length === 1 ? 'task' : 'tasks'}` : 'Your tasks, grouped by workflow state.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Filter tasks" className="inline-flex rounded-lg bg-white p-1 shadow-sm ring-1 ring-slate-200">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${filter === option.id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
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
            <span className="text-sm text-slate-500">Read-only access</span>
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
          <div className="flex justify-center py-24">
            <Spinner className="h-8 w-8 text-brand-600" label="Loading tasks" />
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
                className="flex w-[85vw] max-w-xs shrink-0 snap-start flex-col rounded-2xl bg-slate-100/80 p-3 ring-1 ring-slate-200 sm:w-72"
              >
                <header className="mb-3 flex items-center justify-between px-1">
                  <h2 id={`col-${state.id}`} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: state.color || '#94a3b8' }} aria-hidden="true" />
                    {state.name}
                  </h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">{columnTasks.length}</span>
                </header>
                {columnTasks.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500">No tasks here</p>
                ) : (
                  <ul className="space-y-2.5">
                    {columnTasks.map((task) => (
                      <li key={task.id}>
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
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h2 className="font-semibold">No tasks yet</h2>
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
        <TaskForm idPrefix="new-task" users={users} submitLabel="Create task" onSubmit={create} onCancel={() => setCreating(false)} />
      </Modal>

      <Modal open={!!openTask} onClose={() => setOpenId(null)} title="Task details" variant="drawer">
        {openTask && (
          <TaskDrawer
            key={openTask.id}
            task={openTask}
            api={api}
            workflows={workflows}
            users={users}
            viewer={viewer}
            userById={userById}
            onChanged={upsert}
            onDeleted={(id) => {
              setTasks((current) => current.filter((t) => t.id !== id));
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
