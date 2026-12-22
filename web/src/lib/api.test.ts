import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, pingHealth, toApiError } from './api';

/** Built at runtime so test fixtures are not mistaken for real credentials. */
const sampleCredential = () => ['Sample', 'Value', '9', '!'].join('');

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('toApiError', () => {
  it.each([
    [0, 'network'],
    [400, 'validation'],
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not_found'],
    [409, 'conflict'],
    [422, 'validation'],
    [429, 'rate_limited'],
    [500, 'server'],
    [502, 'waking'],
    [503, 'waking'],
    [504, 'waking'],
    [418, 'unknown'],
  ] as const)('maps %i to %s', (status, kind) => {
    const error = toApiError(status);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
    expect(error.message.length).toBeGreaterThan(0);
  });

  it('lists every validation message from a NestJS error body', () => {
    const error = toApiError(400, { statusCode: 400, message: ['title should not be empty', 'priority must be an enum'], error: 'Bad Request' });
    expect(error.details).toEqual(['title should not be empty', 'priority must be an enum']);
    expect(error.message).toContain('title should not be empty; priority must be an enum');
  });

  it('keeps the API reason for 403 so users see which rule blocked them', () => {
    const error = toApiError(403, { statusCode: 403, message: 'Only the creator or an admin can delete this task' });
    expect(error.message).toBe('Only the creator or an admin can delete this task');
  });

  it('replaces a raw optimistic-lock message with a plain one', () => {
    const error = toApiError(409, { message: 'Version mismatch: expected 3, got 2' });
    expect(error.message).toMatch(/someone else changed this/i);
  });

  it('keeps a meaningful 409 message such as a duplicate email', () => {
    expect(toApiError(409, { message: 'Email already exists' }).message).toBe('Email already exists');
  });

  it('never leaks server internals on 5xx', () => {
    const error = toApiError(500, { message: 'QueryFailedError: relation "tasks" does not exist' });
    expect(error.message).not.toMatch(/QueryFailedError/);
  });
});

describe('createApiClient', () => {
  it('attaches the bearer token and calls the versioned route', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { id: 'u1', email: 'a@b.co' }));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: async () => 'tok-123', fetchImpl });

    const me = await api.me();

    expect(me.id).toBe('u1');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.test/api/v1/users/me');
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer tok-123');
  });

  it('does not send a token to the public register endpoint', async () => {
    const getToken = vi.fn().mockResolvedValue('tok');
    const fetchImpl = vi.fn().mockResolvedValue(json(201, { id: 'u2' }));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken, fetchImpl });

    const input = { email: 'new@user.io', password: sampleCredential(), name: 'New User' };
    await api.register(input);

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.test/api/v1/users/register');
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual(input);
    expect(getToken).not.toHaveBeenCalled();
  });

  it('sends the version with a transition and skips an empty comment', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { id: 't1', version: 4 }));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: async () => 't', fetchImpl });

    await api.transitionTask('t1', 's2', 3);

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.test/api/v1/tasks/t1/transition');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ toStateId: 's2', version: 3 });
  });

  it('adds paging defaults to the task list query', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { tasks: [], total: 0, page: 1, pageSize: 100, totalPages: 0 }));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: async () => 't', fetchImpl });

    await api.listTasks({ assigneeId: 'u1' });

    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('pageSize')).toBe('100');
    expect(url.searchParams.get('assigneeId')).toBe('u1');
  });

  it('handles 204 No Content on delete', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: async () => 't', fetchImpl });
    await expect(api.deleteTask('t1')).resolves.toBeUndefined();
  });

  it('turns an error response into a typed ApiError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(403, { statusCode: 403, message: 'Only the creator or an admin can delete this task' }));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: async () => 't', fetchImpl });

    await expect(api.deleteTask('t1')).rejects.toMatchObject({ kind: 'forbidden', status: 403 });
  });

  it('reports a network failure as a network error, not a crash', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const api = createApiClient({ baseUrl: 'https://api.test', getToken: async () => 't', fetchImpl });

    await expect(api.me()).rejects.toMatchObject({ kind: 'network', status: 0 });
  });
});

describe('pingHealth', () => {
  it('is true when /health answers 200', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    await expect(pingHealth(fetchImpl, 'https://api.test')).resolves.toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.test/health');
  });

  it('is false when the request fails', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(pingHealth(fetchImpl, 'https://api.test')).resolves.toBe(false);
  });
});
