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
