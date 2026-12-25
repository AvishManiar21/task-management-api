'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { transitionName, useReducedMotion, withViewTransition } from '@/lib/motion';
import type { Priority } from '@/lib/types';
import { PriorityBadge } from '../ui/PriorityBadge';

/*
 * A self-contained simulation of the API's task rules: the default workflow,
 * comment-required transitions and optimistic locking. Nothing here calls the
 * real API; the request log shows what the client would send and receive.
 */

type StateName = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE' | 'CANCELLED';

interface DemoTask {
  id: string;
  title: string;
  priority: Priority;
  state: StateName;
  /** Version on the server. */
  version: number;
  /** Version this browser last read. Differs after a teammate's edit. */
  seen: number;
  owner: string;
  editedBy?: string;
}

interface LogEntry {
  id: number;
  method: 'GET' | 'PUT' | 'PATCH';
  path: string;
  body?: string;
  status: number;
  note: string;
  actor?: string;
}

const COLUMNS: { state: StateName; label: string }[] = [
  { state: 'TODO', label: 'To do' },
  { state: 'IN_PROGRESS', label: 'In progress' },
  { state: 'IN_REVIEW', label: 'In review' },
  { state: 'DONE', label: 'Done' },
];

interface Action {
  to: StateName;
  label: string;
  comment?: boolean;
}

/** The seeded default workflow, as defined in the API's migrations. */
const ACTIONS: Record<StateName, Action[]> = {
  TODO: [{ to: 'IN_PROGRESS', label: 'Start' }, { to: 'CANCELLED', label: 'Cancel', comment: true }],
  IN_PROGRESS: [{ to: 'IN_REVIEW', label: 'Submit for review' }, { to: 'CANCELLED', label: 'Cancel', comment: true }],
  IN_REVIEW: [
    { to: 'DONE', label: 'Approve' },
    { to: 'IN_PROGRESS', label: 'Send back', comment: true },
  ],
  DONE: [{ to: 'TODO', label: 'Reopen', comment: true }],
  CANCELLED: [],
};

const INITIAL: DemoTask[] = [
  { id: 'a91c', title: 'Rotate the Auth0 client secret', priority: 'HIGH', state: 'TODO', version: 1, seen: 1, owner: 'AM' },
  { id: '3f07', title: 'Add an index on task.assignee_id', priority: 'MEDIUM', state: 'TODO', version: 1, seen: 1, owner: 'JR' },
  { id: 'c4e2', title: 'Exponential backoff for webhook retries', priority: 'URGENT', state: 'IN_PROGRESS', version: 3, seen: 3, owner: 'AM' },
  { id: '7b19', title: 'Document the 409 conflict flow', priority: 'LOW', state: 'IN_REVIEW', version: 2, seen: 2, owner: 'SK' },
  { id: 'e850', title: 'Rate-limit the sign-up route', priority: 'HIGH', state: 'DONE', version: 4, seen: 4, owner: 'JR' },
];

type Step = { kind: 'move'; id: string; to: StateName; comment?: string } | { kind: 'teammate'; id: string };

/** Played once when the board first scrolls into view, until the visitor takes over. */
const SCRIPT: Step[] = [
  { kind: 'move', id: 'c4e2', to: 'IN_REVIEW' },
  { kind: 'teammate', id: 'a91c' },
  { kind: 'move', id: 'a91c', to: 'IN_PROGRESS' },
  { kind: 'move', id: 'a91c', to: 'IN_PROGRESS' },
  { kind: 'move', id: '7b19', to: 'DONE' },
  { kind: 'move', id: '3f07', to: 'CANCELLED' },
  { kind: 'move', id: '3f07', to: 'CANCELLED', comment: 'Covered by the composite index in #42' },
];

const STEP_MS = 1900;
const taskPath = (id: string) => `/api/v1/tasks/${id}…`;

