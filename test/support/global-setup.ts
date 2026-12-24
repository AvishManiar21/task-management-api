import { Client } from 'pg';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { join } from 'path';
import { applyE2eEnv } from './env';
import { ROLE, TEAM, USERS, WORKSPACE_ID, SeedUser } from './fixtures';

/**
 * Recreates the e2e database, runs the real migrations, seeds the test users
 * and empties the e2e Redis index.
 */
export default async function globalSetup(): Promise<void> {
  applyE2eEnv();
  const env = process.env;
  const database = env.DATABASE_NAME!;
  if (!/_e2e$|_test$/.test(database)) {
    throw new Error(`Refusing to recreate database "${database}": its name must end in _e2e or _test`);
  }

  const connection = {
    host: env.DATABASE_HOST,
    port: Number(env.DATABASE_PORT),
    user: env.DATABASE_USERNAME,
    password: env.DATABASE_PASSWORD,
  };

  const admin = new Client({ ...connection, database: 'postgres' });
  await admin.connect();
  try {
    await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [database]);
    await admin.query(`DROP DATABASE IF EXISTS "${database}"`);
    await admin.query(`CREATE DATABASE "${database}"`);
  } finally {
    await admin.end();
  }

  const root = join(__dirname, '..', '..');
  const dataSource = new DataSource({
    type: 'postgres',
    ...connection,
    username: connection.user,
    database,
    migrations: [
      join(root, 'src', 'modules', '**', 'migrations', '*.ts'),
      join(root, 'src', 'migrations', '*.ts'),
    ],
    migrationsTableName: 'migrations',
  });
  await dataSource.initialize();
  try {
    await dataSource.runMigrations({ transaction: 'each' });
    await seed(dataSource);
  } finally {
    await dataSource.destroy();
  }

  const redis = new Redis({
    host: env.REDIS_HOST,
    port: Number(env.REDIS_PORT),
    password: env.REDIS_PASSWORD || undefined,
    db: Number(env.REDIS_DB),
    lazyConnect: true,
  });
  await redis.connect();
  await redis.flushdb(); // only the e2e index
  await redis.quit();
}

async function seed(ds: DataSource): Promise<void> {
  await ds.query(`INSERT INTO teams (id, name, description) VALUES ($1, 'Alpha', 'e2e team alpha'), ($2, 'Beta', 'e2e team beta')`, [
    TEAM.alpha,
    TEAM.beta,
  ]);
  for (const user of Object.values(USERS) as SeedUser[]) {
    await ds.query(
      `INSERT INTO users (id, auth0_id, email, email_verified, name, display_name, team_id, is_active)
       VALUES ($1, $2, $3, TRUE, $4, $4, $5, $6)`,
      [user.id, user.sub, user.email, user.name, user.team ? TEAM[user.team] : null, user.active ?? true],
    );
    if (user.role) {
      await ds.query(`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES ($1, $2, $3)`, [
        user.id,
        ROLE[user.role],
        USERS.admin.id,
      ]);
    }
  }
  // One shared workspace, so the task access rules run as they did before workspaces
  await ds.query(`INSERT INTO workspaces (id, name, created_by) VALUES ($1, 'E2E', $2)`, [WORKSPACE_ID, USERS.admin.id]);
  for (const user of Object.values(USERS) as SeedUser[]) {
    const role = user.id === USERS.admin.id ? 'OWNER' : 'MEMBER';
    await ds.query(`INSERT INTO workspace_members (workspace_id, user_id, role, added_by) VALUES ($1, $2, $3, $4)`, [
      WORKSPACE_ID,
      user.id,
      role,
      USERS.admin.id,
    ]);
  }
}
