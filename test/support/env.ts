import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse } from 'dotenv';

/**
 * Environment for the end-to-end suite. Values already set in the environment
 * win, so CI can point the suite at its own Postgres and Redis.
 */
const defaults: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_HOST: 'localhost',
  DATABASE_PORT: '5434',
  DATABASE_USERNAME: 'postgres',
  DATABASE_NAME: 'task_management_e2e',
  DATABASE_POOL_MAX: '5',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  REDIS_DB: '5',
  AUTH0_DOMAIN: 'e2e-tenant.example',
  AUTH0_CLIENT_ID: 'e2e-client',
  AUTH0_CLIENT_SECRET: 'e2e-secret',
  AUTH0_AUDIENCE: 'https://api.task-management.test',
  JWT_SECRET: 'e2e-only-secret',
  TRACING_ENABLED: 'false',
  LOG_LEVEL: 'error',
  WEBHOOK_RETRY_INTERVAL_MS: '0',
  WEBHOOK_ALLOW_PRIVATE_URLS: 'false',
  // The suite sends far more requests per route than a client would
  RATE_LIMIT_PER_ROUTE: '100000',
};

export function applyE2eEnv(): void {
  for (const [key, value] of Object.entries(defaults)) {
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
    }
  }
  // The database password is not hardcoded: CI sets it, and locally it is
  // read from the developer's .env (the same one docker compose uses).
  // An empty value is allowed (CI uses a trust-auth database).
  if (process.env.DATABASE_PASSWORD === undefined) {
    const envFile = join(__dirname, '..', '..', '.env');
    const local = existsSync(envFile) ? parse(readFileSync(envFile)) : {};
    if (!local.DATABASE_PASSWORD) {
      throw new Error('Set DATABASE_PASSWORD (or add it to .env) to run the e2e suite');
    }
    process.env.DATABASE_PASSWORD = local.DATABASE_PASSWORD;
  }
  // Never let the suite authenticate through the development bypass
  process.env.AUTH_DEV_BYPASS = 'false';
}
