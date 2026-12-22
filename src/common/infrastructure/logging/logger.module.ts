import { Module, Global } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import { LoggerService } from './logger.service';

/**
 * LoggerModule
 *
 * Global module providing structured logging infrastructure using Pino.
 *
 * Features:
 * - Pino-based structured JSON logging (5-10x faster than Winston)
 * - Automatic PII redaction with built-in support
 * - Environment-based configuration
 * - Request/response automatic logging
 * - Correlation ID tracking
 * - Pretty-print for development, JSON for production
 *
 * Environment Configuration:
 * - NODE_ENV - Environment (development, staging, production)
 * - LOG_LEVEL - Log level (debug, info, warn, error) - default: info
 *
 * PII Redaction:
 * - Automatically redacts sensitive fields: password, token, apiKey, secret, keyHash, etc.
 * - Redacts authorization headers
 * - Safe for production logging
 *
 * Usage in Services:
 * ```typescript
 * import { Logger } from '@nestjs/common';
 *
 * @Injectable()
 * export class UserService {
 *   private readonly logger = new Logger(UserService.name);
 *
 *   async createUser(dto: CreateUserDto) {
 *     this.logger.log('Creating user', { email: dto.email });
 *     // ... implementation
 *   }
 * }
 * ```
 *
 * Benefits over Winston:
 * - 5-10x better performance
 * - Automatic request correlation IDs
 * - Built-in redaction support
 * - Better TypeScript integration
 * - Lower memory footprint
 *
 * Complies with:
 * - SECURITY-03: Application-level logging with PII redaction
 * - US-060: Security logging for encryption events
 */
@Global()
@Module({
  imports: [
    PinoLoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL || 'info',
        transport:
          process.env.NODE_ENV !== 'production'
            ? {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  translateTime: 'SYS:standard',
                  ignore: 'pid,hostname',
                  singleLine: false,
                },
              }
            : undefined,
        // PII redaction - automatically removes sensitive data
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.body.password',
            'req.body.token',
            'req.body.secret',
            'req.body.apiKey',
            '*.password',
            '*.token',
            '*.secret',
            '*.apiKey',
            '*.keyHash',
            '*.hash',
            '*.plainKey',
            '*.webhookSecret',
            '*.authorization',
            '*.accessToken',
            '*.refreshToken',
            '*.idToken',
            '*.clientSecret',
            '*.privateKey',
          ],
          remove: true,
        },
        // Automatic request context
        customProps: (req: any) => ({
          traceId: req.headers['x-request-id'] || req.id,
          userId: req.user?.id,
        }),
        // Customize what gets logged per request
        customSuccessMessage: (req: any, _res: any) => {
          return `${req.method} ${req.url} completed`;
        },
        customErrorMessage: (req: any, res: any, err: any) => {
          return `${req.method} ${req.url} failed: ${err.message}`;
        },
      },
    }),
  ],
  providers: [LoggerService], // Keep for backward compatibility
  exports: [PinoLoggerModule, LoggerService],
})
export class LoggerModule {}
