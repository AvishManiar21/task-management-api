import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@common/config/config.service';
import helmet from 'helmet';
import compression from 'compression';

/**
 * Applies the middleware, pipes, prefix and versioning the API runs with.
 *
 * Shared by `main.ts` and the end-to-end tests so both exercise the same
 * request pipeline.
 */
export function configureApp(app: INestApplication): INestApplication {
  const corsConfig = app.get(ConfigService).getCorsConfig();

  // Security headers and response compression
  app.use(helmet());
  app.use(compression());

  app.enableCors({
    origin: corsConfig.origins,
    credentials: corsConfig.credentials,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID', 'traceparent'],
  });

  // DTO validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip properties that don't have decorators
      forbidNonWhitelisted: true, // Throw error if non-whitelisted properties
      transform: true, // Transform payloads to DTO instances
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // /api/v1/... for the API; probes and metrics stay at the root
  app.setGlobalPrefix('api', {
    exclude: ['health', 'ready', 'health/deep', 'metrics'],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  return app;
}
