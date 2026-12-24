import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkspaceService } from './workspace.service';
import { WorkspaceInvite } from './workspace-invite.entity';
import { WorkspaceRole, roleAtLeast } from './workspace-role.enum';

/**
 * Role rules for workspaces. The full flows (invites by link, scoping of
 * tasks, webhooks and users) are covered in test/workspaces.e2e-spec.ts.
 */
describe('WorkspaceService', () => {
  const WS = 'ws-1';
  type Member = { id: string; workspaceId: string; userId: string; role: WorkspaceRole; workspace?: object | null };

  let members: Member[];
  let invites: WorkspaceInvite[];
  let platformAdmins: Set<string>;
  let users: Record<string, { id: string; email: string; name: string; displayName: string | null }>;
  let manager: Record<string, jest.Mock>;
  let service: WorkspaceService;

  const matches = (row: Record<string, unknown>, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && '_type' in (v as object) ? true : row[k] === v));

  beforeEach(() => {
    members = [
      { id: 'm1', workspaceId: WS, userId: 'owner', role: WorkspaceRole.OWNER, workspace: { id: WS } },
      { id: 'm2', workspaceId: WS, userId: 'admin', role: WorkspaceRole.ADMIN, workspace: { id: WS } },
      { id: 'm3', workspaceId: WS, userId: 'admin2', role: WorkspaceRole.ADMIN, workspace: { id: WS } },
      { id: 'm4', workspaceId: WS, userId: 'member', role: WorkspaceRole.MEMBER, workspace: { id: WS } },
      { id: 'm5', workspaceId: WS, userId: 'viewer', role: WorkspaceRole.VIEWER, workspace: { id: WS } },
    ];
    invites = [];
    platformAdmins = new Set(['platform']);
    users = {
      owner: { id: 'owner', email: 'owner@x.test', name: 'Olive', displayName: null },
      member: { id: 'member', email: 'member@x.test', name: 'Mo', displayName: null },
      invitee: { id: 'invitee', email: 'Invitee@X.test', name: 'Ivy', displayName: null },
    };

    const memberRepo = {
      findOne: jest.fn(async ({ where }) => members.find((m) => matches(m as never, where)) ?? null),
      find: jest.fn(async ({ where }) => members.filter((m) => matches(m as never, where))),
      exists: jest.fn(async ({ where }) => members.some((m) => matches(m as never, where))),
      count: jest.fn(async ({ where }) => members.filter((m) => matches(m as never, where)).length),
      save: jest.fn(async (m) => m),
    };
    const workspaceRepo = {
      exists: jest.fn(async ({ where }) => where.id === WS),
      findOne: jest.fn(async ({ where }) => (where.id === WS ? { id: WS, name: 'Studio', createdAt: new Date() } : null)),
      findOneOrFail: jest.fn(async () => ({ id: WS, name: 'Studio', createdAt: new Date() })),
    };
    const inviteRepo = {
      findOne: jest.fn(async ({ where }) => invites.find((i) => matches(i as never, where)) ?? null),
      save: jest.fn(async (i) => i),
    };
    const userRepo = {
      findOne: jest.fn(async ({ where }) => users[where.id] ?? null),
      createQueryBuilder: jest.fn(() => {
        let email = '';
        const qb = {
          where: (_s: string, p: { email: string }) => ((email = p.email), qb),
          andWhere: () => qb,
          getOne: async () => Object.values(users).find((u) => u.email.toLowerCase() === email) ?? null,
        };
        return qb;
      }),
    };
    const updateQb = { update: () => updateQb, set: () => updateQb, where: () => updateQb, andWhere: () => updateQb, execute: jest.fn() };
    manager = {
      create: jest.fn((_e, v) => ({ ...v })),
      save: jest.fn(async (v) => {
        if (v.tokenHash) invites.push({ id: `inv-${invites.length + 1}`, createdAt: new Date(), ...v });
        if (v.role && v.userId) members.push({ id: `m${members.length + 1}`, workspace: { id: v.workspaceId }, ...v });
        return { id: v.tokenHash ? `inv-${invites.length}` : 'new-id', ...v };
      }),
      findOne: jest.fn(async () => null),
      delete: jest.fn(async (_e, { id }) => (members = members.filter((m) => m.id !== id))),
      update: jest.fn(),
      query: jest.fn(),
      createQueryBuilder: jest.fn(() => updateQb),
    };
    const dataSource = { transaction: jest.fn(async (fn) => fn(manager)) };
    const authorizationService = { isAdmin: jest.fn(async (id: string) => platformAdmins.has(id)) };

    service = new WorkspaceService(
      workspaceRepo as never,
      memberRepo as never,
      inviteRepo as never,
      userRepo as never,
      authorizationService as never,
      dataSource as never,
    );
  });

  describe('roleAtLeast', () => {
    it('orders roles owner > admin > member > viewer', () => {
      expect(roleAtLeast(WorkspaceRole.OWNER, WorkspaceRole.ADMIN)).toBe(true);
      expect(roleAtLeast(WorkspaceRole.MEMBER, WorkspaceRole.ADMIN)).toBe(false);
      expect(roleAtLeast(WorkspaceRole.VIEWER, WorkspaceRole.VIEWER)).toBe(true);
    });
  });

  describe('access', () => {
    it('returns the member role, owner for platform admins, and null for outsiders', async () => {
      await expect(service.effectiveRole(WS, { id: 'member' })).resolves.toBe(WorkspaceRole.MEMBER);
      await expect(service.effectiveRole(WS, { id: 'platform' })).resolves.toBe(WorkspaceRole.OWNER);
      await expect(service.effectiveRole(WS, { id: 'm2m', isM2M: true })).resolves.toBe(WorkspaceRole.OWNER);
      await expect(service.effectiveRole(WS, { id: 'stranger' })).resolves.toBeNull();
    });

    it('ignores memberships of a deleted workspace', async () => {
      members.find((m) => m.userId === 'member')!.workspace = null;
      await expect(service.getMembership(WS, 'member')).resolves.toBeNull();
    });

    it('hides the workspace from outsiders and refuses roles that are too low', async () => {
      await expect(service.requireRole(WS, { id: 'stranger' }, WorkspaceRole.VIEWER)).rejects.toThrow(NotFoundException);
      await expect(service.requireRole(WS, { id: 'member' }, WorkspaceRole.ADMIN)).rejects.toThrow(ForbiddenException);
      await expect(service.requireRole(WS, { id: 'admin' }, WorkspaceRole.ADMIN)).resolves.toBe(WorkspaceRole.ADMIN);
    });

    it('requires a workspace for machine tokens', async () => {
      await expect(service.defaultWorkspaceFor({ id: 'm2m', isM2M: true })).rejects.toThrow(BadRequestException);
    });

    it('uses the oldest workspace where the user can create tasks', async () => {
      await expect(service.defaultWorkspaceFor({ id: 'member' })).resolves.toBe(WS);
    });
  });

  describe('changeRole', () => {
    const change = (by: string, target: string, role: WorkspaceRole) => service.changeRole(WS, { id: by }, target, role);

    it('lets an admin manage members and viewers', async () => {
      await expect(change('admin', 'member', WorkspaceRole.VIEWER)).resolves.toMatchObject({ role: WorkspaceRole.VIEWER });
      await expect(change('admin', 'viewer', WorkspaceRole.ADMIN)).resolves.toMatchObject({ role: WorkspaceRole.ADMIN });
    });

    it('keeps owner changes and demoting other admins to owners', async () => {
      await expect(change('admin', 'member', WorkspaceRole.OWNER)).rejects.toThrow(ForbiddenException);
      await expect(change('admin', 'admin2', WorkspaceRole.MEMBER)).rejects.toThrow(ForbiddenException);
      await expect(change('admin', 'owner', WorkspaceRole.ADMIN)).rejects.toThrow(ForbiddenException);
      await expect(change('owner', 'admin2', WorkspaceRole.MEMBER)).resolves.toMatchObject({ role: WorkspaceRole.MEMBER });
    });

    it('lets an admin step down', async () => {
      await expect(change('admin', 'admin', WorkspaceRole.MEMBER)).resolves.toMatchObject({ role: WorkspaceRole.MEMBER });
    });

    it('refuses members and unknown targets', async () => {
      await expect(change('member', 'viewer', WorkspaceRole.MEMBER)).rejects.toThrow(ForbiddenException);
      await expect(change('owner', 'nobody', WorkspaceRole.MEMBER)).rejects.toThrow(NotFoundException);
    });

    it('never demotes the last owner', async () => {
      await expect(change('owner', 'owner', WorkspaceRole.ADMIN)).rejects.toThrow(ConflictException);
    });
  });

  describe('removeMember', () => {
    const remove = (by: string, target: string) => service.removeMember(WS, { id: by }, target);

    it('lets anyone leave and admins remove members', async () => {
      await expect(remove('viewer', 'viewer')).resolves.toBeUndefined();
      await expect(remove('admin', 'member')).resolves.toBeUndefined();
      expect(members.map((m) => m.userId)).not.toContain('member');
      expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('"assignee_id" = NULL'), [WS, 'member']);
    });

    it('keeps removing admins and owners to owners, and the last owner in place', async () => {
      await expect(remove('admin', 'admin2')).rejects.toThrow(ForbiddenException);
      await expect(remove('admin', 'owner')).rejects.toThrow(ForbiddenException);
      await expect(remove('member', 'viewer')).rejects.toThrow(ForbiddenException);
      await expect(remove('owner', 'owner')).rejects.toThrow(ConflictException);
    });
  });

  describe('invites', () => {
    it('only lets owners invite owners and refuses current members', async () => {
      await expect(service.createInvite(WS, { id: 'admin' }, 'new@x.test', WorkspaceRole.OWNER)).rejects.toThrow(ForbiddenException);
      await expect(service.createInvite(WS, { id: 'member' }, 'new@x.test', WorkspaceRole.MEMBER)).rejects.toThrow(ForbiddenException);
      await expect(service.createInvite(WS, { id: 'owner' }, 'MEMBER@x.test', WorkspaceRole.VIEWER)).rejects.toThrow(ConflictException);
    });

    it('stores a hash, returns the token once, and normalises the email', async () => {
      const created = await service.createInvite(WS, { id: 'owner' }, '  Invitee@X.test ', WorkspaceRole.MEMBER);
      expect(created.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
      expect(created).toMatchObject({ email: 'invitee@x.test', role: WorkspaceRole.MEMBER, workspaceName: 'Studio' });
      expect(invites[0].tokenHash).toHaveLength(64);
      expect(invites[0].tokenHash).not.toContain(created.token);
    });

    it('accepts only for the invited address, once', async () => {
      const created = await service.createInvite(WS, { id: 'owner' }, 'invitee@x.test', WorkspaceRole.VIEWER);
      const stored = Object.assign(new WorkspaceInvite(), invites[0]);
      invites[0] = stored;

      await expect(service.acceptByToken(created.token, { id: 'member' })).rejects.toThrow(ForbiddenException);
      await expect(service.acceptByToken(created.token, { id: 'm2m', isM2M: true })).rejects.toThrow(ForbiddenException);

      await service.acceptByToken(created.token, { id: 'invitee' });
      expect(members.find((m) => m.userId === 'invitee')).toMatchObject({ role: WorkspaceRole.VIEWER });

      stored.acceptedAt = new Date();
      await expect(service.acceptByToken(created.token, { id: 'invitee' })).rejects.toThrow('This invite is accepted');
    });

    it('reports expired and revoked invites', async () => {
      const created = await service.createInvite(WS, { id: 'owner' }, 'invitee@x.test', WorkspaceRole.MEMBER);
      const stored = Object.assign(new WorkspaceInvite(), invites[0], { expiresAt: new Date(Date.now() - 1000) });
      invites[0] = stored;
      await expect(service.previewByToken(created.token, { id: 'invitee' })).resolves.toMatchObject({ status: 'expired', forYou: true });
      stored.revokedAt = new Date();
      await expect(service.acceptByToken(created.token, { id: 'invitee' })).rejects.toThrow('This invite is revoked');
    });

    it('rejects an unknown token', async () => {
      await expect(service.previewByToken('nope'.repeat(10), { id: 'invitee' })).rejects.toThrow(NotFoundException);
    });
  });

  describe('names', () => {
    it('trims names and rejects empty or long ones', async () => {
      await expect(service.create({ id: 'owner' }, '   ')).rejects.toThrow(BadRequestException);
      await expect(service.create({ id: 'owner' }, 'x'.repeat(81))).rejects.toThrow(BadRequestException);
      await expect(service.create({ id: 'owner' }, '  Design   studio ')).resolves.toMatchObject({ name: 'Design studio' });
    });
  });

  describe('visibleUserIds', () => {
    it('is unrestricted for platform admins', async () => {
      await expect(service.visibleUserIds({ id: 'platform' })).resolves.toBeNull();
    });
  });
});
