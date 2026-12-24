import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TaskService } from './task.service';
import { Task } from '../task.entity';
import { TaskEventName } from '../task-events';

/**
 * Access rule, inside the task's workspace:
 * - non-members cannot see the task (404); viewers are read only
 * - workspace owners and admins (and platform admins) may do anything
 * - members, edit / transition: creator, assignee, or a TEAM_LEAD on the creator's or assignee's team
 * - members, delete: creator
 * - observers hold no task write permission, which PermissionsGuard enforces before the service runs
 */
describe('TaskService', () => {
  const CREATOR = 'creator-1';
  const ASSIGNEE = 'assignee-1';
  const OTHER = 'other-1';
  const LEAD = 'lead-1';
  const ADMIN = 'admin-1';
  const WS_ADMIN = 'ws-admin-1';
  const VIEWER = 'viewer-1';
  const OUTSIDER = 'outsider-1';
  const WS = 'ws-1';

  /** Roles in workspace ws-1; the platform admin acts as owner */
  const workspaceRoles: Record<string, string> = {
    [CREATOR]: 'MEMBER',
    [ASSIGNEE]: 'MEMBER',
    [OTHER]: 'MEMBER',
    [LEAD]: 'MEMBER',
    [ADMIN]: 'OWNER',
    [WS_ADMIN]: 'ADMIN',
    [VIEWER]: 'VIEWER',
    'inactive-1': 'MEMBER',
  };

  const users: Record<string, { id: string; teamId: string | null; isActive: boolean; deletedAt: Date | null }> = {
    [CREATOR]: { id: CREATOR, teamId: 'team-a', isActive: true, deletedAt: null },
    [ASSIGNEE]: { id: ASSIGNEE, teamId: 'team-b', isActive: true, deletedAt: null },
    [OTHER]: { id: OTHER, teamId: 'team-c', isActive: true, deletedAt: null },
    [VIEWER]: { id: VIEWER, teamId: null, isActive: true, deletedAt: null },
    [OUTSIDER]: { id: OUTSIDER, teamId: null, isActive: true, deletedAt: null },
    'inactive-1': { id: 'inactive-1', teamId: null, isActive: false, deletedAt: null },
  };

  let taskRepository: Record<string, jest.Mock>;
  let taskHistoryRepository: Record<string, jest.Mock>;
  let workflowStateRepository: { findOne: jest.Mock };
  let authorizationService: { isAdmin: jest.Mock; getUserRoleNames: jest.Mock };
  let userService: { getUserById: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let workspaceService: Record<string, jest.Mock>;
  let service: TaskService;
  let task: Task;

  beforeEach(() => {
    task = {
      id: 'task-1',
      workspaceId: WS,
      title: 'Ship it',
      creatorId: CREATOR,
      assigneeId: ASSIGNEE,
      workflowId: 'wf-1',
      currentStateId: 'state-1',
      priority: 'MEDIUM',
      version: 1,
      completedAt: null,
    } as unknown as Task;

    taskRepository = {
      findOne: jest.fn().mockImplementation(() => Promise.resolve(task)),
      save: jest.fn().mockImplementation((t) => Promise.resolve({ ...t, version: t.version + 1 })),
      softDelete: jest.fn().mockResolvedValue(undefined),
    };
    workflowStateRepository = { findOne: jest.fn() };
    taskHistoryRepository = {
      create: jest.fn().mockImplementation((h) => h),
      save: jest.fn().mockResolvedValue(undefined),
    };
    authorizationService = {
      isAdmin: jest.fn().mockImplementation((id) => Promise.resolve(id === ADMIN)),
      getUserRoleNames: jest.fn().mockImplementation((id) => Promise.resolve(id === LEAD ? ['TEAM_LEAD'] : ['MEMBER'])),
    };
    userService = {
      getUserById: jest.fn().mockImplementation((id) =>
        users[id] ? Promise.resolve(users[id]) : Promise.reject(new NotFoundException()),
      ),
    };
    eventEmitter = { emit: jest.fn() };
    const roleOf = (id: string) => workspaceRoles[id] ?? null;
    workspaceService = {
      effectiveRole: jest.fn().mockImplementation((_ws, actor) => Promise.resolve(roleOf(actor.id))),
      requireRole: jest.fn().mockImplementation((_ws, actor) =>
        roleOf(actor.id) ? Promise.resolve(roleOf(actor.id)) : Promise.reject(new NotFoundException()),
      ),
      defaultWorkspaceFor: jest.fn().mockResolvedValue(WS),
      membersWithRoles: jest.fn().mockImplementation((_ws, ids: string[]) =>
        Promise.resolve(new Map(ids.filter(roleOf).map((id) => [id, roleOf(id)]))),
      ),
      isPlatformAdmin: jest.fn().mockImplementation((actor) => Promise.resolve(actor.id === ADMIN)),
      memberWorkspaceIds: jest.fn().mockResolvedValue([WS]),
    };

    service = new TaskService(
      taskRepository as any,
      {} as any,
      workflowStateRepository as any,
      {} as any,
      taskHistoryRepository as any,
      authorizationService as any,
      userService as any,
      workspaceService as any,
      eventEmitter as any,
    );
  });

  describe('assertCanModify (edit)', () => {
    it.each([
      ['the creator', { id: CREATOR }],
      ['the assignee', { id: ASSIGNEE }],
      ['a platform admin', { id: ADMIN }],
      ['a workspace admin', { id: WS_ADMIN }],
      ["a team lead on the creator's team", { id: LEAD, teamId: 'team-a' }],
      ["a team lead on the assignee's team", { id: LEAD, teamId: 'team-b' }],
      ['a machine-to-machine client', { id: 'm2m', isM2M: true }],
    ])('allows %s', async (_label, actor) => {
      await expect(service.assertCanModify(task, actor, 'edit')).resolves.toBeUndefined();
    });

    it.each([
      ['an unrelated member', { id: OTHER, teamId: 'team-a' }],
      ['a team lead on an unrelated team', { id: LEAD, teamId: 'team-z' }],
      ['a team lead with no team', { id: LEAD, teamId: null }],
      ['a workspace viewer', { id: VIEWER }],
    ])('refuses %s', async (_label, actor) => {
      await expect(service.assertCanModify(task, actor, 'edit')).rejects.toThrow(ForbiddenException);
    });

    it('reports the task as missing to someone outside the workspace', async () => {
      await expect(service.assertCanModify(task, { id: OUTSIDER }, 'edit')).rejects.toThrow(NotFoundException);
    });
  });

  describe('assertCanModify (delete)', () => {
    it.each([
      ['the creator', { id: CREATOR }],
      ['a platform admin', { id: ADMIN }],
      ['a workspace admin', { id: WS_ADMIN }],
    ])('allows %s', async (_label, actor) => {
      await expect(service.assertCanModify(task, actor, 'delete')).resolves.toBeUndefined();
    });

    it.each([
      ['the assignee', { id: ASSIGNEE }],
      ["a team lead on the creator's team", { id: LEAD, teamId: 'team-a' }],
      ['an unrelated member', { id: OTHER }],
    ])('refuses %s', async (_label, actor) => {
      await expect(service.assertCanModify(task, actor, 'delete')).rejects.toThrow(
        'Only the creator or an admin can delete this task',
      );
    });
  });

  describe('create', () => {
    beforeEach(() => {
      taskRepository.create = jest.fn().mockImplementation((t) => t);
      taskRepository.save = jest.fn().mockImplementation((t) => Promise.resolve({ ...t, id: 'task-new' }));
    });

    it('starts a task on a chosen workflow in that workflow initial state', async () => {
      workflowStateRepository.findOne.mockImplementation(({ where }) =>
        Promise.resolve(where.isInitial ? { id: 'open-1', workflowId: 'wf-2' } : { id: where.id, workflowId: 'wf-2' }),
      );

      const created = await service.create({ title: 'Custom flow', workflowId: 'wf-2' } as any, { id: CREATOR });

      expect(workflowStateRepository.findOne).toHaveBeenCalledWith({ where: { workflowId: 'wf-2', isInitial: true } });
      expect(created).toMatchObject({ workflowId: 'wf-2', currentStateId: 'open-1', workspaceId: WS });
      expect(workspaceService.defaultWorkspaceFor).toHaveBeenCalled();
    });

    it('refuses a viewer', async () => {
      await expect(
        service.create({ title: 'x', workflowId: 'wf-2', workspaceId: WS } as any, { id: VIEWER }),
      ).rejects.toThrow('Viewers cannot create tasks');
      expect(taskRepository.save).not.toHaveBeenCalled();
    });

    it('refuses an assignee who is not in the workspace', async () => {
      workflowStateRepository.findOne.mockResolvedValue({ id: 'open-1', workflowId: 'wf-2' });
      await expect(
        service.create({ title: 'x', workflowId: 'wf-2', assigneeId: OUTSIDER } as any, { id: CREATOR }),
      ).rejects.toThrow('must be a member of this workspace');
    });

    it('rejects a workflow without an initial state before saving', async () => {
      workflowStateRepository.findOne.mockResolvedValue(null);

      await expect(service.create({ title: 'x', workflowId: 'missing' } as any, { id: CREATOR })).rejects.toThrow(
        BadRequestException,
      );
      expect(taskRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('refuses an unrelated member before changing anything', async () => {
      await expect(service.update('task-1', { title: 'Mine now', version: 1 } as any, { id: OTHER })).rejects.toThrow(
        ForbiddenException,
      );
      expect(taskRepository.save).not.toHaveBeenCalled();
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('rejects an assignee that does not exist', async () => {
      await expect(
        service.update('task-1', { assigneeId: 'ghost', version: 1 } as any, { id: CREATOR }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a viewer as assignee', async () => {
      await expect(
        service.update('task-1', { assigneeId: VIEWER, version: 1 } as any, { id: CREATOR }),
      ).rejects.toThrow('must be a member of this workspace');
    });

    it('rejects an inactive assignee', async () => {
      await expect(
        service.update('task-1', { assigneeId: 'inactive-1', version: 1 } as any, { id: CREATOR }),
      ).rejects.toThrow('does not exist or is not active');
    });

    it('emits updated and assigned events when the assignee changes', async () => {
      await service.update('task-1', { assigneeId: OTHER, version: 1 } as any, { id: CREATOR });

      const names = eventEmitter.emit.mock.calls.map(([name]) => name);
      expect(names).toEqual([TaskEventName.UPDATED, TaskEventName.ASSIGNED]);
      expect(eventEmitter.emit.mock.calls[1][1]).toMatchObject({ taskId: 'task-1', assigneeId: OTHER, actorId: CREATOR });
    });
  });

  describe('remove', () => {
    it('lets the creator delete and emits task.deleted', async () => {
      await service.remove('task-1', { id: CREATOR });

      expect(taskRepository.softDelete).toHaveBeenCalledWith('task-1');
      expect(eventEmitter.emit).toHaveBeenCalledWith(TaskEventName.DELETED, expect.objectContaining({ taskId: 'task-1' }));
    });

    it('refuses the assignee', async () => {
      await expect(service.remove('task-1', { id: ASSIGNEE })).rejects.toThrow(ForbiddenException);
      expect(taskRepository.softDelete).not.toHaveBeenCalled();
    });
  });
});
