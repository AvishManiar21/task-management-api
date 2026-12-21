import { Module, Global } from '@nestjs/common';
import { CacheModule as NestCacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import KeyvRedis from '@keyv/redis';
import { Keyv } from 'keyv';
import { CacheService } from './cache.service';

/**
 * CacheModule
 *
 * Global module providing caching infrastructure with Redis backend.
 *
 * Features:
 * - Redis-backed cache storage for production
 * - In-memory fallback for development
 * - Configurable TTL defaults
 * - Type-safe CacheService wrapper
 * - Graceful degradation on Redis failure
 *
 * Environment Configuration:
 * - REDIS_HOST - Redis host (default: 'localhost')
 * - REDIS_PORT - Redis port (default: 6379)
 * - REDIS_PASSWORD - Redis password (optional)
 * - REDIS_DB - Redis database index (default: 0)
 * - CACHE_TTL - Default TTL in seconds (default: 300)
 *
 * Usage in Domain Modules:
 * ```typescript
 * @Injectable()
 * export class UserService {
 *   constructor(private readonly cacheService: CacheService) {}
 *
 *   async getUserProfile(userId: string): Promise<UserProfile> {
 *     return this.cacheService.wrap(
 *       `user:${userId}:profile`,
 *       () => this.userRepo.findById(userId),
 *       300 // 5 minute TTL
 *     );
 *   }
 * }
 * ```
 */
@Global()
@Module({
  imports: [
    NestCacheModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const redisHost = configService.get<string>('REDIS_HOST', 'localhost');
        const redisPort = configService.get<number>('REDIS_PORT', 6379);
        const redisPassword = configService.get<string>('REDIS_PASSWORD');
        const redisDb = configService.get<number>('REDIS_DB', 0);
        const ttl = configService.get<number>('CACHE_TTL', 300); // 5 minutes default

        // Use in-memory cache for development without Redis
        const nodeEnv = configService.get<string>('NODE_ENV', 'development');
        if (nodeEnv === 'development' && !redisHost) {
          return {
            ttl: ttl * 1000, // milliseconds
          };
        }

        // Redis-backed Keyv store (cache-manager v6)
        const auth = redisPassword ? `:${encodeURIComponent(redisPassword)}@` : '';
        const redisStore = new KeyvRedis(
          {
            url: `redis://${auth}${redisHost}:${redisPort}/${redisDb}`,
            // Fail cache calls immediately while disconnected instead of queueing them,
            // so requests fall through to the database rather than hanging.
            disableOfflineQueue: true,
            socket: {
              connectTimeout: 5000,
              // Keep reconnecting (capped backoff) so the cache recovers when Redis returns
              reconnectStrategy: (retries: number) => Math.min(retries * 200, 5000),
            },
          },
          { throwOnConnectError: false, throwErrors: false },
        );
        const keyv = new Keyv({ store: redisStore, namespace: 'tm' });

        // An 'error' event without a listener crashes the process. Log and carry on:
        // with throwErrors=false cache reads miss and callers fall back to the database.
        let lastLogged = 0;
        const onRedisError = (error: Error) => {
          const now = Date.now();
          if (now - lastLogged > 30000) {
            lastLogged = now;
            console.error(`Redis cache unavailable, serving without cache: ${error.message}`);
          }
        };
        redisStore.client.on('error', onRedisError); // socket-level errors
        redisStore.on('error', onRedisError);
        keyv.on('error', onRedisError);

        return {
          stores: [keyv],
          ttl: ttl * 1000, // milliseconds
        };
      },
    }),
  ],
  providers: [CacheService],
  exports: [CacheService, NestCacheModule],
})
export class CacheModule {}
