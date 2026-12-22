import { formatDate } from '@/lib/dates';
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
    <span className={`inline-grid shrink-0 place-items-center rounded-full bg-brand-100 font-semibold text-brand-700 ${size}`} title={label} aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function TaskCard({ task, assignee, onOpen }: { task: Task; assignee?: User; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group w-full rounded-xl bg-white p-3.5 text-left shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-brand-200"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-sm font-medium text-slate-900 group-hover:text-brand-700">{task.title}</span>
        <PriorityBadge priority={task.priority} />
      </div>
      {task.description && <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">{task.description}</p>}
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
        {task.dueDate ? (
          <span className={task.isOverdue ? 'font-medium text-red-600' : ''}>
            {task.isOverdue ? 'Overdue · ' : 'Due '}
            {formatDate(task.dueDate)}
          </span>
        ) : (
          <span>No due date</span>
        )}
        {task.assigneeId ? (
          <span className="flex items-center gap-1.5">
            <Avatar user={assignee} />
            <span className="sr-only">Assigned to {assignee?.name || assignee?.email || 'someone'}</span>
          </span>
        ) : (
          <span className="text-slate-400">Unassigned</span>
        )}
      </div>
    </button>
  );
}
