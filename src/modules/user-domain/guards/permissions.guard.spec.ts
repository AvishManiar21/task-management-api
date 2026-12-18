import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import { AuthorizationService } from '../authorization/authorization.service';

describe('PermissionsGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let authorizationService: { hasPermission: jest.Mock };
  let guard: PermissionsGuard;

  const context = (request: Record<string, any>): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', ...request }) }),
      getHandler: () => jest.fn(),
      getClass: () => class {},
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    authorizationService = { hasPermission: jest.fn() };
    guard = new PermissionsGuard(
      reflector as unknown as Reflector,
      authorizationService as unknown as AuthorizationService,
    );
  });

  it('allows routes that declare no permission', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    await expect(guard.canActivate(context({ user: { id: 'u1' } }))).resolves.toBe(true);
    expect(authorizationService.hasPermission).not.toHaveBeenCalled();
  });

  it('allows a user holding every required permission', async () => {
    reflector.getAllAndOverride.mockReturnValue(['task:create']);
    authorizationService.hasPermission.mockResolvedValue(true);
    await expect(guard.canActivate(context({ user: { id: 'u1' } }))).resolves.toBe(true);
    expect(authorizationService.hasPermission).toHaveBeenCalledWith('u1', 'task:create');
  });

  it('rejects a user missing a required permission with 403', async () => {
    reflector.getAllAndOverride.mockReturnValue(['task:create']);
    authorizationService.hasPermission.mockResolvedValue(false);
    await expect(guard.canActivate(context({ user: { id: 'observer' } }))).rejects.toThrow(ForbiddenException);
  });

  it('admits machine-to-machine tokens without a database lookup', async () => {
    reflector.getAllAndOverride.mockReturnValue(['workflow:create']);
    await expect(guard.canActivate(context({ user: { id: 'm2m', isM2M: true } }))).resolves.toBe(true);
    expect(authorizationService.hasPermission).not.toHaveBeenCalled();
  });

  describe('API keys', () => {
    it('requires the permission on both the key and its owner', async () => {
      reflector.getAllAndOverride.mockReturnValue(['task:create']);
      authorizationService.hasPermission.mockResolvedValue(true);
      const apiKey = { id: 'k1', permissions: ['task:read'] };

      await expect(guard.canActivate(context({ user: { id: 'u1' }, apiKey, method: 'POST' }))).rejects.toThrow(
        'API key lacks permission: task:create',
      );
    });

    it('accepts resource wildcards on the key', async () => {
      reflector.getAllAndOverride.mockReturnValue(['task:create']);
      authorizationService.hasPermission.mockResolvedValue(true);
      const apiKey = { id: 'k1', permissions: ['task:*'] };

      await expect(guard.canActivate(context({ user: { id: 'u1' }, apiKey, method: 'POST' }))).resolves.toBe(true);
    });

    it('does not let a key exceed its owner', async () => {
      reflector.getAllAndOverride.mockReturnValue(['task:delete']);
      authorizationService.hasPermission.mockResolvedValue(false);
      const apiKey = { id: 'k1', permissions: ['*'] };

      await expect(guard.canActivate(context({ user: { id: 'u1' }, apiKey, method: 'DELETE' }))).rejects.toThrow(
        'Missing required permission: task:delete',
      );
    });

    it('blocks writes to routes that declare no permission', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      const apiKey = { id: 'k1', permissions: ['*'] };

      await expect(guard.canActivate(context({ user: { id: 'u1' }, apiKey, method: 'PUT' }))).rejects.toThrow(
        ForbiddenException,
      );
      await expect(guard.canActivate(context({ user: { id: 'u1' }, apiKey, method: 'GET' }))).resolves.toBe(true);
    });
  });
});
