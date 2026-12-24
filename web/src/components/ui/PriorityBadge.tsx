import type { Priority } from '@/lib/types';

/** Signal strength: one to four filled bars. */
const level: Record<Priority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, URGENT: 4 };
const tone: Record<Priority, string> = {
  LOW: 'text-slate-500',
  MEDIUM: 'text-slate-700',
  HIGH: 'text-amber-700',
  URGENT: 'text-brand-600',
};

export const priorityLabel = (priority: Priority) => priority.charAt(0) + priority.slice(1).toLowerCase();

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wide ${tone[priority] ?? tone.MEDIUM}`}>
      <span className="flex items-end gap-px" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span key={bar} className={`w-[3px] rounded-[1px] ${bar <= (level[priority] ?? 2) ? 'bg-current' : 'bg-slate-300'}`} style={{ height: `${3 + bar * 2}px` }} />
        ))}
      </span>
      {priorityLabel(priority)}
    </span>
  );
}
