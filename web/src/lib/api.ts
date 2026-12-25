import { config } from './config';
import type {
  ActivityEntry,
  ActivityPage,
  CreateTaskInput,
  Notification,
  NotificationList,
  RegisterInput,
  Role,
  Task,
  TaskList,
  UpdateTaskInput,
  User,
  Workflow,
  Workspace,
  WorkspaceMember,
  WorkspaceInvite,
  WorkspaceRole,
  CreatedInvite,
  InvitePreview,
} from './types';

export type ApiErrorKind =
  | 'network'
  | 'waking'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'rate_limited'
  | 'server'
  | 'unknown';

export class ApiError extends Error {
  readonly status: number;
  readonly kind: ApiErrorKind;
  /** Field-level messages from the API's validation pipe, if any. */
  readonly details: string[];

  constructor(status: number, kind: ApiErrorKind, message: string, details: string[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.kind = kind;
    this.details = details;
  }
}

/** Pull the message(s) out of a NestJS error body: { statusCode, message, error }. */
export function extractDetails(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) return message.filter((m): m is string => typeof m === 'string');
  if (typeof message === 'string' && message.trim()) return [message];
  return [];
}

/** Map an HTTP status (and optional error body) to an ApiError with a message fit for users. */
export function toApiError(status: number, body?: unknown): ApiError {
  const details = extractDetails(body);
  const first = details[0];

  switch (true) {
    case status === 0:
      return new ApiError(0, 'network', "Can't reach the server. Check your connection and try again.");
    case status === 400 || status === 422:
      return new ApiError(
        status,
        'validation',
        first ? `Please check your input: ${details.join('; ')}` : 'Some of the information you entered is not valid.',
        details,
      );
    case status === 401:
      return new ApiError(401, 'unauthorized', 'Your session has expired or your account is not set up. Please log in again.', details);
    case status === 403:
      return new ApiError(403, 'forbidden', first ?? "You don't have permission to do that.", details);
    case status === 404:
      return new ApiError(404, 'not_found', 'That item could not be found. It may have been deleted.', details);
    case status === 409:
      return new ApiError(
        409,
        'conflict',
        first && !/version/i.test(first) ? first : 'Someone else changed this in the meantime. Reload and try again.',
        details,
      );
    case status === 429:
      return new ApiError(429, 'rate_limited', 'Too many requests. Wait a minute and try again.', details);
    case status === 502 || status === 503 || status === 504:
      return new ApiError(status, 'waking', 'The server is waking up. This can take up to a minute on the free tier.', details);
    case status >= 500:
      return new ApiError(status, 'server', 'Something went wrong on the server. Please try again shortly.', details);
    default:
      return new ApiError(status, 'unknown', first ?? `Unexpected response (${status}).`, details);
  }
}

export type TokenGetter = () => Promise<string | null>;

export interface ApiClientOptions {
  baseUrl?: string;
  getToken?: TokenGetter;
  fetchImpl?: typeof fetch;
}

type Query = Record<string, string | number | boolean | undefined>;

export function createApiClient({ baseUrl = config.apiUrl, getToken, fetchImpl }: ApiClientOptions = {}) {
  const doFetch: typeof fetch = (...args) => (fetchImpl ?? globalThis.fetch)(...args);

  async function request<T>(method: string, path: string, opts: { body?: unknown; query?: Query; auth?: boolean } = {}): Promise<T> {
    const url = new URL(`${baseUrl}/api/v1${path}`);
    for (const [key, value] of Object.entries(opts.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.auth !== false && getToken) {
      const token = await getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await doFetch(url.toString(), {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      });
    } catch {
      throw toApiError(0);
    }

    const text = await response.text();
    let data: unknown = undefined;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) throw toApiError(response.status, data);
    return data as T;
  }

  return {
    register: (input: RegisterInput) => request<User>('POST', '/users/register', { body: input, auth: false }),
    me: () => request<User>('GET', '/users/me'),
    userRoles: (userId: string) => request<Role[]>('GET', `/users/${userId}/roles`),
    searchUsers: (query?: string) => request<User[]>('GET', '/users', { query: { query } }),

    listTasks: (query: Query = {}) => request<TaskList>('GET', '/tasks', { query: { page: 1, pageSize: 100, ...query } }),
    getTask: (id: string) => request<Task>('GET', `/tasks/${id}`),
    createTask: (input: CreateTaskInput) => request<Task>('POST', '/tasks', { body: input }),
    updateTask: (id: string, input: UpdateTaskInput) => request<Task>('PUT', `/tasks/${id}`, { body: input }),
    transitionTask: (id: string, toStateId: string, version: number, comment?: string) =>
      request<Task>('PATCH', `/tasks/${id}/transition`, { body: { toStateId, version, ...(comment ? { comment } : {}) } }),
    deleteTask: (id: string) => request<void>('DELETE', `/tasks/${id}`),

    listWorkflows: () => request<Workflow[]>('GET', '/workflows'),

    listWorkspaces: () => request<Workspace[]>('GET', '/workspaces'),
    createWorkspace: (name: string) => request<Workspace>('POST', '/workspaces', { body: { name } }),
    renameWorkspace: (id: string, name: string) => request<Workspace>('PATCH', `/workspaces/${id}`, { body: { name } }),
    deleteWorkspace: (id: string) => request<void>('DELETE', `/workspaces/${id}`),
    listMembers: (id: string) => request<WorkspaceMember[]>('GET', `/workspaces/${id}/members`),
    changeMemberRole: (id: string, userId: string, role: WorkspaceRole) =>
      request<unknown>('PATCH', `/workspaces/${id}/members/${userId}`, { body: { role } }),
    removeMember: (id: string, userId: string) => request<void>('DELETE', `/workspaces/${id}/members/${userId}`),
    listWorkspaceInvites: (id: string) => request<WorkspaceInvite[]>('GET', `/workspaces/${id}/invites`),
    taskHistory: (id: string) => request<ActivityEntry[]>('GET', `/tasks/${id}/history`),
    workspaceActivity: (id: string, query: { before?: string; since?: string; limit?: number } = {}) =>
      request<ActivityPage>('GET', `/workspaces/${id}/activity`, { query }),
    createInvite: (id: string, email: string, role: WorkspaceRole) =>
      request<CreatedInvite>('POST', `/workspaces/${id}/invites`, { body: { email, role } }),
    revokeInvite: (id: string, inviteId: string) => request<void>('DELETE', `/workspaces/${id}/invites/${inviteId}`),

    myInvites: () => request<WorkspaceInvite[]>('GET', '/invites'),
    previewInvite: (token: string) => request<InvitePreview>('POST', '/invites/preview', { body: { token } }),
    acceptInvite: (token: string) => request<Workspace>('POST', '/invites/accept', { body: { token } }),
    acceptInviteById: (inviteId: string) => request<Workspace>('POST', `/invites/${inviteId}/accept`),
    declineInvite: (inviteId: string) => request<void>('POST', `/invites/${inviteId}/decline`),

    listNotifications: () => request<NotificationList>('GET', '/notifications', { query: { limit: 50 } }),
    unreadCount: () => request<{ count: number }>('GET', '/notifications/unread/count'),
    markRead: (id: string) => request<Notification>('PUT', `/notifications/${id}/read`),
    markAllRead: () => request<unknown>('PUT', '/notifications/read-all'),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Ping the API's liveness endpoint. Resolves true when it answers 2xx.
 * The free hosting tier sleeps when idle, so the first call can take a while.
 */
export async function pingHealth(fetchImpl: typeof fetch = fetch, baseUrl = config.apiUrl, timeoutMs = 90_000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${baseUrl}/health`, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
