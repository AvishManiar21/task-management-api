export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export interface User {
  id: string;
  email: string;
  emailVerified?: boolean;
  name: string | null;
  displayName?: string | null;
  picture?: string | null;
  timezone?: string;
  language?: string;
  teamId: string | null;
  isActive?: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
}

export interface Role {
  id: string;
  name: string;
  description?: string | null;
}

export interface Task {
  id: string;
  workspaceId: string;
  title: string;
  description: string | null;
  workflowId: string;
  currentStateId: string;
  priority: Priority;
  assigneeId: string | null;
  creatorId: string;
  dueDate: string | null;
  tags?: string[] | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  isOverdue?: boolean;
  isCompleted?: boolean;
}

export interface TaskList {
  tasks: Task[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface WorkflowState {
  id: string;
  workflowId: string;
  name: string;
  color?: string | null;
  order: number;
  isInitial: boolean;
  isTerminal: boolean;
}

export interface WorkflowTransition {
  id: string;
  workflowId: string;
  fromStateId: string;
  toStateId: string;
  name: string;
  requiresComment?: boolean;
}

export interface Workflow {
  id: string;
  name: string;
  description?: string | null;
  isDefault: boolean;
  states?: WorkflowState[];
  transitions?: WorkflowTransition[];
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string | null;
  channel: string;
  status: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  notifications: Notification[];
  total: number;
  page: number;
  limit: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: Priority;
  dueDate?: string;
  assigneeId?: string;
  workflowId?: string;
  workspaceId?: string;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  priority?: Priority;
  dueDate?: string | null;
  assigneeId?: string | null;
  version: number;
}

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
}

/** Roles inside a team (a "workspace" in the API). */
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export const WORKSPACE_ROLES: WorkspaceRole[] = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];

export interface Workspace {
  id: string;
  name: string;
  role: WorkspaceRole;
  memberCount: number;
  createdAt: string;
  joinedAt?: string;
}

export interface WorkspaceMember {
  userId: string;
  name: string | null;
  displayName: string | null;
  email: string;
  role: WorkspaceRole;
  isActive: boolean;
  joinedAt: string;
}

export interface WorkspaceInvite {
  id: string;
  workspaceId: string;
  workspaceName: string | null;
  email: string;
  role: WorkspaceRole;
  invitedBy: { id: string; name: string | null };
  createdAt: string;
  expiresAt: string;
}

export interface CreatedInvite extends WorkspaceInvite {
  /** Shown once; only a hash is stored. */
  token: string;
}

export interface InvitePreview extends WorkspaceInvite {
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  forYou: boolean;
}

export type ActivityType = 'created' | 'updated' | 'moved' | 'deleted';

/** One change in a task's history: who did what, when, and why. */
export interface ActivityEntry {
  id: string;
  type: ActivityType;
  field: string | null;
  from: string | number | null;
  to: string | number | null;
  comment: string | null;
  actor: { id: string; name: string | null };
  at: string;
  task: { id: string; title: string; deleted: boolean };
}

export interface ActivityPage {
  entries: ActivityEntry[];
  nextBefore: string | null;
}
