import { describe, expect, it } from 'vitest';
import {
  assignableRoles,
  canCreateTask,
  canDeleteTask,
  canEditTask,
  canRemoveMember,
  invitableRoles,
  type Viewer,
} from './permissions';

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

describe('team roles on tasks', () => {
  const inTeam = (id: string, workspaceRole: Viewer['workspaceRole']): Viewer => ({ id, roles: ['MEMBER'], teamId: null, workspaceRole });

  it('lets team owners and admins change and delete any task', () => {
    for (const role of ['OWNER', 'ADMIN'] as const) {
      expect(canEditTask(task, inTeam('someone', role))).toBe(true);
      expect(canDeleteTask(task, inTeam('someone', role))).toBe(true);
    }
  });

  it('keeps members to their own tasks', () => {
    expect(canEditTask(task, inTeam('someone', 'MEMBER'))).toBe(false);
    expect(canEditTask(task, inTeam('assignee', 'MEMBER'))).toBe(true);
    expect(canDeleteTask(task, inTeam('assignee', 'MEMBER'))).toBe(false);
  });

  it('makes viewers and non-members read-only, even as creator', () => {
    expect(canCreateTask(inTeam('creator', 'VIEWER'))).toBe(false);
    expect(canEditTask(task, inTeam('creator', 'VIEWER'))).toBe(false);
    expect(canCreateTask(inTeam('creator', null))).toBe(false);
  });
});

describe('team management', () => {
  const one = { self: false, ownerCount: 1 };
  const two = { self: false, ownerCount: 2 };

  it('only lets owners invite owners', () => {
    expect(invitableRoles('OWNER')).toContain('OWNER');
    expect(invitableRoles('ADMIN')).toEqual(['ADMIN', 'MEMBER', 'VIEWER']);
    expect(invitableRoles('MEMBER')).toEqual([]);
  });

  it('keeps owner changes and demoting other admins to owners', () => {
    expect(assignableRoles('ADMIN', 'MEMBER', one)).toEqual(['ADMIN', 'MEMBER', 'VIEWER']);
    expect(assignableRoles('ADMIN', 'ADMIN', one)).toEqual([]);
    expect(assignableRoles('ADMIN', 'ADMIN', { ...one, self: true })).toEqual(['ADMIN', 'MEMBER', 'VIEWER']);
    expect(assignableRoles('ADMIN', 'OWNER', two)).toEqual([]);
    expect(assignableRoles('OWNER', 'ADMIN', one)).toContain('OWNER');
    expect(assignableRoles('MEMBER', 'VIEWER', one)).toEqual([]);
  });

  it('never demotes or removes the last owner', () => {
    expect(assignableRoles('OWNER', 'OWNER', { self: true, ownerCount: 1 })).toEqual([]);
    expect(canRemoveMember('OWNER', 'OWNER', { self: true, ownerCount: 1 })).toBe(false);
    expect(canRemoveMember('OWNER', 'OWNER', { self: true, ownerCount: 2 })).toBe(true);
  });

  it('lets anyone leave, admins remove members, and only owners remove admins', () => {
    expect(canRemoveMember('VIEWER', 'VIEWER', { self: true, ownerCount: 1 })).toBe(true);
    expect(canRemoveMember('ADMIN', 'MEMBER', one)).toBe(true);
    expect(canRemoveMember('ADMIN', 'ADMIN', one)).toBe(false);
    expect(canRemoveMember('OWNER', 'ADMIN', one)).toBe(true);
    expect(canRemoveMember('MEMBER', 'VIEWER', one)).toBe(false);
  });
});
