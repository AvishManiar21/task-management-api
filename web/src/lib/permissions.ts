import type { Task, WorkspaceRole } from './types';

/** Roles whose permissions include task:create / task:update. OBSERVER is read-only. */
const WRITE_ROLES = ['ADMIN', 'TEAM_LEAD', 'MEMBER'];

export interface Viewer {
  id: string;
  teamId: string | null;
  /** Role names, or null when they could not be loaded (the API stays the final judge). */
  roles: string[] | null;
  /** Role in the team being shown; undefined when no team is involved. */
  workspaceRole?: WorkspaceRole | null;
}

/** Team of each known user, used for the team-lead rule. Unknown users are treated optimistically. */
export type TeamLookup = (userId: string) => string | null | undefined;

const hasRole = (viewer: Viewer, role: string) => viewer.roles?.includes(role) ?? false;

const RANK: Record<WorkspaceRole, number> = { OWNER: 4, ADMIN: 3, MEMBER: 2, VIEWER: 1 };

export const atLeast = (role: WorkspaceRole | null | undefined, minimum: WorkspaceRole) => !!role && RANK[role] >= RANK[minimum];

/** Platform admins, or owners and admins of the team, may change any task in it. */
const managesTasks = (viewer: Viewer) => hasRole(viewer, 'ADMIN') || atLeast(viewer.workspaceRole, 'ADMIN');

export function canWrite(viewer: Viewer): boolean {
  if (viewer.workspaceRole === 'VIEWER' || viewer.workspaceRole === null) return false;
  if (viewer.roles === null) return true;
  return viewer.roles.some((role) => WRITE_ROLES.includes(role));
}

export const canCreateTask = canWrite;

/**
 * Mirrors the API's access rule for editing and transitioning a task:
 * creator, assignee, a TEAM_LEAD on the creator's or assignee's team, or an ADMIN.
 */
export function canEditTask(task: Pick<Task, 'creatorId' | 'assigneeId'>, viewer: Viewer, teamOf?: TeamLookup): boolean {
  if (!canWrite(viewer)) return false;
  if (managesTasks(viewer)) return true;
  if (task.creatorId === viewer.id) return true;
  if (task.assigneeId && task.assigneeId === viewer.id) return true;

  if (hasRole(viewer, 'TEAM_LEAD') && viewer.teamId) {
    const involved = [task.creatorId, task.assigneeId].filter((id): id is string => !!id);
    return involved.some((userId) => {
      const team = teamOf?.(userId);
      // undefined = we don't know this user's team; let the API decide.
      return team === undefined || team === viewer.teamId;
    });
  }
  return false;
}

/** Only the creator, or an owner or admin of the team, can delete a task. */
export function canDeleteTask(task: Pick<Task, 'creatorId'>, viewer: Viewer): boolean {
  if (!canWrite(viewer)) return false;
  return task.creatorId === viewer.id || managesTasks(viewer);
}

// ----------------------------------------------------------------------------
// Team management. Mirrors WorkspaceService in the API; the API stays the judge.
// ----------------------------------------------------------------------------

/** Owners and admins invite people and see pending invites. */
export const canManageTeam = (role: WorkspaceRole | null | undefined) => atLeast(role, 'ADMIN');

/** Roles `actor` may hand out in an invite. Only owners invite owners. */
export function invitableRoles(actor: WorkspaceRole | null | undefined): WorkspaceRole[] {
  if (actor === 'OWNER') return ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];
  if (actor === 'ADMIN') return ['ADMIN', 'MEMBER', 'VIEWER'];
  return [];
}

/**
 * Roles `actor` may give `target`, including the current one. Empty means the
 * control should be read-only. Owner changes and demoting another admin are
 * for owners; an admin may step down; the last owner may not be demoted.
 */
export function assignableRoles(
  actor: WorkspaceRole | null | undefined,
  target: WorkspaceRole,
  opts: { self: boolean; ownerCount: number },
): WorkspaceRole[] {
  if (!canManageTeam(actor)) return [];
  if (target === 'OWNER' && opts.ownerCount <= 1) return [];
  if (actor === 'OWNER') return ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];
  // actor is ADMIN
  if (target === 'OWNER') return [];
  if (target === 'ADMIN' && !opts.self) return [];
  return ['ADMIN', 'MEMBER', 'VIEWER'];
}

/** Whether `actor` may remove `target` (or leave, when it is themselves). */
export function canRemoveMember(
  actor: WorkspaceRole | null | undefined,
  target: WorkspaceRole,
  opts: { self: boolean; ownerCount: number },
): boolean {
  if (target === 'OWNER' && opts.ownerCount <= 1) return false;
  if (opts.self) return !!actor;
  if (!canManageTeam(actor)) return false;
  return actor === 'OWNER' || !atLeast(target, 'ADMIN');
}

export const ROLE_LABEL: Record<WorkspaceRole, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  VIEWER: 'Viewer',
};

/** "an Owner", "a Member" */
export const withArticle = (role: WorkspaceRole) => `${/^[AEIOU]/.test(ROLE_LABEL[role]) ? 'an' : 'a'} ${ROLE_LABEL[role]}`;

/** Plain-English summary of each role, shown on the team page. */
export const ROLE_SUMMARY: Record<WorkspaceRole, string> = {
  OWNER: 'Everything an admin can do, plus managing admins and owners, and deleting the team.',
  ADMIN: 'Invites people, manages members and viewers, and can change or delete any task.',
  MEMBER: 'Creates tasks, and changes the ones they created or are assigned.',
  VIEWER: 'Sees every task and its history. Changes nothing. Good for clients.',
};
