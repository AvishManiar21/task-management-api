import type { ActivityEntry } from './types';

const stateLabel = (name: string | number | null) => {
  if (name === null) return 'an unknown state';
  const words = String(name).replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const quoted = (value: string | number | null) => `“${value ?? ''}”`;

function dueLabel(value: string | number | null): string {
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const hours = (value: string | number | null) => `${value} ${Number(value) === 1 ? 'hour' : 'hours'}`;

/**
 * What the change did, without the person who did it: "moved it from To do
 * to In progress". The list puts the person's name in front.
 */
export function describeActivity(entry: ActivityEntry): string {
  const { from, to } = entry;
  switch (entry.type) {
    case 'created':
      return 'created the task';
    case 'deleted':
      return 'deleted the task';
    case 'moved':
      return `moved it from ${stateLabel(from)} to ${stateLabel(to)}`;
    case 'updated':
      switch (entry.field) {
        case 'title':
          return `renamed it to ${quoted(to)}`;
        case 'assigneeId':
          if (to === null) return from === null ? 'unassigned it' : `unassigned ${from}`;
          return `assigned it to ${to}`;
        case 'priority':
          return `set the priority to ${stateLabel(to)}`;
        case 'dueDate':
          return to === null ? 'removed the due date' : `set the due date to ${dueLabel(to)}`;
        case 'description':
          return 'edited the description';
        case 'estimatedHours':
          return to === null ? 'removed the estimate' : `estimated ${hours(to)}`;
        case 'actualHours':
          return to === null ? 'cleared the time spent' : `logged ${hours(to)} spent`;
        case 'tags':
          return 'changed the tags';
        case 'recurrencePattern':
          return 'changed how it repeats';
        default:
          return `changed ${entry.field ?? 'the task'}`;
      }
  }
}

export const actorName = (entry: ActivityEntry) => entry.actor.name ?? 'A connected app';

/** "just now", "5 min ago", "3 h ago", then the date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return then.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Groups entries (newest first) under "Today", "Yesterday" or a date. */
export function groupByDay(entries: ActivityEntry[], now: Date = new Date()): Array<{ label: string; entries: ActivityEntry[] }> {
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: Array<{ key: string; label: string; entries: ActivityEntry[] }> = [];
  for (const entry of entries) {
    const at = new Date(entry.at);
    const key = dayKey(at);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label =
        key === today
          ? 'Today'
          : key === yesterday
            ? 'Yesterday'
            : at.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
      group = { key, label, entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }
  return groups.map(({ label, entries: list }) => ({ label, entries: list }));
}
