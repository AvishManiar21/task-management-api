import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { RoleService } from './role.service';
import { RoleRepository } from './role.repository';
import { PermissionRepository } from './permission.repository';
import { UserRoleRepository } from './user-role.repository';
import { RolePermissionRepository } from './role-permission.repository';
import { AuthorizationService } from './authorization.service';
import { TransactionManager } from '@common/infrastructure/database/transaction-manager.service';
import { Role } from './role.entity';
import { Permission } from './permission.entity';
import { UserRole } from './user-role.entity';

describe('RoleService', () => {
  let service: RoleService;
  let roleRepo: jest.Mocked<RoleRepository>;
  let permissionRepo: jest.Mocked<PermissionRepository>;
  let userRoleRepo: jest.Mocked<UserRoleRepository>;
  let rolePermissionRepo: jest.Mocked<RolePermissionRepository>;
  let authorizationService: jest.Mocked<AuthorizationService>;
  let em: { create: jest.Mock; save: jest.Mock; delete: jest.Mock };

  const createMockRole = (name: string, isSystem = false): Role =>
    ({
      id: `role-${name.toLowerCase()}`,
      name,
      description: `${name} role`,
      isSystem,
      createdAt: new Date(),
      updatedAt: new Date(),
    }) as unknown as Role;

  const createMockPermission = (id: string): Permission => ({ id }) as unknown as Permission;

  const holder = (userId: string): UserRole => ({ userId }) as unknown as UserRole;

  beforeEach(async () => {
    em = {
      create: jest.fn((_entity, data) => data),
      save: jest.fn(),
      delete: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoleService,
        { provide: RoleRepository, useValue: { findByName: jest.fn(), findOne: jest.fn(), findSystemRoles: jest.fn(), findCustomRoles: jest.fn() } },
        { provide: PermissionRepository, useValue: { find: jest.fn() } },
        {
          provide: UserRoleRepository,
          useValue: {
            userHasRole: jest.fn(),
            save: jest.fn(),
            deleteUserRole: jest.fn(),
            findRolesByUserId: jest.fn(),
            findByRoleId: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: RolePermissionRepository,
          useValue: {
            roleHasPermission: jest.fn(),
            assignPermissionsToRole: jest.fn(),
            revokePermissionsFromRole: jest.fn(),
            deleteByRoleId: jest.fn(),
            findPermissionsByRoleId: jest.fn(),
          },
        },
        { provide: AuthorizationService, useValue: { invalidatePermissionCache: jest.fn() } },
        { provide: TransactionManager, useValue: { run: jest.fn((cb) => cb(em)) } },
      ],
    }).compile();

    service = module.get(RoleService);
    roleRepo = module.get(RoleRepository);
    permissionRepo = module.get(PermissionRepository);
    userRoleRepo = module.get(UserRoleRepository);
    rolePermissionRepo = module.get(RolePermissionRepository);
    authorizationService = module.get(AuthorizationService);
  });

  describe('assignRole', () => {
    it('assigns the role and invalidates the user permission cache', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('MEMBER'));
      userRoleRepo.userHasRole.mockResolvedValue(false);

      await service.assignRole('user-123', 'role-member', 'admin-123');

      expect(roleRepo.findOne).toHaveBeenCalledWith({ where: { id: 'role-member' } });
      expect(userRoleRepo.save).toHaveBeenCalledWith({ userId: 'user-123', roleId: 'role-member', assignedBy: 'admin-123' });
      expect(authorizationService.invalidatePermissionCache).toHaveBeenCalledWith('user-123');
    });

    it('rejects self-assignment', async () => {
      await expect(service.assignRole('user-123', 'role-admin', 'user-123')).rejects.toThrow(BadRequestException);
      await expect(service.assignRole('user-123', 'role-admin', 'user-123')).rejects.toThrow('Cannot self-assign roles');
      expect(userRoleRepo.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException if the role does not exist', async () => {
      roleRepo.findOne.mockResolvedValue(null);

      await expect(service.assignRole('user-123', 'missing', 'admin-123')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException if the user does not exist', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('MEMBER'));
      userRoleRepo.userHasRole.mockResolvedValue(false);
      userRoleRepo.save.mockRejectedValue(Object.assign(new Error('violates foreign key constraint'), { code: '23503' }));

      await expect(service.assignRole('missing-user', 'role-member', 'admin-123')).rejects.toThrow(NotFoundException);
      expect(authorizationService.invalidatePermissionCache).not.toHaveBeenCalled();
    });

    it('is idempotent when the user already has the role', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('MEMBER'));
      userRoleRepo.userHasRole.mockResolvedValue(true);

      await service.assignRole('user-123', 'role-member', 'admin-123');

      expect(userRoleRepo.save).not.toHaveBeenCalled();
      expect(authorizationService.invalidatePermissionCache).not.toHaveBeenCalled();
    });
  });

  describe('revokeRole', () => {
    it('revokes the role and invalidates the cache', async () => {
      userRoleRepo.deleteUserRole.mockResolvedValue(1);

      await service.revokeRole('user-123', 'role-member', 'admin-123');

      expect(userRoleRepo.deleteUserRole).toHaveBeenCalledWith('user-123', 'role-member');
      expect(authorizationService.invalidatePermissionCache).toHaveBeenCalledWith('user-123');
    });

    it('throws NotFoundException if the user does not have the role', async () => {
      userRoleRepo.deleteUserRole.mockResolvedValue(0);

      await expect(service.revokeRole('user-123', 'role-member', 'admin-123')).rejects.toThrow(NotFoundException);
      expect(authorizationService.invalidatePermissionCache).not.toHaveBeenCalled();
    });
  });

  describe('createCustomRole', () => {
    it('creates the role and assigns its permissions', async () => {
      const saved = createMockRole('CustomRole');
      roleRepo.findByName.mockResolvedValue(null);
      permissionRepo.find.mockResolvedValue([createMockPermission('perm-1')]);
      em.save.mockResolvedValue(saved);

      const result = await service.createCustomRole('CustomRole', 'desc', ['perm-1'], 'admin-123');

      expect(em.create).toHaveBeenCalledWith(Role, { name: 'CustomRole', description: 'desc', isSystem: false });
      expect(rolePermissionRepo.assignPermissionsToRole).toHaveBeenCalledWith(saved.id, ['perm-1']);
      expect(result).toBe(saved);
    });

    it('throws ConflictException if the name is taken', async () => {
      roleRepo.findByName.mockResolvedValue(createMockRole('Existing'));

      await expect(service.createCustomRole('Existing', null, [], 'admin-123')).rejects.toThrow(ConflictException);
    });

    it.each(['ADMIN', 'TEAM_LEAD', 'MEMBER', 'observer'])('rejects the system role name %s', async (name) => {
      roleRepo.findByName.mockResolvedValue(null);

      await expect(service.createCustomRole(name, null, [], 'admin-123')).rejects.toThrow(BadRequestException);
    });

    it('rejects unknown permission IDs before writing anything', async () => {
      roleRepo.findByName.mockResolvedValue(null);
      permissionRepo.find.mockResolvedValue([]);

      await expect(service.createCustomRole('CustomRole', null, ['nope'], 'admin-123')).rejects.toThrow(
        'Permissions not found: nope',
      );
      expect(em.save).not.toHaveBeenCalled();
    });
  });

  describe('deleteCustomRole', () => {
    it('deletes the role and invalidates the cache of every former holder', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('CustomRole'));
      userRoleRepo.findByRoleId.mockResolvedValue([holder('user-1'), holder('user-2')]);

      await service.deleteCustomRole('role-customrole');

      expect(rolePermissionRepo.deleteByRoleId).toHaveBeenCalledWith('role-customrole');
      expect(em.delete).toHaveBeenCalledWith(Role, { id: 'role-customrole' });
      expect(authorizationService.invalidatePermissionCache).toHaveBeenCalledWith('user-1');
      expect(authorizationService.invalidatePermissionCache).toHaveBeenCalledWith('user-2');
    });

    it('throws NotFoundException if the role does not exist', async () => {
      roleRepo.findOne.mockResolvedValue(null);

      await expect(service.deleteCustomRole('missing')).rejects.toThrow(NotFoundException);
    });

    it('refuses to delete a system role', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('ADMIN', true));

      await expect(service.deleteCustomRole('role-admin')).rejects.toThrow(ForbiddenException);
      expect(em.delete).not.toHaveBeenCalled();
    });
  });

  describe('assignPermissionsToRole', () => {
    it('assigns only permissions the role does not have yet', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('CustomRole'));
      permissionRepo.find.mockResolvedValue([createMockPermission('perm-1'), createMockPermission('perm-2')]);
      rolePermissionRepo.roleHasPermission.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      userRoleRepo.findByRoleId.mockResolvedValue([holder('user-1')]);

      await service.assignPermissionsToRole('role-customrole', ['perm-1', 'perm-2']);

      expect(rolePermissionRepo.assignPermissionsToRole).toHaveBeenCalledWith('role-customrole', ['perm-2']);
      expect(authorizationService.invalidatePermissionCache).toHaveBeenCalledWith('user-1');
    });

    it('is idempotent when every permission is already assigned', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('CustomRole'));
      permissionRepo.find.mockResolvedValue([createMockPermission('perm-1')]);
      rolePermissionRepo.roleHasPermission.mockResolvedValue(true);

      await service.assignPermissionsToRole('role-customrole', ['perm-1']);

      expect(rolePermissionRepo.assignPermissionsToRole).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for an unknown permission', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('CustomRole'));
      permissionRepo.find.mockResolvedValue([]);

      await expect(service.assignPermissionsToRole('role-customrole', ['missing'])).rejects.toThrow(NotFoundException);
      expect(rolePermissionRepo.assignPermissionsToRole).not.toHaveBeenCalled();
    });

    it('throws NotFoundException if the role does not exist', async () => {
      roleRepo.findOne.mockResolvedValue(null);

      await expect(service.assignPermissionsToRole('missing', ['perm-1'])).rejects.toThrow(NotFoundException);
    });
  });

  describe('revokePermissionsFromRole', () => {
    it('revokes and invalidates the cache of role holders', async () => {
      roleRepo.findOne.mockResolvedValue(createMockRole('CustomRole'));
      rolePermissionRepo.revokePermissionsFromRole.mockResolvedValue(1);
      userRoleRepo.findByRoleId.mockResolvedValue([holder('user-1')]);

      await service.revokePermissionsFromRole('role-customrole', ['perm-1']);

      expect(rolePermissionRepo.revokePermissionsFromRole).toHaveBeenCalledWith('role-customrole', ['perm-1']);
      expect(authorizationService.invalidatePermissionCache).toHaveBeenCalledWith('user-1');
    });
  });

  describe('getUserRoles', () => {
    it('returns all roles for the user', async () => {
      const roles = [createMockRole('MEMBER'), createMockRole('TEAM_LEAD')];
      userRoleRepo.findRolesByUserId.mockResolvedValue(roles);

      await expect(service.getUserRoles('user-123')).resolves.toEqual(roles);
      expect(userRoleRepo.findRolesByUserId).toHaveBeenCalledWith('user-123');
    });
  });
});
