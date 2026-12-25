import { describe, expect, it } from 'vitest';
import { describeActivity, groupByDay, timeAgo } from './activity';
import type { ActivityEntry } from './types';

const entry = (over: Partial<ActivityEntry>): ActivityEntry => ({
  id: 'h1',
  type: 'updated',
  field: null,
  from: null,
  to: null,
  comment: null,
  actor: { id: 'u1', name: 'Alice' },
  at: '2026-12-25T10:00:00Z',
  task: { id: 't1', title: 'Fix login', deleted: false },
  ...over,
});

describe('describeActivity', () => {
  it('reads moves with friendly state names', () => {
    expect(describeActivity(entry({ type: 'moved', from: 'TODO', to: 'IN_PROGRESS' }))).toBe('moved it from Todo to In progress');
  });

  it('describes field changes in plain words', () => {
    expect(describeActivity(entry({ field: 'title', to: 'New name' }))).toBe('renamed it to “New name”');
    expect(describeActivity(entry({ field: 'assigneeId', to: 'Bob' }))).toBe('assigned it to Bob');
    expect(describeActivity(entry({ field: 'assigneeId', from: 'Bob', to: null }))).toBe('unassigned Bob');
    expect(describeActivity(entry({ field: 'priority', to: 'URGENT' }))).toBe('set the priority to Urgent');
    expect(describeActivity(entry({ field: 'dueDate', to: null }))).toBe('removed the due date');
    expect(describeActivity(entry({ field: 'description' }))).toBe('edited the description');
    expect(describeActivity(entry({ field: 'estimatedHours', to: 1 }))).toBe('estimated 1 hour');
    expect(describeActivity(entry({ type: 'created' }))).toBe('created the task');
    expect(describeActivity(entry({ type: 'deleted' }))).toBe('deleted the task');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-25T12:00:00Z');
  it('is relative for the last day', () => {
    expect(timeAgo('2026-12-25T11:59:30Z', now)).toBe('just now');
    expect(timeAgo('2026-12-25T11:55:00Z', now)).toBe('5 min ago');
    expect(timeAgo('2026-12-25T09:00:00Z', now)).toBe('3 h ago');
  });
});

describe('groupByDay', () => {
  it('labels today and yesterday and keeps order', () => {
    const now = new Date(2026, 11, 25, 15);
    const groups = groupByDay(
      [
        entry({ id: 'a', at: new Date(2026, 11, 25, 14).toISOString() }),
        entry({ id: 'b', at: new Date(2026, 11, 25, 9).toISOString() }),
        entry({ id: 'c', at: new Date(2026, 11, 24, 18).toISOString() }),
        entry({ id: 'd', at: new Date(2026, 11, 20, 18).toISOString() }),
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.entries.map((e) => e.id).join('')])).toEqual([
      ['Today', 'ab'],
      ['Yesterday', 'c'],
      [expect.stringContaining('20'), 'd'],
    ]);
  });
});
