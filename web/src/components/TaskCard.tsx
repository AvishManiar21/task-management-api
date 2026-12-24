import type { CSSProperties } from 'react';
import { formatDate } from '@/lib/dates';
import { transitionName } from '@/lib/motion';
import type { Task, User } from '@/lib/types';
import { PriorityBadge } from './ui/PriorityBadge';

export function Avatar({ user, size = 'h-6 w-6 text-[10px]' }: { user?: User; size?: string }) {
  const label = user?.name || user?.email || '?';
  const initials = label
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-full bg-ink font-semibold text-paper ${size}`} title={label} aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function TaskCard({ task, assignee, onOpen }: { task: Task; assignee?: User; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ viewTransitionName: transitionName('task', task.id) } as CSSProperties}
      className="group w-full rounded-md border border-slate-200 bg-white p-3 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-slate-400 hover:shadow-[0_6px_16px_-8px_rgb(22_21_15/0.25)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-sm font-medium leading-snug text-ink">{task.title}</span>
      </div>
      {task.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{task.description}</p>}
      <div className="mt-3 flex items-center gap-3 border-t border-dashed border-slate-200 pt-2.5 text-xs text-slate-500">
        <PriorityBadge priority={task.priority} />
        <span className="ml-auto" />
        {task.dueDate ? (
          <span className={`tabular font-mono text-[11px] ${task.isOverdue ? 'font-medium text-red-700' : ''}`}>
            {task.isOverdue ? 'Overdue · ' : 'Due '}
            {formatDate(task.dueDate)}
          </span>
        ) : (
          <span className="sr-only">No due date</span>
        )}
        {task.assigneeId ? (
          <span className="flex items-center gap-1.5">
            <Avatar user={assignee} />
            <span className="sr-only">Assigned to {assignee?.name || assignee?.email || 'someone'}</span>
          </span>
        ) : (
          <span className="inline-grid h-6 w-6 place-items-center rounded-full border border-dashed border-slate-300" title="Unassigned">
            <span className="sr-only">Unassigned</span>
          </span>
        )}
      </div>
    </button>
  );
}
