import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { LoggerService } from '@common/infrastructure/logging/logger.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { User } from '../user/user.entity';
import { Workspace } from './workspace.entity';
import { WorkspaceMember } from './workspace-member.entity';
import { WorkspaceInvite } from './workspace-invite.entity';
import { WorkspaceRole, roleAtLeast } from './workspace-role.enum';

/** The authenticated caller, as the workspace rules need it. */
export interface WorkspaceActor {
  id: string;
  isM2M?: boolean;
}

export const INVITE_LIFETIME_DAYS = 7;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Workspaces ("teams" in the web client): who belongs, with which role, and
 * how people are invited.
 *
 * Rules:
 * - anyone signed in can create a workspace and becomes its owner
 * - admins invite people and manage members and viewers
 * - only owners manage admins and owners, or delete the workspace
 * - a workspace always keeps at least one owner
 * - platform admins and admin:all machine tokens act as owners everywhere
 * - a non-member gets 404 for a workspace, so its existence does not leak
 */
@Injectable()
export class WorkspaceService {
  private readonly logger = new LoggerService();

  constructor(
    @InjectRepository(Workspace) private readonly workspaceRepo: Repository<Workspace>,
    @InjectRepository(WorkspaceMember) private readonly memberRepo: Repository<WorkspaceMember>,
    @InjectRepository(WorkspaceInvite) private readonly inviteRepo: Repository<WorkspaceInvite>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly authorizationService: AuthorizationService,
    private readonly dataSource: DataSource,
  ) {
    this.logger.setContext('WorkspaceService');
  }

  // ---------------------------------------------------------------- access

  /** Whether the actor bypasses workspace membership (platform admin or M2M). */
  async isPlatformAdmin(actor: WorkspaceActor): Promise<boolean> {
    return !!actor.isM2M || (await this.authorizationService.isAdmin(actor.id));
  }

  async getMembership(workspaceId: string, userId: string): Promise<WorkspaceMember | null> {
    // A soft-deleted workspace is not joined, so its memberships come back without one
    const membership = await this.memberRepo.findOne({ where: { workspaceId, userId }, relations: ['workspace'] });
    return membership?.workspace ? membership : null;
  }

  /** The actor's role in a workspace, or null when they have no access to it. */
  async effectiveRole(workspaceId: string, actor: WorkspaceActor): Promise<WorkspaceRole | null> {
    const membership = await this.getMembership(workspaceId, actor.id);
    if (membership) {
      return membership.role;
    }
    if (await this.isPlatformAdmin(actor)) {
      const exists = await this.workspaceRepo.exists({ where: { id: workspaceId } });
      return exists ? WorkspaceRole.OWNER : null;
    }
    return null;
  }

  /**
   * @throws NotFoundException when the actor has no access to the workspace
   * @throws ForbiddenException when their role is below `minimum`
   */
  async requireRole(workspaceId: string, actor: WorkspaceActor, minimum: WorkspaceRole): Promise<WorkspaceRole> {
    const role = await this.effectiveRole(workspaceId, actor);
    if (!role) {
      throw new NotFoundException(`Workspace ${workspaceId} not found`);
    }
    if (!roleAtLeast(role, minimum)) {
      throw new ForbiddenException(`This needs the ${minimum} role or higher in this workspace`);
    }
    return role;
  }

  /** Ids of the workspaces the user belongs to. */
  async memberWorkspaceIds(userId: string): Promise<string[]> {
    const rows = await this.memberRepo.find({
      where: { userId },
      relations: ['workspace'],
    });
    return rows.filter((r) => r.workspace).map((r) => r.workspaceId);
  }

