'use client';

import { useEffect, useState } from 'react';
import { ApiError, type ApiClient } from '@/lib/api';
import { nextStates, stateName } from '@/lib/board';
import { formatDate, formatDateTime } from '@/lib/dates';
import { canDeleteTask, canEditTask, type Viewer } from '@/lib/permissions';
import type { ActivityEntry, Task, User, Workflow } from '@/lib/types';
import { ActivityList } from './ActivityList';
import { Avatar } from './TaskCard';
import { TaskForm, type TaskFormValues } from './TaskForm';
import { Alert } from './ui/Alert';
import { Button } from './ui/Button';
import { Field, Select, Textarea } from './ui/Field';
import { PriorityBadge } from './ui/PriorityBadge';

interface Props {
  task: Task;
  api: ApiClient;
  workflows: Workflow[];
  users: User[];
  viewer: Viewer;
  userById: (id: string | null | undefined) => User | undefined;
  onChanged: (task: Task) => void;
  onDeleted: (id: string) => void;
  onReload: (id: string) => Promise<void>;
}

const nameOf = (user: User | undefined, fallback: string) => user?.name || user?.email || fallback;

export function TaskDrawer({ task, api, workflows, users, viewer, userById, onChanged, onDeleted, onReload }: Props) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [target, setTarget] = useState('');
  const [comment, setComment] = useState('');
  const [moving, setMoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [history, setHistory] = useState<ActivityEntry[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);

  // Reload the timeline whenever the task changes (each change bumps its version)
  useEffect(() => {
    let live = true;
    api
      .taskHistory(task.id)
      .then((entries) => {
        if (!live) return;
        setHistory(entries);
        setHistoryFailed(false);
      })
      .catch(() => live && setHistoryFailed(true));
    return () => {
      live = false;
    };
  }, [api, task.id, task.version]);

  const teamOf = (id: string) => {
    const user = userById(id);
    return user ? user.teamId : undefined;
  };
  const mayEdit = canEditTask(task, viewer, teamOf);
  const mayDelete = canDeleteTask(task, viewer);
  const targets = nextStates(task, workflows);
  const workflow = workflows.find((w) => w.id === task.workflowId);
  const transition = workflow?.transitions?.find((t) => t.fromStateId === task.currentStateId && t.toStateId === target);
  const creator = userById(task.creatorId);
  const assignee = userById(task.assigneeId);

  const fail = async (err: unknown) => {
    const apiError = err instanceof ApiError ? err : new ApiError(0, 'unknown', 'Something went wrong.');
    setError(apiError);
    if (apiError.kind === 'conflict') await onReload(task.id).catch(() => undefined);
  };

  const save = async (values: TaskFormValues) => {
    setError(null);
    try {
      const updated = await api.updateTask(task.id, {
        title: values.title,
        description: values.description,
        priority: values.priority,
        dueDate: values.dueDate ?? null,
        assigneeId: values.assigneeId,
        version: task.version,
      });
      onChanged(updated);
      setEditing(false);
    } catch (err) {
      await fail(err);
    }
  };

  const move = async () => {
    if (!target) return;
    setError(null);
    setMoving(true);
    try {
      const updated = await api.transitionTask(task.id, target, task.version, comment.trim() || undefined);
      onChanged(updated);
      setTarget('');
      setComment('');
    } catch (err) {
      await fail(err);
    } finally {
      setMoving(false);
    }
  };

  const remove = async () => {
    setError(null);
    setDeleting(true);
    try {
      await api.deleteTask(task.id);
      onDeleted(task.id);
    } catch (err) {
      await fail(err);
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <Alert tone={error.kind === 'conflict' ? 'warning' : 'error'} title={error.kind === 'conflict' ? 'This task changed' : undefined}>
          {error.kind === 'conflict' ? 'Someone else updated this task. The latest version is now shown; please try again.' : error.message}
        </Alert>
      )}

      {editing ? (
        <TaskForm
          idPrefix={`edit-${task.id}`}
          initial={task}
          users={users}
          submitLabel="Save changes"
          onSubmit={save}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <section aria-labelledby="task-title" className="space-y-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide text-slate-700">
                {stateName(task.currentStateId, workflows).replace(/_/g, ' ')}
              </span>
              <PriorityBadge priority={task.priority} />
              {task.isOverdue && <span className="font-mono text-[11px] font-medium uppercase tracking-wide text-red-700">Overdue</span>}
              <span className="tabular ml-auto font-mono text-[11px] text-slate-500">v{task.version}</span>
            </div>
            <h3 id="task-title" className="mt-4 text-2xl font-semibold leading-tight tracking-[-0.02em] text-ink">
              {task.title}
            </h3>
            {task.description ? (
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{task.description}</p>
            ) : (
              <p className="mt-2 text-sm italic text-slate-400">No description</p>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 border-y border-slate-200 py-4 text-sm">
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Assignee</dt>
              <dd className="mt-1 flex items-center gap-2">
                {task.assigneeId ? (
                  <>
                    <Avatar user={assignee} />
                    {nameOf(assignee, 'Someone')}
                  </>
                ) : (
                  'Unassigned'
                )}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Created by</dt>
              <dd className="mt-1 flex items-center gap-2">
                <Avatar user={creator} />
                {task.creatorId === viewer.id ? 'You' : nameOf(creator, 'Someone')}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Due</dt>
              <dd className="mt-1">{task.dueDate ? formatDate(task.dueDate) : '—'}</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Updated</dt>
              <dd className="mt-1">{formatDateTime(task.updatedAt)}</dd>
            </div>
          </dl>
          {mayEdit ? (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit details
            </Button>
          ) : (
            <p className="text-sm text-slate-500">
              You can view this task. Only its creator, assignee, their team lead or an admin can change it.
            </p>
          )}
        </section>
      )}

      {mayEdit && !editing && (
        <section aria-labelledby="move-heading" className="animate-rise space-y-3 border-t border-slate-200 pt-5">
          <h3 id="move-heading" className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Move to another state
          </h3>
          {targets.length === 0 ? (
            <p className="text-sm text-slate-500">This task is in a final state; there are no further transitions.</p>
          ) : (
            <>
              <Field id={`move-${task.id}`} label="New state">
                {(aria) => (
                  <Select {...aria} value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Choose a state…</option>
                    {targets.map((state) => (
                      <option key={state.id} value={state.id}>
                        {state.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {target && (
                <Field
                  id={`move-comment-${task.id}`}
                  label={transition?.requiresComment ? 'Comment (required)' : 'Comment (optional)'}
                >
                  {(aria) => <Textarea {...aria} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />}
                </Field>
              )}
              <Button onClick={move} loading={moving} disabled={!target || (transition?.requiresComment && !comment.trim())}>
                Move task
              </Button>
            </>
          )}
        </section>
      )}

      {!editing && (
        <section aria-labelledby="history-heading" className="space-y-3 border-t border-slate-200 pt-5">
          <h3 id="history-heading" className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
            History
          </h3>
          {historyFailed ? (
            <p className="text-sm text-slate-500">The history could not be loaded.</p>
          ) : history === null ? (
            <div className="space-y-2" aria-hidden>
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
            </div>
          ) : (
            <>
              <ActivityList entries={showAllHistory ? history : history.slice(0, 5)} />
              {history.length > 5 && (
                <Button variant="ghost" onClick={() => setShowAllHistory((v) => !v)}>
                  {showAllHistory ? 'Show fewer' : `Show all ${history.length} changes`}
                </Button>
              )}
            </>
          )}
        </section>
      )}

      {mayDelete && !editing && (
        <section aria-labelledby="danger-heading" className="animate-rise space-y-3 border-t border-slate-200 pt-5">
          <h3 id="danger-heading" className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Delete
          </h3>
          {confirmDelete ? (
            <div className="flex animate-rise flex-wrap items-center gap-2">
              <span className="text-sm text-slate-700">Delete this task?</span>
              <Button variant="danger" onClick={remove} loading={deleting}>
                Yes, delete
              </Button>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                Keep it
              </Button>
            </div>
          ) : (
            <Button variant="secondary" className="text-red-800 hover:ring-red-300" onClick={() => setConfirmDelete(true)}>
              Delete task
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
