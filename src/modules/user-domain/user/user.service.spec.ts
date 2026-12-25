import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UserService } from './user.service';
import { UserRepository } from './user.repository';
import { TeamRepository } from '../team/team.repository';
import { RoleRepository } from '../authorization/role.repository';
import { UserRoleRepository } from '../authorization/user-role.repository';
import { Auth0Adapter } from '../adapters/auth0.adapter';
import { TransactionManager } from '@common/infrastructure/database/transaction-manager.service';
import { CacheService } from '@common/infrastructure/cache/cache.service';
import { MetricsService } from '@common/infrastructure/metrics/metrics.service';
import { User } from './user.entity';
import { Role } from '../authorization/role.entity';
import { Team } from '../team/team.entity';
import { RegisterUserDto } from './dto/register-user.dto';
import { UpdateUserProfileDto } from './dto/update-user-profile.dto';

describe('UserService', () => {
  let service: UserService;
  let userRepo: jest.Mocked<UserRepository>;
  let teamRepo: jest.Mocked<TeamRepository>;
  let roleRepo: jest.Mocked<RoleRepository>;
  let userRoleRepo: jest.Mocked<UserRoleRepository>;
  let auth0Adapter: jest.Mocked<Auth0Adapter>;
  let cacheService: jest.Mocked<CacheService>;
  let metricsService: jest.Mocked<MetricsService>;
  let eventEmitter: jest.Mocked<EventEmitter2>;
  let em: { create: jest.Mock; save: jest.Mock };

  const USER_ID = '11111111-1111-1111-1111-111111111111';
  const AUTH0_ID = 'auth0|123456';

  const createMockUser = (overrides?: Partial<User>): User =>
    ({
      id: USER_ID,
      auth0Id: AUTH0_ID,
      email: 'test@example.com',
      emailVerified: false,
      name: 'Test User',
      picture: 'https://example.com/a.png',
      displayName: 'Tester',
      timezone: 'UTC',
      language: 'en',
      notificationPreferences: { email: true },
      teamId: null,
      isActive: true,
      deletedAt: null,
      ...overrides,
    }) as unknown as User;

  /** Both cache keys must go, or AuthGuard keeps serving the stale user. */
  const expectUserCacheCleared = () => {
    expect(cacheService.del).toHaveBeenCalledWith(`user:${USER_ID}:profile`);
    expect(cacheService.del).toHaveBeenCalledWith(`user:auth0:${AUTH0_ID}`);
  };

  beforeEach(async () => {
    em = {
      create: jest.fn((_entity, data) => data),
      save: jest.fn(async (_entity, data) => ({ id: USER_ID, ...data })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: UserRepository,
          useValue: {
            findByEmail: jest.fn(),
            findByAuth0Id: jest.fn(),
            findOne: jest.fn(),
            save: jest.fn(async (u) => u),
            searchUsers: jest.fn(),
          },
        },
        { provide: TeamRepository, useValue: { findOne: jest.fn() } },
        { provide: RoleRepository, useValue: { findByName: jest.fn() } },
        { provide: UserRoleRepository, useValue: { deleteByUserId: jest.fn() } },
        {
          provide: Auth0Adapter,
          useValue: {
            createUser: jest.fn(),
            deactivateUser: jest.fn(),
            reactivateUser: jest.fn(),
            deleteUser: jest.fn(),
          },
        },
        { provide: TransactionManager, useValue: { run: jest.fn((cb) => cb(em)) } },
        { provide: CacheService, useValue: { del: jest.fn(), delByPattern: jest.fn() } },
        { provide: MetricsService, useValue: { incrementCounter: jest.fn() } },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = module.get(UserService);
    userRepo = module.get(UserRepository);
    teamRepo = module.get(TeamRepository);
    roleRepo = module.get(RoleRepository);
    userRoleRepo = module.get(UserRoleRepository);
    auth0Adapter = module.get(Auth0Adapter);
    cacheService = module.get(CacheService);
    metricsService = module.get(MetricsService);
    eventEmitter = module.get(EventEmitter2);
  });

  describe('registerUser', () => {
    const dto: RegisterUserDto = { email: 'new@example.com', password: 'secure pass phrase 123', name: 'New User' };

    it('creates the Auth0 user, the local user and a MEMBER role', async () => {
      userRepo.findByEmail.mockResolvedValue(null);
      auth0Adapter.createUser.mockResolvedValue({
        user_id: 'auth0|new',
        email: dto.email,
        email_verified: false,
        name: dto.name,
      } as any);
      roleRepo.findByName.mockResolvedValue({ id: 'role-member', name: 'MEMBER' } as unknown as Role);

      const result = await service.registerUser(dto);

      expect(auth0Adapter.createUser).toHaveBeenCalledWith(dto.email, dto.password, dto.name);
      expect(em.create).toHaveBeenCalledWith(User, expect.objectContaining({ auth0Id: 'auth0|new', email: dto.email }));
      expect(em.save).toHaveBeenCalledWith('UserRole', { userId: USER_ID, roleId: 'role-member', assignedBy: USER_ID });
      expect(metricsService.incrementCounter).toHaveBeenCalledWith('user_registrations_total', expect.any(Object));
      expect(eventEmitter.emit).toHaveBeenCalledWith('user.created', { user: result });
    });

    it('throws ConflictException if the email is registered', async () => {
      userRepo.findByEmail.mockResolvedValue(createMockUser());

      await expect(service.registerUser(dto)).rejects.toThrow(ConflictException);
      expect(auth0Adapter.createUser).not.toHaveBeenCalled();
    });

    it('propagates Auth0 failures without creating a local user', async () => {
      userRepo.findByEmail.mockResolvedValue(null);
      auth0Adapter.createUser.mockRejectedValue(new Error('auth0 down'));

      await expect(service.registerUser(dto)).rejects.toThrow('auth0 down');
      expect(em.save).not.toHaveBeenCalled();
    });

    it('fails if the MEMBER role has not been seeded', async () => {
      userRepo.findByEmail.mockResolvedValue(null);
      auth0Adapter.createUser.mockResolvedValue({ user_id: 'auth0|new', email: dto.email } as any);
      roleRepo.findByName.mockResolvedValue(null);

      await expect(service.registerUser(dto)).rejects.toThrow('MEMBER role not found');
    });
  });

  describe('updateProfile', () => {
    it('updates editable fields and clears the user cache', async () => {
      userRepo.findOne.mockResolvedValue(createMockUser());
      const dto: UpdateUserProfileDto = { displayName: 'New', timezone: 'Europe/London', language: 'es' };

      const result = await service.updateProfile(USER_ID, dto);

      expect(result).toMatchObject(dto);
      expectUserCacheCleared();
      expect(eventEmitter.emit).toHaveBeenCalledWith('user.profile_updated', { user: result });
    });

    it('throws NotFoundException if the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.updateProfile('missing', {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('assignTeam', () => {
    it('assigns the team and clears the user cache', async () => {
      userRepo.findOne.mockResolvedValue(createMockUser());
      teamRepo.findOne.mockResolvedValue({ id: 'team-123' } as unknown as Team);

      const result = await service.assignTeam(USER_ID, 'team-123', 'admin-123');

      expect(result.teamId).toBe('team-123');
      expectUserCacheCleared();
    });

    it('throws NotFoundException if the team does not exist', async () => {
      userRepo.findOne.mockResolvedValue(createMockUser());
      teamRepo.findOne.mockResolvedValue(null);

      await expect(service.assignTeam(USER_ID, 'missing', 'admin-123')).rejects.toThrow(NotFoundException);
      expect(userRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('deactivateUser', () => {
    it('deactivates locally and in Auth0 and clears the auth cache', async () => {
      userRepo.findOne.mockResolvedValue(createMockUser());

      const result = await service.deactivateUser(USER_ID, 'admin-123');

      expect(result.isActive).toBe(false);
      expect(auth0Adapter.deactivateUser).toHaveBeenCalledWith(AUTH0_ID);
      expectUserCacheCleared();
    });

    it('still deactivates locally if Auth0 fails', async () => {
      userRepo.findOne.mockResolvedValue(createMockUser());
      auth0Adapter.deactivateUser.mockRejectedValue(new Error('auth0 down'));

      const result = await service.deactivateUser(USER_ID, 'admin-123');

      expect(result.isActive).toBe(false);
      expectUserCacheCleared();
    });

    it('throws NotFoundException if the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.deactivateUser('missing', 'admin-123')).rejects.toThrow(NotFoundException);
    });
  });

  describe('reactivateUser', () => {
    it('reactivates locally and in Auth0', async () => {
      userRepo.findOne.mockResolvedValue(createMockUser({ isActive: false }));

      const result = await service.reactivateUser(USER_ID, 'admin-123');

      expect(result.isActive).toBe(true);
      expect(auth0Adapter.reactivateUser).toHaveBeenCalledWith(AUTH0_ID);
      expectUserCacheCleared();
    });
  });

  describe('deleteUser', () => {
    it('anonymises PII, revokes roles, deletes from Auth0 and clears caches', async () => {
      const user = createMockUser();
      userRepo.findOne.mockResolvedValue(user);

      await service.deleteUser(USER_ID, 'admin-123', true);

      expect(em.save).toHaveBeenCalledWith(User, user);
      expect(user.deletedAt).toBeInstanceOf(Date);
      expect(user.email).toBe(`deleted_user_${USER_ID}@deleted.local`);
      expect(user.name).toBe('Deleted User');
      expect(user.displayName).toBe('Deleted User');
      expect(user.picture).toBeNull();
      expect(user.isActive).toBe(false);
      expect(userRoleRepo.deleteByUserId).toHaveBeenCalledWith(USER_ID);
      expect(auth0Adapter.deleteUser).toHaveBeenCalledWith(AUTH0_ID);
      expectUserCacheCleared();
      expect(cacheService.delByPattern).toHaveBeenCalledWith(`user:${USER_ID}:*`);
      expect(eventEmitter.emit).toHaveBeenCalledWith('user.deleted', {
        userId: USER_ID,
        actorId: 'admin-123',
        gdprRequest: true,
      });
    });

    it('throws NotFoundException if the user does not exist', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.deleteUser('missing', 'admin-123')).rejects.toThrow(NotFoundException);
    });
  });

  describe('searchUsers', () => {
    it('delegates to the repository with the contextual flag', async () => {
      const users = [createMockUser()];
      userRepo.searchUsers.mockResolvedValue(users);

      await expect(service.searchUsers('test', true, 'actor')).resolves.toBe(users);
      expect(userRepo.searchUsers).toHaveBeenCalledWith('test', true);
    });
  });

  describe('syncUserFromAuth0', () => {
    it('copies changed Auth0-owned fields and clears the cache', async () => {
      const user = createMockUser({ email: 'old@example.com' });
      userRepo.findByAuth0Id.mockResolvedValue(user);

      await service.syncUserFromAuth0({
        user_id: AUTH0_ID,
        email: 'new@example.com',
        email_verified: true,
        name: 'Updated',
        picture: 'https://example.com/b.png',
      });

      expect(user).toMatchObject({
        email: 'new@example.com',
        emailVerified: true,
        name: 'Updated',
        picture: 'https://example.com/b.png',
      });
      expect(userRepo.save).toHaveBeenCalledWith(user);
      expectUserCacheCleared();
    });

    it('does not write when nothing changed', async () => {
      userRepo.findByAuth0Id.mockResolvedValue(createMockUser());

      await service.syncUserFromAuth0({ user_id: AUTH0_ID, email: 'test@example.com' });

      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('ignores events for unknown users', async () => {
      userRepo.findByAuth0Id.mockResolvedValue(null);

      await expect(service.syncUserFromAuth0({ user_id: 'auth0|unknown' })).resolves.toBeUndefined();
      expect(userRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('lookups', () => {
    it('getUserById throws NotFoundException for an unknown ID', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await expect(service.getUserById('missing')).rejects.toThrow(NotFoundException);
    });

    it('getUserByAuth0Id delegates to the repository', async () => {
      const user = createMockUser();
      userRepo.findByAuth0Id.mockResolvedValue(user);

      await expect(service.getUserByAuth0Id(AUTH0_ID)).resolves.toBe(user);
    });
  });
});
