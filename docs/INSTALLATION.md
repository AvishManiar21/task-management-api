# Installation guide

This guide gets the API and the TaskFlow web app running on your machine. It covers:

1. [Prerequisites](#1-prerequisites)
2. [Get the code](#2-get-the-code)
3. [Start PostgreSQL and Redis](#3-start-postgresql-and-redis)
4. [Configure the API](#4-configure-the-api)
5. [Create the database schema](#5-create-the-database-schema)
6. [Run the API](#6-run-the-api)
7. [Run the web app](#7-run-the-web-app)
8. [Use real Auth0 locally (optional)](#8-use-real-auth0-locally-optional)
9. [Run everything in Docker (optional)](#9-run-everything-in-docker-optional)
10. [Run the tests](#10-run-the-tests)
11. [Configuration reference](#11-configuration-reference)
12. [Troubleshooting](#12-troubleshooting)

To put the app online instead, see the [deployment guide](DEPLOYMENT.md).

## 1. Prerequisites

| Tool | Version | Why |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 22 (LTS) | API and web app. The API runs on Node 18 or later, but CI, Docker and the web app use 22. |
| npm | 9 or later | Comes with Node |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Any recent | Runs PostgreSQL 16 and Redis 7 for you |
| [Git](https://git-scm.com/) | Any | Clone the repository |

You don't need an Auth0 account for local development. The API has a development login bypass,
covered in step 4. You do need Auth0 to use the web app's login or to test real tokens, covered in step 8.

If you'd rather not use Docker, install PostgreSQL 14+ and Redis 6+ yourself and point the
`DATABASE_*` and `REDIS_*` settings at them. Redis is optional: the API runs without it, just
without caching.

## 2. Get the code

```bash
git clone https://github.com/AvishManiar21/task-management-api.git
cd task-management-api
npm install
```

## 3. Start PostgreSQL and Redis

`docker-compose.yml` defines both. Compose reads the database password from `.env`, so create
that file first:

```bash
cp .env.example .env
docker compose up -d
docker compose ps        # both should show "healthy" after a few seconds
```

| Service | Container | Port on your machine |
| --- | --- | --- |
| PostgreSQL 16 | `task-management-postgres` | **5434**, not 5432, so it doesn't clash with a local Postgres |
| Redis 7 | `task-management-redis` | 6379 |

Data is kept in Docker volumes, so it survives restarts. Stop the containers with `docker compose stop`,
or use `docker compose down -v` to also delete the data.

## 4. Configure the API

Open `.env` and change these values. Everything else can stay as it is for now.

```env
# Pick any password. Compose uses it to create the database user on first start.
DATABASE_PASSWORD=postgres

# Log every request in as a local admin user, so you don't need Auth0 tokens.
AUTH_DEV_BYPASS=true

# No tracing collector runs locally.
TRACING_ENABLED=false
```

`DATABASE_PASSWORD` only takes effect the first time the Postgres container starts. If you change it
later, run `docker compose down -v` to recreate the database.

`AUTH_DEV_BYPASS` is for your own machine only. When `NODE_ENV=production`, the API rejects
every request that relies on it.

## 5. Create the database schema

```bash
npm run migration:run
```

The migrations create every table and seed:
- the four roles (Admin, Team lead, Member, Observer) and their permissions
- the default workflow (TODO → IN_PROGRESS → IN_REVIEW → DONE, plus CANCELLED)
- a system user that machine-to-machine (M2M) tokens act as

Then add the local admin user that the login bypass signs in as:

```bash
docker exec -i task-management-postgres psql -U postgres -d task_management < seed-dev-user.sql
```

On Windows PowerShell, which doesn't support `<`, use:

```powershell
Get-Content seed-dev-user.sql | docker exec -i task-management-postgres psql -U postgres -d task_management
```

## 6. Run the API

```bash
npm run start:dev        # restarts on file changes
```

Or, for a production build:

```bash
npm run build
npm run start:prod
```

Check that it works:

| URL | Expect |
| --- | --- |
| http://localhost:3001/health | `200`, the process is up |
| http://localhost:3001/ready | `200`, the database is reachable |
| http://localhost:3001/api/docs | Swagger UI, where you can call any endpoint from the browser |
| http://localhost:3001/api/v1/tasks | `200` with an empty task list, signed in through the bypass |

```bash
curl http://localhost:3001/api/v1/users/me    # shows "Local Dev" with the ADMIN role
```

## 7. Run the web app

The web app lives in `web/` and is a separate Node project.

```bash
cd web
cp .env.example .env.local
npm install
npm run dev              # http://localhost:3000
```

By default it talks to the **live** API and Auth0 tenant, so you can log in with an account from the
live demo straight away. Keep port 3000: it's the address registered with Auth0.

To point it at your local API instead, set this in `web/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

The web app always logs in through Auth0, because the bypass only exists in the API. With a local API,
the person logging in must also exist in your local database, so use step 8 for that setup.

Other scripts in `web/`: `npm run build` (static export to `web/out`), `npm run lint`,
`npm run typecheck` and `npm test`.

## 8. Use real Auth0 locally (optional)

Do this when you want to test real tokens or sign-up against your own tenant. You need an Auth0
tenant set up as in [deployment guide step 2](DEPLOYMENT.md#2-set-up-auth0). Then, in `.env`:

```env
AUTH_DEV_BYPASS=false
AUTH0_DOMAIN=your-tenant.us.auth0.com
AUTH0_AUDIENCE=https://api.task-management.com
AUTH0_CLIENT_ID=<backend M2M app client id>        # used to create users at sign-up
AUTH0_CLIENT_SECRET=<backend M2M app client secret>
```

Restart the API. Requests now need a token. Getting one is shown in the
[walkthrough](WALKTHROUGH.md#get-a-token).

## 9. Run everything in Docker (optional)

The `app` profile also builds the API image, runs migrations in a one-off container, and starts the
API on port 3001:

```bash
docker compose --profile app up --build -d
curl http://localhost:3001/health
docker compose --profile app logs -f api
docker compose --profile app down
```

The API container runs with `NODE_ENV=production`, so the login bypass is off and you need real
Auth0 values in `.env` (step 8). The image is a multi-stage `node:22-alpine` build that runs as a
non-root user and ships only compiled code and production dependencies.

## 10. Run the tests

### Unit tests

```bash
npm test                 # 225 tests
npm run test:cov         # with a coverage report in coverage/
npm run test:pbt         # property-based tests only
npm run lint:check       # ESLint
npx tsc --noEmit         # type-check
```

### End-to-end tests

The e2e suite boots the full application against the Docker Postgres and Redis from step 3.

```bash
npm run test:e2e         # 153 tests
```

What it does:
- **Database:** drops and recreates a separate `task_management_e2e` database, so your development
  data is safe. It refuses to run against a database whose name doesn't end in `_e2e` or `_test`.
- **Redis:** uses database index 5 and flushes only that index.
- **Tokens:** signs real RS256 tokens with a local key and serves the matching public keys from a
  small in-process server.
- **Auth0:** only the Auth0 Management API is mocked.

It reads `DATABASE_PASSWORD` from your shell or from `.env`.

### Web tests

```bash
cd web && npm test       # 62 tests
```

### Load test

`test/load/load-test.mjs` uses [autocannon](https://github.com/mcollina/autocannon). It runs four
scenarios: health, list tasks, get one task and create a task. Tasks it creates are deleted at the end.

The API allows 100 requests a minute per IP and route, so for a throughput test start the API with
a much higher limit. Use a production build with the login bypass off and real Auth0 values in
`.env` (step 8), so token checks are part of what's measured:

```bash
# terminal 1: production build with a raised rate limit
npm run build
NODE_ENV=production AUTH_DEV_BYPASS=false RATE_LIMIT_PER_ROUTE=100000000 npm run start:prod

# terminal 2: run the load test with a real token
LOAD_BASE_URL=http://localhost:3001 LOAD_TOKEN=<access token> npm run test:load
```

Options:

| Variable | Default | Meaning |
| --- | --- | --- |
| `LOAD_CONNECTIONS` | 25 | Concurrent connections |
| `LOAD_DURATION` | 20 | Seconds per scenario |
| `LOAD_RATE` | unlimited | Max requests per second per connection |
| `LOAD_SCENARIOS` | all | Comma-separated subset: `health,list-tasks,get-task,create-task` |

Against a deployment that keeps the normal limit, stay under it with
`LOAD_CONNECTIONS=1 LOAD_RATE=1`.

## 11. Configuration reference

The API reads environment variables, from `.env` locally. `.env.example` lists all of them; these
are the ones you're most likely to change:

| Variable | Default | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` turns on stricter checks and refuses the login bypass |
| `PORT` / `HOST` | `3001` / `0.0.0.0` | Where the API listens |
| `CORS_ORIGINS` | `*` | Comma-separated list of allowed browser origins, or `*` for any |
| `DATABASE_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD`, `_NAME` | local Docker values | PostgreSQL connection |
| `DATABASE_SSL` | `false` | Set `true` for hosted databases such as Neon |
| `DATABASE_POOL_MAX` | `10` | Maximum database connections |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | Redis cache. The API keeps working without it. |
| `CACHE_TTL` | `300` | Cache lifetime in seconds |
| `AUTH0_DOMAIN` | | Your tenant, for example `dev-abc123.us.auth0.com` |
| `AUTH0_AUDIENCE` | `https://api.task-management.com` | The Auth0 API identifier tokens must be issued for |
| `AUTH0_CLIENT_ID` / `AUTH0_CLIENT_SECRET` | | Backend M2M app, used to create Auth0 users at sign-up |
| `AUTH_DEV_BYPASS` | `false` | Local only: every request acts as the seeded dev user |
| `JWT_SECRET` | | Required. Any long random string. |
| `RATE_LIMIT_PER_ROUTE` / `RATE_LIMIT_TTL_SECONDS` | `100` / `60` | Requests allowed per IP, per route, per window |
| `WEBHOOK_RETRY_INTERVAL_MS` | `60000` | How often failed webhook deliveries are retried. `0` turns retries off. |
| `WEBHOOK_ALLOW_PRIVATE_URLS` | `false` | Local testing only: allow webhooks to private addresses |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `TRACING_ENABLED` | `true` | OpenTelemetry tracing. Set `false` unless a collector is running. |
| `ENABLE_SWAGGER_DOCS` | `true` | Serve Swagger UI at `/api/docs` |

The web app's settings are in [web/README.md](../web/README.md#environment-variables).

## 12. Troubleshooting

**`docker compose up` fails with "DATABASE_PASSWORD" required.**
Compose reads the password from `.env`. Run `cp .env.example .env` first.

**`ECONNREFUSED ...:5434` when running migrations or starting the API.**
The Postgres container isn't running. Start it with `docker compose up -d` and check with `docker compose ps`.

**`password authentication failed for user "postgres"`.**
`DATABASE_PASSWORD` in `.env` doesn't match the password the container was first created with. Either
put the old one back, or recreate the database with `docker compose down -v && docker compose up -d`.
`down -v` deletes the local data.

**Every request returns `401 Unauthorized` locally.**
Either set `AUTH_DEV_BYPASS=true` and restart, or send a valid Auth0 token. With the bypass on, also make
sure `seed-dev-user.sql` was loaded.

**Every request returns `401` with "AUTH_DEV_BYPASS is not allowed in production".**
`NODE_ENV=production` and the bypass can't be combined. The API starts, but it refuses every
authenticated request. Turn one of them off.

**`403 Forbidden` on a task.**
The access rule is working: only the creator, the assignee, their team lead or an admin may change a task,
and only the creator or an admin may delete it.

**`400` with "version must not be less than 1" on update or move.**
`PUT /tasks/:id` and `PATCH /tasks/:id/transition` need the task's current `version` in the body. Read
it from `GET /tasks/:id` first.

**`409 Conflict` on update.**
Someone changed the task since you read it. Fetch it again and retry with the new `version`.

**`429 Too Many Requests`.**
The rate limit is 100 requests a minute per IP and route, and 5 a minute for sign-up. Wait a minute, or
raise `RATE_LIMIT_PER_ROUTE` locally.

**Browser shows a CORS error.**
Add the page's origin to `CORS_ORIGINS`, for example `http://localhost:3000`, or use `*` for local
development, then restart the API.

**Login in the web app fails with "Callback URL mismatch".**
The page's address isn't registered in the Auth0 SPA application. Run the web app on
`http://localhost:3000`, or add your address under Allowed Callback URLs, Logout URLs and Web Origins.

**Sign-up returns `502`.**
Auth0 rejected the user, often because the password is too common or the backend M2M app lacks the
`create:users` permission. Try a stronger password and check the app's Management API permissions.

**Redis errors in the log.**
The API logs "Redis cache unavailable, serving without cache" and carries on. Start Redis to bring caching back.
