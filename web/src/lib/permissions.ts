import type { Task } from './types';

/** Roles whose permissions include task:create / task:update. OBSERVER is read-only. */
const WRITE_ROLES = ['ADMIN', 'TEAM_LEAD', 'MEMBER'];

export interface Viewer {
  id: string;
  teamId: string | null;
  /** Role names, or null when they could not be loaded (the API stays the final judge). */
  roles: string[] | null;
}

/** Team of each known user, used for the team-lead rule. Unknown users are treated optimistically. */
export type TeamLookup = (userId: string) => string | null | undefined;

const hasRole = (viewer: Viewer, role: string) => viewer.roles?.includes(role) ?? false;

export function canWrite(viewer: Viewer): boolean {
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
  if (hasRole(viewer, 'ADMIN')) return true;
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

/** Only the creator or an ADMIN can delete a task. */
export function canDeleteTask(task: Pick<Task, 'creatorId'>, viewer: Viewer): boolean {
  if (!canWrite(viewer)) return false;
  return task.creatorId === viewer.id || hasRole(viewer, 'ADMIN');
}
