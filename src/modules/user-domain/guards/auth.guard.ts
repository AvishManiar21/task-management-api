import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { Request } from 'express';
import * as jose from 'jose';
import { ConfigService } from '@common/config/config.service';
import { CacheService } from '@common/infrastructure/cache/cache.service';
import { LoggerService } from '@common/infrastructure/logging/logger.service';
import { UserService } from '../user/user.service';
import { User } from '../user/user.entity';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { API_KEY_PREFIX, API_KEY_VALIDATOR, ApiKeyValidator } from './api-key-validator';

/**
 * AuthGuard
 *
 * JWT authentication guard implementing Flow 10: JWT Validation.
 *
 * Validation Steps:
 * 1. Extract JWT from Authorization header (Bearer token)
 * 2. Decode JWT header to get key ID (kid)
 * 3. Fetch Auth0 public key from JWKS endpoint (cached 24 hours)
 * 4. Verify JWT signature locally using jose library (RS256)
 * 5. Validate claims (issuer, audience, expiration)
 * 6. Load local user by auth0Id (cached 5 minutes)
 * 7. Check user is active and not deleted
 * 8. Attach user to request context
 *
 * Zero Auth0 API Calls:
 * - JWT verification is local (no Auth0 API call per request)
 * - JWKS keys are cached for 24 hours
 * - User data is cached for 5 minutes
 *
 * Business Rules:
 * - BR-AUTH-004: Email verification not required for authentication (only for task assignment)
 * - User must be active (isActive=true)
 * - User must not be deleted (deletedAt IS NULL)
 *
 * Security:
 * - RS256 algorithm (asymmetric)
 * - Issuer validation (Auth0 domain)
 * - Audience validation (API identifier)
 * - Expiration validation
 *
 * @see Flow 10 (JWT Validation)
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new LoggerService();
  private readonly JWKS_CACHE_TTL = 86400; // 24 hours
  private readonly USER_CACHE_TTL = 300; // 5 minutes

  /**
   * One remote key set per issuer. jose caches the fetched keys inside the
   * instance and refetches only on an unknown `kid`, so creating it per request
   * would download the JWKS on every call.
   */
  private jwks: { url: string; keySet: ReturnType<typeof jose.createRemoteJWKSet> } | null = null;

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
    private readonly cacheService: CacheService,
    private readonly userService: UserService,
    private readonly moduleRef: ModuleRef,
  ) {
    this.logger.setContext('AuthGuard');
  }

  /**
   * Check if request is authenticated
   *
   * @param context - Execution context
   * @returns true if authenticated, throws UnauthorizedException otherwise
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Check if endpoint is marked as @Public()
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true; // Skip authentication for public endpoints
    }

    const request = context.switchToHttp().getRequest<Request>();

    // LOCAL DEV MODE: explicit opt-in only, never in production.
    // Authenticates every request as a real seeded user (see seed-dev-user.sql)
    // so IDs and foreign keys behave exactly as they do with Auth0 tokens.
    if (process.env.AUTH_DEV_BYPASS === 'true') {
      if (process.env.NODE_ENV === 'production') {
        throw new UnauthorizedException('AUTH_DEV_BYPASS is not allowed in production');
      }
      const devAuth0Id = process.env.AUTH_DEV_USER_AUTH0_ID || 'auth0|dev-local';
      (request as any).user = await this.loadUser(devAuth0Id);
      return true;
    }

    // API key authentication (X-API-Key header, or a Bearer token with the key prefix)
    const apiKey = this.extractApiKey(request);
    if (apiKey) {
      return this.authenticateApiKey(apiKey, request);
    }

    // Extract token from Authorization header
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException('Missing authorization token');
    }

    try {
      // Verify JWT and get payload
      const payload = await this.verifyJWT(token);

      // Check if this is an M2M (Machine-to-Machine) token
      // M2M tokens have subject like "clientId@clients" instead of "auth0|userId"
      const isM2MToken = payload.sub?.endsWith('@clients');

      if (isM2MToken) {
        // M2M tokens: Allow if they have admin:all scope
        const scopes = (payload.scope as string)?.split(' ') || [];
        const hasAdminScope = scopes.includes('admin:all');

        if (!hasAdminScope) {
          throw new UnauthorizedException('M2M token requires admin:all scope');
        }

        this.logger.log('M2M token authenticated with admin:all scope', {
          clientId: payload.sub,
          scopes: scopes.join(', ')
        });

        // Create a synthetic admin user context for M2M tokens
        // Use a special well-known UUID for system admin (all zeros)
        (request as any).user = {
          id: '00000000-0000-0000-0000-000000000000', // Special system admin UUID
          auth0Id: payload.sub,
          email: 'system@admin.local',
          displayName: 'System Admin (M2M)',
          isActive: true,
          deletedAt: null,
          isM2M: true, // Flag to identify M2M requests
        };

        return true;
      }

      // Regular user token: Load user from local database
      const user = await this.loadUser(payload.sub!);

      // Check user is active and not deleted
      if (!user.isActive) {
        throw new UnauthorizedException('User account is deactivated');
      }

      if (user.deletedAt) {
        throw new UnauthorizedException('User account is deleted');
      }

      // Update last login timestamp (async, don't wait)
      this.updateLastLogin(user.id).catch((error) => {
        this.logger.error('Failed to update last login', error.stack, { userId: user.id });
      });

      // Attach user to request context
      (request as any).user = user;

      return true;
    } catch (error) {
      this.logger.error('Authentication failed', error.stack);

      if (error instanceof UnauthorizedException) {
        throw error;
      }

      throw new UnauthorizedException('Invalid authentication token');
    }
  }

  /**
   * Extract JWT from Authorization header
   *
   * Expected format: "Bearer {token}"
   *
   * @param request - Express request
   * @returns JWT token or null
   */
  private extractTokenFromHeader(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return null;
    }

    const [type, token] = authHeader.split(' ');
    if (type !== 'Bearer' || !token) {
      return null;
    }

    return token;
  }

  /**
   * Extract an API key from `X-API-Key` or from `Authorization: Bearer tmsk_...`
   */
  private extractApiKey(request: Request): string | null {
    const header = request.headers['x-api-key'];
    if (typeof header === 'string' && header.length > 0) {
      return header;
    }
    const bearer = this.extractTokenFromHeader(request);
    return bearer && bearer.startsWith(API_KEY_PREFIX) ? bearer : null;
  }

  /**
   * Authenticate with an API key. The request acts as the key's creator, limited
   * to the key's permissions (PermissionsGuard enforces both).
   */
  private async authenticateApiKey(plainKey: string, request: Request): Promise<boolean> {
    // Resolved lazily to keep the user domain independent of the integration domain
    const apiKeyService = this.moduleRef.get<ApiKeyValidator>(API_KEY_VALIDATOR, { strict: false });

    let key: { id: string; createdBy: string; permissions: string[] };
    try {
      key = await apiKeyService.validateApiKey(plainKey);
    } catch (error) {
      throw new UnauthorizedException(
        error instanceof UnauthorizedException ? error.message : 'Invalid API key',
      );
    }

    const user = await this.userService.getUserById(key.createdBy).catch(() => null);
    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('API key owner is not active');
    }

    (request as any).user = user;
    (request as any).apiKey = { id: key.id, permissions: key.permissions };
    return true;
  }

  /**
   * Verify JWT signature and claims
   *
   * Uses jose library for local JWT verification (zero Auth0 API calls).
   *
   * @param token - JWT token
   * @returns JWT payload
   * @throws Error if verification fails
   */
  private async verifyJWT(token: string): Promise<jose.JWTPayload> {
    const auth0Config = this.configService.getAuth0Config();

    // Get JWKS (JSON Web Key Set) from Auth0, reusing the cached key set
    const url = `https://${auth0Config.domain}/.well-known/jwks.json`;
    if (!this.jwks || this.jwks.url !== url) {
      this.jwks = {
        url,
        keySet: jose.createRemoteJWKSet(new URL(url), { cacheMaxAge: this.JWKS_CACHE_TTL * 1000 }),
      };
    }

    // Verify JWT
    const { payload } = await jose.jwtVerify(token, this.jwks.keySet, {
      issuer: auth0Config.issuer,
      audience: auth0Config.audience,
      algorithms: ['RS256'],
    });

    return payload;
  }

  /**
   * Load user from local database (with caching)
   *
   * @param auth0Id - Auth0 user ID from JWT payload
   * @returns User entity
   * @throws UnauthorizedException if user not found
   */
  private async loadUser(auth0Id: string): Promise<User> {
    const cacheKey = `user:auth0:${auth0Id}`;

    // Try cache first
    const cached = await this.cacheService.get<User>(cacheKey);
    if (cached) {
      return cached;
    }

    // Load from database
    const user = await this.userService.getUserByAuth0Id(auth0Id);
    if (!user) {
      throw new UnauthorizedException('User not found in local database');
    }

    // Cache for 5 minutes
    await this.cacheService.set(cacheKey, user, this.USER_CACHE_TTL);

    return user;
  }

  /**
   * Update user's last login timestamp
   *
   * Runs asynchronously without blocking authentication.
   *
   * @param userId - User ID
   */
  private async updateLastLogin(userId: string): Promise<void> {
    const user = await this.userService.getUserById(userId);
    user.lastLoginAt = new Date();
    // Note: This would need to be done via repository directly to avoid circular dependency
    // For now, this is a placeholder
  }
}