  /**
   * The workspace a task lands in when the caller does not name one: their
   * oldest workspace where they can create tasks, or a new personal one.
   */
  async defaultWorkspaceFor(actor: WorkspaceActor): Promise<string> {
    if (actor.isM2M) {
      throw new BadRequestException('workspaceId is required for machine-to-machine tokens');
    }
    const memberships = await this.memberRepo.find({
      where: { userId: actor.id },
      relations: ['workspace'],
      order: { createdAt: 'ASC' },
    });
    const usable = memberships.find((m) => m.workspace && roleAtLeast(m.role, WorkspaceRole.MEMBER));
    if (usable) {
      return usable.workspaceId;
    }
    const user = await this.userRepo.findOne({ where: { id: actor.id } });
    const name = `${user?.displayName || user?.name || 'My'}'s team`.slice(0, 80);
    return (await this.create(actor, name)).id;
  }

  // ------------------------------------------------------------ workspaces

  async listMine(actor: WorkspaceActor) {
    const memberships = (
      await this.memberRepo.find({ where: { userId: actor.id }, relations: ['workspace'], order: { createdAt: 'ASC' } })
    ).filter((m) => m.workspace);
    if (memberships.length === 0) {
      return [];
    }
    const counts: Array<{ workspace_id: string; count: number }> = await this.memberRepo
      .createQueryBuilder('m')
      .select('m.workspace_id', 'workspace_id')
      .addSelect('count(*)::int', 'count')
      .where('m.workspace_id IN (:...ids)', { ids: memberships.map((m) => m.workspaceId) })
      .groupBy('m.workspace_id')
      .getRawMany();
    const countOf = new Map(counts.map((c) => [c.workspace_id, Number(c.count)]));
    return memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      role: m.role,
      memberCount: countOf.get(m.workspaceId) ?? 1,
      createdAt: m.workspace.createdAt,
      joinedAt: m.createdAt,
    }));
  }

  async create(actor: WorkspaceActor, rawName: string): Promise<Workspace> {
    const name = this.cleanName(rawName);
    return this.dataSource.transaction(async (manager) => {
      const workspace = await manager.save(manager.create(Workspace, { name, createdBy: actor.id }));
      await manager.save(
        manager.create(WorkspaceMember, {
          workspaceId: workspace.id,
          userId: actor.id,
          role: WorkspaceRole.OWNER,
          addedBy: actor.id,
        }),
      );
      this.logger.log('Workspace created', { workspaceId: workspace.id, userId: actor.id });
      return workspace;
    });
  }

  async get(workspaceId: string, actor: WorkspaceActor) {
    const role = await this.requireRole(workspaceId, actor, WorkspaceRole.VIEWER);
    const workspace = await this.workspaceRepo.findOneOrFail({ where: { id: workspaceId } });
    const memberCount = await this.memberRepo.count({ where: { workspaceId } });
    return { id: workspace.id, name: workspace.name, role, memberCount, createdAt: workspace.createdAt };
  }

  async rename(workspaceId: string, actor: WorkspaceActor, rawName: string) {
    await this.requireRole(workspaceId, actor, WorkspaceRole.ADMIN);
    await this.workspaceRepo.update(workspaceId, { name: this.cleanName(rawName) });
    return this.get(workspaceId, actor);
  }

  /** Soft-deletes the workspace and its tasks. Owners only. */
  async remove(workspaceId: string, actor: WorkspaceActor): Promise<void> {
    await this.requireRole(workspaceId, actor, WorkspaceRole.OWNER);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`UPDATE "task" SET "deleted_at" = now() WHERE "workspace_id" = $1 AND "deleted_at" IS NULL`, [
        workspaceId,
      ]);
      await manager.update(
        WorkspaceInvite,
        { workspaceId, acceptedAt: IsNull(), revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      await manager.softDelete(Workspace, workspaceId);
    });
    this.logger.log('Workspace deleted', { workspaceId, userId: actor.id });
  }

  // --------------------------------------------------------------- members

  async listMembers(workspaceId: string, actor: WorkspaceActor) {
    await this.requireRole(workspaceId, actor, WorkspaceRole.VIEWER);
    const members = await this.memberRepo.find({ where: { workspaceId }, relations: ['user'], order: { createdAt: 'ASC' } });
    return members.map((m) => ({
      userId: m.userId,
      name: m.user.name,
      displayName: m.user.displayName,
      email: m.user.email,
      role: m.role,
      isActive: m.user.isActive && !m.user.deletedAt,
      joinedAt: m.createdAt,
    }));
  }

  async changeRole(workspaceId: string, actor: WorkspaceActor, targetUserId: string, newRole: WorkspaceRole) {
    const actorRole = await this.requireRole(workspaceId, actor, WorkspaceRole.ADMIN);
    const target = await this.memberRepo.findOne({ where: { workspaceId, userId: targetUserId } });
    if (!target) {
      throw new NotFoundException('That person is not a member of this workspace');
    }
    if (target.role === newRole) {
      return this.memberView(target);
    }

    const self = targetUserId === actor.id;
    const touchesOwner = target.role === WorkspaceRole.OWNER || newRole === WorkspaceRole.OWNER;
    const demotesAdmin = target.role === WorkspaceRole.ADMIN && !self;
    if ((touchesOwner || demotesAdmin) && actorRole !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only an owner can change the role of an owner or another admin');
    }
    if (target.role === WorkspaceRole.OWNER) {
      await this.assertAnotherOwner(workspaceId, targetUserId);
    }

    target.role = newRole;
    await this.memberRepo.save(target);
    this.logger.log('Workspace role changed', { workspaceId, targetUserId, newRole, by: actor.id });
    return this.memberView(target);
  }

  /** Removes a member, or lets a member leave when they remove themselves. */
  async removeMember(workspaceId: string, actor: WorkspaceActor, targetUserId: string): Promise<void> {
    const self = targetUserId === actor.id;
    const actorRole = await this.requireRole(workspaceId, actor, self ? WorkspaceRole.VIEWER : WorkspaceRole.ADMIN);
    const target = await this.memberRepo.findOne({ where: { workspaceId, userId: targetUserId } });
    if (!target) {
      throw new NotFoundException('That person is not a member of this workspace');
    }
    if (!self && roleAtLeast(target.role, WorkspaceRole.ADMIN) && actorRole !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only an owner can remove an owner or an admin');
    }
    if (target.role === WorkspaceRole.OWNER) {
      await this.assertAnotherOwner(workspaceId, targetUserId);
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(WorkspaceMember, { id: target.id });
      // Their open tasks here go back to unassigned; the version bump makes stale edits conflict
      await manager.query(
        `UPDATE "task" SET "assignee_id" = NULL, "version" = "version" + 1
          WHERE "workspace_id" = $1 AND "assignee_id" = $2 AND "deleted_at" IS NULL`,
        [workspaceId, targetUserId],
      );
    });
    this.logger.log(self ? 'Member left workspace' : 'Member removed from workspace', {
      workspaceId,
      targetUserId,
      by: actor.id,
    });
  }

  // --------------------------------------------------------------- invites

  async createInvite(workspaceId: string, actor: WorkspaceActor, rawEmail: string, role: WorkspaceRole) {
    const actorRole = await this.requireRole(workspaceId, actor, WorkspaceRole.ADMIN);
    if (role === WorkspaceRole.OWNER && actorRole !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only an owner can invite another owner');
    }
    const email = normalizeEmail(rawEmail);

    const existingUser = await this.userRepo
      .createQueryBuilder('u')
      .where('lower(u.email) = :email', { email })
      .andWhere('u.deleted_at IS NULL')
      .getOne();
    if (existingUser && (await this.memberRepo.exists({ where: { workspaceId, userId: existingUser.id } }))) {
      throw new ConflictException(`${email} is already a member of this workspace`);
    }

    const token = randomBytes(32).toString('base64url');
    const invite = await this.dataSource.transaction(async (manager) => {
      // One pending invite per address: a new one replaces the old link
      await manager
        .createQueryBuilder()
        .update(WorkspaceInvite)
        .set({ revokedAt: () => 'now()' })
        .where('workspace_id = :workspaceId AND lower(email) = :email', { workspaceId, email })
        .andWhere('accepted_at IS NULL AND revoked_at IS NULL')
        .execute();
      return manager.save(
        manager.create(WorkspaceInvite, {
          workspaceId,
          email,
          role,
          tokenHash: hashToken(token),
          invitedBy: actor.id,
          expiresAt: new Date(Date.now() + INVITE_LIFETIME_DAYS * 24 * 60 * 60 * 1000),
        }),
      );
    });
    this.logger.log('Workspace invite created', { workspaceId, inviteId: invite.id, role, by: actor.id });
    return { ...(await this.inviteView(invite)), token };
  }

  async listInvites(workspaceId: string, actor: WorkspaceActor) {
    await this.requireRole(workspaceId, actor, WorkspaceRole.ADMIN);
    const invites = await this.inviteRepo.find({
      where: { workspaceId, acceptedAt: IsNull(), revokedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
    const now = new Date();
    return Promise.all(invites.filter((i) => i.expiresAt > now).map((i) => this.inviteView(i)));
  }

  async revokeInvite(workspaceId: string, inviteId: string, actor: WorkspaceActor): Promise<void> {
    await this.requireRole(workspaceId, actor, WorkspaceRole.ADMIN);
    const invite = await this.inviteRepo.findOne({ where: { id: inviteId, workspaceId } });
    if (!invite || !invite.isPending()) {
      throw new NotFoundException('No pending invite with that id');
    }
    invite.revokedAt = new Date();
    await this.inviteRepo.save(invite);
  }

  /** Pending invites addressed to the caller's email. */
  async myInvites(actor: WorkspaceActor) {
    const email = await this.emailOf(actor);
    if (!email) {
      return [];
    }
    const invites = await this.inviteRepo
      .createQueryBuilder('i')
      .innerJoin('i.workspace', 'w', 'w.deleted_at IS NULL')
      .where('lower(i.email) = :email', { email })
      .andWhere('i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()')
      .orderBy('i.created_at', 'DESC')
      .getMany();
    return Promise.all(invites.map((i) => this.inviteView(i)));
  }

  /** What an invite link leads to, so the page can say who invited you to what. */
  async previewByToken(token: string, actor: WorkspaceActor) {
    const invite = await this.inviteByToken(token);
    const email = await this.emailOf(actor);
    return {
      ...(await this.inviteView(invite)),
      status: this.statusOf(invite),
      forYou: !!email && normalizeEmail(invite.email) === email,
    };
  }

  async acceptByToken(token: string, actor: WorkspaceActor) {
    return this.accept(await this.inviteByToken(token), actor);
  }

  async acceptById(inviteId: string, actor: WorkspaceActor) {
    return this.accept(await this.inviteForCaller(inviteId, actor), actor);
  }

  async declineById(inviteId: string, actor: WorkspaceActor): Promise<void> {
    const invite = await this.inviteForCaller(inviteId, actor);
    invite.revokedAt = new Date();
    await this.inviteRepo.save(invite);
  }

  // --------------------------------------------------------------- helpers

  private async accept(invite: WorkspaceInvite, actor: WorkspaceActor) {
    if (actor.isM2M) {
      throw new ForbiddenException('Machine tokens cannot accept invites');
    }
    const status = this.statusOf(invite);
    if (status !== 'pending') {
      throw new ConflictException(`This invite is ${status}`);
    }
    const email = await this.emailOf(actor);
    if (!email || normalizeEmail(invite.email) !== email) {
      throw new ForbiddenException(`This invite is for ${invite.email}. Sign in with that address to accept it.`);
    }
    const workspace = await this.workspaceRepo.findOne({ where: { id: invite.workspaceId } });
    if (!workspace) {
      throw new NotFoundException('This workspace no longer exists');
    }

    await this.dataSource.transaction(async (manager) => {
      const already = await manager.findOne(WorkspaceMember, { where: { workspaceId: invite.workspaceId, userId: actor.id } });
      if (!already) {
        await manager.save(
          manager.create(WorkspaceMember, {
            workspaceId: invite.workspaceId,
            userId: actor.id,
            role: invite.role,
            addedBy: invite.invitedBy,
          }),
        );
      }
      await manager.update(WorkspaceInvite, invite.id, { acceptedAt: new Date(), acceptedBy: actor.id });
    });
    this.logger.log('Workspace invite accepted', { workspaceId: invite.workspaceId, inviteId: invite.id, userId: actor.id });
    return this.get(invite.workspaceId, actor);
  }

  private async inviteByToken(token: string): Promise<WorkspaceInvite> {
    const invite = await this.inviteRepo.findOne({ where: { tokenHash: hashToken(token) } });
    if (!invite) {
      throw new NotFoundException('This invite link is not valid');
    }
    return invite;
  }

  private async inviteForCaller(inviteId: string, actor: WorkspaceActor): Promise<WorkspaceInvite> {
    const email = await this.emailOf(actor);
    const invite = await this.inviteRepo.findOne({ where: { id: inviteId } });
    if (!invite || !email || normalizeEmail(invite.email) !== email || !invite.isPending()) {
      throw new NotFoundException('No pending invite with that id for you');
    }
    return invite;
  }

  private statusOf(invite: WorkspaceInvite): 'pending' | 'accepted' | 'revoked' | 'expired' {
    if (invite.acceptedAt) return 'accepted';
    if (invite.revokedAt) return 'revoked';
    if (invite.expiresAt <= new Date()) return 'expired';
    return 'pending';
  }

  private async emailOf(actor: WorkspaceActor): Promise<string | null> {
    if (actor.isM2M) return null;
    const user = await this.userRepo.findOne({ where: { id: actor.id }, select: { id: true, email: true } });
    return user?.email ? normalizeEmail(user.email) : null;
  }

  private async inviteView(invite: WorkspaceInvite) {
    const [workspace, inviter] = await Promise.all([
      this.workspaceRepo.findOne({ where: { id: invite.workspaceId }, withDeleted: true }),
      this.userRepo.findOne({ where: { id: invite.invitedBy } }),
    ]);
    return {
      id: invite.id,
      workspaceId: invite.workspaceId,
      workspaceName: workspace?.name ?? null,
      email: invite.email,
      role: invite.role,
      invitedBy: { id: invite.invitedBy, name: inviter?.displayName || inviter?.name || null },
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
    };
  }

  private memberView(m: WorkspaceMember) {
    return { userId: m.userId, workspaceId: m.workspaceId, role: m.role };
  }

  private async assertAnotherOwner(workspaceId: string, exceptUserId: string): Promise<void> {
    const owners = await this.memberRepo.find({ where: { workspaceId, role: WorkspaceRole.OWNER } });
    if (!owners.some((o) => o.userId !== exceptUserId)) {
      throw new ConflictException('A workspace needs at least one owner. Make someone else an owner first.');
    }
  }

  private cleanName(raw: string): string {
    const name = (raw ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 1 || name.length > 80) {
      throw new BadRequestException('Name must be 1 to 80 characters');
    }
    return name;
  }

  /**
   * Ids of everyone who shares at least one workspace with the user, the user
   * included. Null for platform admins, meaning "everyone".
   */
  async visibleUserIds(actor: WorkspaceActor): Promise<Set<string> | null> {
    if (await this.isPlatformAdmin(actor)) {
      return null;
    }
    const rows: Array<{ user_id: string }> = await this.dataSource.query(
      `SELECT DISTINCT other."user_id"
         FROM "workspace_members" mine
         JOIN "workspaces" w ON w."id" = mine."workspace_id" AND w."deleted_at" IS NULL
         JOIN "workspace_members" other ON other."workspace_id" = mine."workspace_id"
        WHERE mine."user_id" = $1`,
      [actor.id],
    );
    return new Set([actor.id, ...rows.map((r) => r.user_id)]);
  }

  /** Used by the task domain to check assignees in bulk. */
  async membersWithRoles(workspaceId: string, userIds: string[]): Promise<Map<string, WorkspaceRole>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.memberRepo.find({ where: { workspaceId, userId: In(userIds) } });
    return new Map(rows.map((r) => [r.userId, r.role]));
  }
}
