import type { Priority } from '@/lib/types';

const styles: Record<Priority, string> = {
  LOW: 'bg-slate-100 text-slate-700 ring-slate-200',
  MEDIUM: 'bg-sky-50 text-sky-700 ring-sky-200',
  HIGH: 'bg-amber-50 text-amber-800 ring-amber-200',
  URGENT: 'bg-red-50 text-red-700 ring-red-200',
};

export const priorityLabel = (priority: Priority) => priority.charAt(0) + priority.slice(1).toLowerCase();

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[priority] ?? styles.MEDIUM}`}>
      {priorityLabel(priority)}
    </span>
  );
}
