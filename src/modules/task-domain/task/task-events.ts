/**
 * Domain events emitted by TaskService through the application EventEmitter.
 * The integration domain turns them into webhooks; the notification domain
 * turns them into in-app notifications.
 */
export enum TaskEventName {
  CREATED = 'task.created',
  UPDATED = 'task.updated',
  DELETED = 'task.deleted',
  ASSIGNED = 'task.assigned',
  COMPLETED = 'task.completed',
  STATE_CHANGED = 'task.state_changed',
}

export interface TaskEvent {
  taskId: string;
  workspaceId: string;
  title: string;
  creatorId: string;
  assigneeId: string | null;
  workflowId: string;
  currentStateId: string;
  priority: string;
  /** User who caused the event */
  actorId: string;
  details: Record<string, any>;
}

/** The authenticated caller, as TaskService needs it for access checks. */
export interface TaskActor {
  id: string;
  teamId?: string | null;
  isM2M?: boolean;
}
