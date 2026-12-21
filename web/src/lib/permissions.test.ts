import { describe, expect, it } from 'vitest';
import { canCreateTask, canDeleteTask, canEditTask, type Viewer } from './permissions';

const task = { creatorId: 'creator', assigneeId: 'assignee' };
const viewer = (id: string, roles: string[] | null, teamId: string | null = null): Viewer => ({ id, roles, teamId });

describe('canEditTask', () => {
  it('allows the creator and the assignee', () => {
    expect(canEditTask(task, viewer('creator', ['MEMBER']))).toBe(true);
    expect(canEditTask(task, viewer('assignee', ['MEMBER']))).toBe(true);
  });

  it('blocks an unrelated member', () => {
    expect(canEditTask(task, viewer('someone', ['MEMBER']))).toBe(false);
  });

  it('allows an admin on any task', () => {
    expect(canEditTask(task, viewer('admin', ['ADMIN']))).toBe(true);
  });

  it('allows a team lead only when the creator or assignee is on their team', () => {
    const teams: Record<string, string | null> = { creator: 'team-a', assignee: 'team-b' };
    const teamOf = (id: string) => teams[id];
    expect(canEditTask(task, viewer('lead', ['TEAM_LEAD'], 'team-b'), teamOf)).toBe(true);
    expect(canEditTask(task, viewer('lead', ['TEAM_LEAD'], 'team-c'), teamOf)).toBe(false);
  });

  it('does not treat a team lead without a team as a lead', () => {
    expect(canEditTask(task, viewer('lead', ['TEAM_LEAD'], null), () => null)).toBe(false);
  });

  it('leaves the decision to the API when a team is unknown', () => {
    expect(canEditTask(task, viewer('lead', ['TEAM_LEAD'], 'team-a'), () => undefined)).toBe(true);
  });

  it('keeps observers read-only, even on their own task', () => {
    expect(canEditTask(task, viewer('creator', ['OBSERVER']))).toBe(false);
  });

  it('falls back to ownership when roles could not be loaded', () => {
    expect(canEditTask(task, viewer('creator', null))).toBe(true);
    expect(canEditTask(task, viewer('someone', null))).toBe(false);
  });
});

describe('canDeleteTask', () => {
  it('allows only the creator or an admin', () => {
    expect(canDeleteTask(task, viewer('creator', ['MEMBER']))).toBe(true);
    expect(canDeleteTask(task, viewer('admin', ['ADMIN']))).toBe(true);
    expect(canDeleteTask(task, viewer('assignee', ['MEMBER']))).toBe(false);
    expect(canDeleteTask(task, viewer('lead', ['TEAM_LEAD'], 'team-a'))).toBe(false);
  });

  it('blocks observers', () => {
    expect(canDeleteTask(task, viewer('creator', ['OBSERVER']))).toBe(false);
  });
});

describe('canCreateTask', () => {
  it('is false for an observer and true for members', () => {
    expect(canCreateTask(viewer('x', ['OBSERVER']))).toBe(false);
    expect(canCreateTask(viewer('x', ['MEMBER']))).toBe(true);
  });
});
