import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { AuthorizationService } from '../authorization/authorization.service';
import { LoggerService } from '@common/infrastructure/logging/logger.service';
import { RequestApiKey } from './api-key-validator';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * PermissionsGuard
 *
 * Permission-based authorization guard.
 *
 * Works with @Permissions decorator to enforce permission checks.
 *
 * Checks:
 * 1. Extract required permissions from route metadata (@Permissions decorator)
 * 2. Get authenticated user from request (attached by AuthGuard)
 * 3. Check if user has all required permissions
 * 4. Allow or deny access
 *
 * Usage:
 * ```typescript
 * @Controller('users')
 * @UseGuards(AuthGuard, PermissionsGuard)
 * export class UserController {
 *   @Delete(':id')
 *   @Permissions('user:delete')
 *   async deleteUser(@Param('id') id: string) {
 *     // Only users with 'user:delete' permission can access
 *   }
 * }
 * ```
 *
 * @see US-042 (Manage User Roles and Permissions)
 * @see US-047 (Manage User Permissions - Granular)
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new LoggerService();

  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService,
  ) {
    this.logger.setContext('PermissionsGuard');
  }

  /**
   * Check if request is authorized
   *
   * @param context - Execution context
   * @returns true if authorized, throws ForbiddenException otherwise
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Get required permissions from route metadata
    const requiredPermissions =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]) ?? [];

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const apiKey: RequestApiKey | undefined = request.apiKey;

    // API keys may only write through routes that declare the permission they need,
    // so a key can never do more than its permission list says.
    if (apiKey && requiredPermissions.length === 0 && !SAFE_METHODS.has(request.method)) {
      throw new ForbiddenException('This operation is not available to API keys');
    }

    // No permissions required - allow access
    if (requiredPermissions.length === 0) {
      return true;
    }

    // Public routes have no user; AuthGuard has already allowed them
    if (!user) {
      this.logger.error('PermissionsGuard used without AuthGuard - user not found in request');
      throw new ForbiddenException('User not authenticated');
    }

    // Machine-to-machine tokens are only admitted by AuthGuard with the admin:all scope
    if (user.isM2M) {
      return true;
    }

    for (const permission of requiredPermissions) {
      if (apiKey && !PermissionsGuard.keyGrants(apiKey.permissions, permission)) {
        throw new ForbiddenException(`API key lacks permission: ${permission}`);
      }

      const hasPermission = await this.authorizationService.hasPermission(user.id, permission);
      if (!hasPermission) {
        this.logger.warn('Permission denied', {
          userId: user.id,
          permission,
          requiredPermissions,
        });
        throw new ForbiddenException(`Missing required permission: ${permission}`);
      }
    }

    this.logger.debug('Permission check passed', {
      userId: user.id,
      permissions: requiredPermissions,
    });

    return true;
  }

  /** Whether an API key's permission list covers a permission (supports * and resource:*). */
  static keyGrants(keyPermissions: string[], permission: string): boolean {
    const [resource] = permission.split(':');
    return keyPermissions.some((p) => p === permission || p === '*' || p === '*:*' || p === `${resource}:*`);
  }
}
