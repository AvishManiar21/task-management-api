import { NotFoundException } from '@nestjs/common';
import { TaskActivityService } from './task-activity.service';
import { ChangeType } from '../enums/change-type.enum';

describe('TaskActivityService', () => {
  const row = (over: Record<string, unknown>) => ({
    id: 'h1',
    task_id: 't1',
    change_type: ChangeType.UPDATE,
    field_name: null,
    old_value: null,
    new_value: null,
    changed_by: 'alice',
    changed_at: new Date('2026-12-25T10:00:00Z'),
    metadata: null,
    title: 'Fix login',
    deleted_at: null,
    ...over,
  });

  let rows: Array<ReturnType<typeof row>>;
  let historyRepo: { query: jest.Mock };
  let taskService: { findOneForActor: jest.Mock };
  let workspaceService: { requireRole: jest.Mock };
  let service: TaskActivityService;

  beforeEach(() => {
    rows = [];
    historyRepo = { query: jest.fn(async () => rows) };
    const stateRepo = {
      find: jest.fn(async () => [
        { id: 's-todo', name: 'TODO' },
        { id: 's-done', name: 'DONE' },
      ]),
    };
    const userRepo = {
      find: jest.fn(async () => [
        { id: 'alice', name: 'Alice', displayName: null },
        { id: 'bob', name: 'Bob B', displayName: 'Bob' },
      ]),
    };
    taskService = { findOneForActor: jest.fn(async () => ({})) };
    workspaceService = { requireRole: jest.fn(async () => 'VIEWER') };
    service = new TaskActivityService(
      historyRepo as never,
      stateRepo as never,
      userRepo as never,
      taskService as never,
      workspaceService as never,
    );
  });

  it('turns ids into names and keeps the reason for a move', async () => {
    rows = [
      row({
        change_type: ChangeType.TRANSITION,
        field_name: 'currentStateId',
        old_value: { value: 's-todo' },
        new_value: { value: 's-done' },
        metadata: { comment: '  shipped  ' },
      }),
      row({ id: 'h2', field_name: 'assigneeId', old_value: null, new_value: { value: 'bob' }, changed_by: 'bob' }),
      row({ id: 'h3', field_name: 'title', old_value: { value: 'Old' }, new_value: { value: 'New' } }),
      row({ id: 'h4', change_type: ChangeType.CREATE, new_value: { value: { secret: 'snapshot' } } }),
    ];
    const entries = await service.forTask('t1', { id: 'alice' });

    expect(entries[0]).toMatchObject({ type: 'moved', field: null, from: 'TODO', to: 'DONE', comment: 'shipped', actor: { name: 'Alice' } });
    expect(entries[1]).toMatchObject({ type: 'updated', field: 'assigneeId', from: null, to: 'Bob', actor: { name: 'Bob' } });
    expect(entries[2]).toMatchObject({ from: 'Old', to: 'New' });
    expect(entries[3]).toMatchObject({ type: 'created', from: null, to: null });
    expect(JSON.stringify(entries)).not.toContain('snapshot');
  });

  it('hides the values of long fields and names unknown actors as null', async () => {
    rows = [row({ field_name: 'description', old_value: { value: 'a' }, new_value: { value: 'b' }, changed_by: 'ghost' })];
    const [entry] = await service.forTask('t1', { id: 'alice' });
    expect(entry).toMatchObject({ field: 'description', from: null, to: null, actor: { id: 'ghost', name: null } });
  });

  it('checks access to the task first', async () => {
    taskService.findOneForActor.mockRejectedValue(new NotFoundException());
    await expect(service.forTask('t1', { id: 'stranger' })).rejects.toThrow(NotFoundException);
    expect(historyRepo.query).not.toHaveBeenCalled();
  });

  it('pages a team feed and returns where the next page starts', async () => {
    rows = [
      row({ id: 'a', changed_at: new Date('2026-12-25T10:00:03Z') }),
      row({ id: 'b', changed_at: new Date('2026-12-25T10:00:02Z') }),
      row({ id: 'c', changed_at: new Date('2026-12-25T10:00:01Z') }),
    ];
    const page = await service.forWorkspace('ws', { id: 'alice' }, { limit: 2 });
    expect(workspaceService.requireRole).toHaveBeenCalledWith('ws', { id: 'alice' }, 'VIEWER');
    expect(page.entries.map((e) => e.id)).toEqual(['a', 'b']);
    expect(page.nextBefore).toBe('2026-12-25T10:00:02.000Z');
    expect(historyRepo.query.mock.calls[0][1]).toEqual(['ws', null, null, 3]);

    rows = rows.slice(0, 1);
    const last = await service.forWorkspace('ws', { id: 'alice' });
    expect(last.nextBefore).toBeNull();
  });
});
