import { DataSource } from 'typeorm';
import { join } from 'path';

/**
 * Compiled TypeORM data source for running migrations from the built image.
 *
 * `ormconfig.ts` is used in development through ts-node. This file is compiled
 * by `nest build` to `dist/data-source.js`, so migrations can run in a
 * production image that has no TypeScript tooling:
 *
 *   node node_modules/typeorm/cli.js migration:run -d dist/data-source.js
 *
 * (or `npm run migration:run:prod`). Connection settings come from the same
 * DATABASE_* environment variables as the application.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST || 'localhost',
  port: parseInt(process.env.DATABASE_PORT || '5432', 10),
  username: process.env.DATABASE_USERNAME || 'postgres',
  password: process.env.DATABASE_PASSWORD || 'postgres',
  database: process.env.DATABASE_NAME || 'task_management',
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
  entities: [],
  migrations: [
    join(__dirname, 'modules', '**', 'migrations', '*.js'),
    join(__dirname, 'migrations', '*.js'),
  ],
  migrationsTableName: 'migrations',
  logging: process.env.DB_LOGGING === 'true',
  synchronize: false,
});