export function DemoBoard() {
  const reduced = useReducedMotion();
  const [tasks, setTasks] = useState<DemoTask[]>(INITIAL);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [commenting, setCommenting] = useState<{ id: string; to: StateName } | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [mode, setMode] = useState<'idle' | 'playing' | 'yours'>('idle');

  const tasksRef = useRef(tasks);
  const logId = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Bumped whenever the walkthrough starts or stops, so stale timers do nothing. */
  const run = useRef(0);

  const commit = (next: DemoTask[]) => {
    tasksRef.current = next;
    withViewTransition(() => setTasks(next));
  };

  const write = (entry: Omit<LogEntry, 'id'>) => {
    logId.current += 1;
    const id = logId.current;
    setLog((current) => [...current.slice(-7), { ...entry, id }]);
  };

  const pulse = (id: string) => {
    setFlash(id);
    setTimeout(() => setFlash((current) => (current === id ? null : current)), 900);
  };

  /** Mirrors TaskService.transition: lock check, workflow check, comment check. */
  const move = useCallback((id: string, to: StateName, comment?: string): 'ok' | 'conflict' | 'needs-comment' => {
    const task = tasksRef.current.find((t) => t.id === id);
    if (!task) return 'ok';
    const body = JSON.stringify({ toStateId: to, version: task.seen, ...(comment ? { comment } : {}) });
    const path = `${taskPath(id)}/transition`;

    if (task.seen !== task.version) {
      write({ method: 'PATCH', path, body, status: 409, note: 'Task was modified by another user' });
      write({ method: 'GET', path: taskPath(id), status: 200, note: `Reloaded, now version ${task.version}` });
      commit(tasksRef.current.map((t) => (t.id === id ? { ...t, seen: t.version, editedBy: undefined } : t)));
      pulse(id);
      return 'conflict';
    }

    const action = ACTIONS[task.state].find((a) => a.to === to);
    if (action?.comment && !comment?.trim()) {
      write({ method: 'PATCH', path, body, status: 400, note: 'This transition requires a comment' });
      return 'needs-comment';
    }

    const version = task.version + 1;
    write({ method: 'PATCH', path, body, status: 200, note: `${task.state} → ${to}, version ${version}` });
    commit(tasksRef.current.map((t) => (t.id === id ? { ...t, state: to, version, seen: version } : t)));
    return 'ok';
  }, []);

  const teammateEdit = useCallback((id: string) => {
    const task = tasksRef.current.find((t) => t.id === id);
    if (!task) return;
    const version = task.version + 1;
    write({
      method: 'PUT',
      path: taskPath(id),
      body: JSON.stringify({ priority: 'URGENT', version: task.version }),
      status: 200,
      note: `Saved by Sam, now version ${version}`,
      actor: 'Sam',
    });
    commit(tasksRef.current.map((t) => (t.id === id ? { ...t, version, priority: 'URGENT', editedBy: 'Sam' } : t)));
  }, []);

  const stopScript = () => {
    run.current += 1;
    clearTimeout(timer.current);
    setMode('yours');
  };

  const play = useCallback(() => {
    clearTimeout(timer.current);
    run.current += 1;
    const id = run.current;
    tasksRef.current = INITIAL;
    setTasks(INITIAL);
    setLog([]);
    setCommenting(null);
    setMode('playing');
    let index = 0;
    const next = () => {
      if (run.current !== id) return;
      const step = SCRIPT[index];
      if (!step) {
        setMode('yours');
        return;
      }
      if (step.kind === 'teammate') teammateEdit(step.id);
      else move(step.id, step.to, step.comment);
      index += 1;
      timer.current = setTimeout(next, STEP_MS);
    };
    timer.current = setTimeout(next, 700);
  }, [move, teammateEdit]);

  // Start the walkthrough the first time the board is on screen.
  useEffect(() => {
    const node = rootRef.current;
    if (!node || reduced || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          play();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      run.current += 1;
      clearTimeout(timer.current);
    };
  }, [play, reduced]);

  useEffect(() => {
    const list = logRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [log]);

  const reset = () => {
    run.current += 1;
    clearTimeout(timer.current);
    tasksRef.current = INITIAL;
    withViewTransition(() => setTasks(INITIAL));
    setLog([]);
    setCommenting(null);
    setMode('yours');
  };

  const onAction = (task: DemoTask, action: Action) => {
    stopScript();
    if (action.comment) {
      setCommentError(null);
      setCommenting({ id: task.id, to: action.to });
      return;
    }
    move(task.id, action.to);
  };

  const submitComment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!commenting) return;
    const text = String(new FormData(event.currentTarget).get('comment') ?? '');
    const result = move(commenting.id, commenting.to, text);
    if (result === 'needs-comment') setCommentError('The API rejected it: this move needs a comment.');
    else setCommenting(null);
  };

  const cancelled = tasks.filter((t) => t.state === 'CANCELLED').length;
  const editable = tasks.find((t) => t.state !== 'DONE' && t.state !== 'CANCELLED' && !t.editedBy);

  return (
    <div
      ref={rootRef}
      className="overflow-hidden rounded-lg border border-slate-300 bg-white"
      onPointerDown={(event) => {
        // Toolbar buttons decide for themselves; anywhere else on the board hands control to the visitor.
        if (mode === 'playing' && !(event.target as Element).closest('[data-toolbar]')) stopScript();
      }}
    >
      <div data-toolbar className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
        <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
          <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-brand-500 align-middle" aria-hidden="true" />
          {mode === 'playing' ? 'Playing a walkthrough · click anything to take over' : 'Simulation · runs in your browser, no account needed'}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!editable}
            onClick={() => {
              stopScript();
              if (editable) teammateEdit(editable.id);
            }}
            className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:text-slate-400"
          >
            Simulate a teammate&apos;s edit
          </button>
          <button type="button" onClick={play} className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
            Replay
          </button>
          <button type="button" onClick={reset} className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
            Reset
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_minmax(0,19rem)]">
        <div className="flex gap-3 overflow-x-auto p-3 sm:p-4" role="list" aria-label="Demo board">
          {COLUMNS.map((column) => {
            const items = tasks.filter((t) => t.state === column.state);
            return (
              <section key={column.state} role="listitem" aria-label={column.label} className="flex w-52 shrink-0 flex-col lg:w-auto lg:min-w-0 lg:flex-1">
                <header className="mb-2 flex items-baseline justify-between border-b border-slate-200 pb-1.5">
                  <h3 className="text-xs font-semibold text-slate-800">{column.label}</h3>
                  <span className="tabular font-mono text-[11px] text-slate-500">{items.length}</span>
                </header>
                <ul className="flex min-h-24 flex-col gap-2">
                  {items.map((task) => (
                    <li
                      key={task.id}
                      style={{ viewTransitionName: transitionName('demo', task.id) } as CSSProperties}
                      className={`rounded-md border bg-white p-2.5 transition-colors duration-500 ${
                        flash === task.id ? 'border-amber-500 bg-amber-50' : 'border-slate-200'
                      }`}
                    >
                      <p className="text-[13px] font-medium leading-snug text-ink">{task.title}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <PriorityBadge priority={task.priority} />
                        <span className="tabular font-mono text-[10px] text-slate-500">
                          v{task.seen}
                          {task.editedBy && <span className="ml-1 text-amber-700">· v{task.version} on server</span>}
                        </span>
                      </div>
                      {commenting?.id === task.id ? (
                        <form onSubmit={submitComment} className="mt-2.5 space-y-1.5">
                          <label htmlFor={`demo-comment-${task.id}`} className="block text-[11px] font-medium text-slate-700">
                            Why? <span className="font-normal text-slate-500">(required)</span>
                          </label>
                          <input
                            id={`demo-comment-${task.id}`}
                            name="comment"
                            autoFocus
                            autoComplete="off"
                            aria-invalid={commentError ? true : undefined}
                            className="block w-full rounded border-0 px-2 py-1 text-xs ring-1 ring-inset ring-slate-300 focus:outline-none focus:ring-2 focus:ring-ink aria-[invalid=true]:ring-red-500"
                          />
                          {commentError && <p className="animate-rise text-[11px] text-red-700">{commentError}</p>}
                          <div className="flex gap-1.5">
                            <button type="submit" className="rounded bg-ink px-2 py-1 text-[11px] font-medium text-paper hover:bg-slate-800">
                              Move
                            </button>
                            <button type="button" onClick={() => setCommenting(null)} className="rounded px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100">
                              Back
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 border-t border-dashed border-slate-200 pt-2">
                          {ACTIONS[task.state].map((action, i) => (
                            <button
                              key={action.to}
                              type="button"
                              onClick={() => onAction(task, action)}
                              className={`text-[11px] font-medium underline-offset-2 hover:underline ${i === 0 ? 'text-ink' : 'text-slate-500'}`}
                            >
                              {action.label}
                              {i === 0 && <span aria-hidden="true"> →</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                  {items.length === 0 && <li className="rounded-md border border-dashed border-slate-200 py-5 text-center text-[11px] text-slate-400">Empty</li>}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="flex min-h-64 flex-col border-t border-slate-200 bg-ink text-slate-300 lg:border-l lg:border-t-0">
          <div className="flex items-baseline justify-between px-4 pb-2 pt-3">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">Requests</p>
            {cancelled > 0 && <p className="font-mono text-[11px] text-slate-400">{cancelled} cancelled</p>}
          </div>
          <ol ref={logRef} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-4 pb-4 font-mono text-[11px] leading-relaxed lg:max-h-[26rem]">
            {log.length === 0 && <li className="text-slate-500">Move a card to see the request the board sends.</li>}
            {log.map((entry) => (
              <li key={entry.id} className="animate-rise">
                <p className="break-all">
                  <span className="text-slate-100">{entry.method}</span> <span className="text-slate-400">{entry.path}</span>
                  {entry.actor && <span className="text-slate-500"> as {entry.actor}</span>}
                </p>
                {entry.body && <p className="break-all text-slate-500">{entry.body}</p>}
                <p>
                  <span className={entry.status < 300 ? 'text-emerald-400' : entry.status === 409 ? 'text-amber-400' : 'text-red-400'}>{entry.status}</span>{' '}
                  <span className="text-slate-300">{entry.note}</span>
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
