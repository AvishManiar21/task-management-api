import { Module, Global } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { MetricsModule } from '../metrics/metrics.module';
import { LoggerModule } from '../logging/logger.module';

/**
 * SecurityModule
 *
 * Global module providing security infrastructure using @nestjs/throttler.
 *
 * Features:
 * - Rate limiting for abuse prevention
 * - IP-based rate limiting (automatic)
 * - Configurable per-endpoint limits via @Throttle() decorator
 * - Redis support for distributed rate limiting (when configured)
 *
 * Rate Limit Configuration:
 * - Default: 1000 requests per minute per IP
 * - Custom limits via @Throttle() decorator
 *
 * Usage:
 * ```typescript
 * // Custom rate limits for specific endpoints
 * @Controller('auth')
 * export class AuthController {
 *   @Post('login')
 *   @Throttle({ default: { limit: 5, ttl: 60000 } }) // 5 attempts per minute
 *   async login() { ... }
 * }
 * ```
 *
 * Future Enhancements:
 * - Redis-backed storage for distributed rate limiting
 * - Per-user rate limiting (requires custom storage)
 * - CORS configuration
 * - Helmet security headers (already in main.ts)
 * - CSRF protection
 * - Content Security Policy (CSP)
 *
 * Complies with:
 * - SECURITY-11: Rate limiting for abuse prevention
 */
@Global()
@Module({
  imports: [
    // A single throttler: every named throttler applies to every route, so a
    // "strict" one here capped the whole API at 10 requests/minute. Tighter limits
    // for sensitive routes are set per route with @Throttle({ default: {...} }).
    ThrottlerModule.forRootAsync({
      inject: [NestConfigService],
      useFactory: (config: NestConfigService) => [
        {
          name: 'default',
          ttl: Number(config.get('RATE_LIMIT_TTL_SECONDS', 60)) * 1000,
          limit: Number(config.get('RATE_LIMIT_PER_ROUTE', 100)), // per IP, per route
        },
      ],
    }),
    MetricsModule,
    LoggerModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
  exports: [],
})
export class SecurityModule {}
