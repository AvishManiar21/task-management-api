# Task Management API

[![CI](https://github.com/AvishManiar21/task-management-api/actions/workflows/ci.yml/badge.svg)](https://github.com/AvishManiar21/task-management-api/actions/workflows/ci.yml)
[![E2E](https://github.com/AvishManiar21/task-management-api/actions/workflows/e2e.yml/badge.svg)](https://github.com/AvishManiar21/task-management-api/actions/workflows/e2e.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A production-style task management backend built with NestJS, plus a Next.js web client (TaskFlow).
Teams create tasks, move them through workflows, and work under role-based access rules. Login is
handled by Auth0.

**Live demo:** [Web app](https://task-management-web-8kuf.onrender.com) ·
[API docs (Swagger)](https://task-management-api-lm5q.onrender.com/api/docs) ·
[Health check](https://task-management-api-lm5q.onrender.com/health)

> Hosted on free plans. The API sleeps when idle, so the first request can take up to a minute while it
> wakes up. The web app shows "Waking up the server…" while it waits.

![TaskFlow landing page](docs/images/landing.png)

## Documentation

| Guide | What it covers |
| --- | --- |
| [Installation](docs/INSTALLATION.md) | Running the API and web app on your machine, configuration, tests, troubleshooting |
| [Deployment](docs/DEPLOYMENT.md) | Setting up Neon, Auth0 and Render from scratch, the way the live demo runs |
| [Walkthrough](docs/WALKTHROUGH.md) | A guided tour of the web app and the API, with `curl` examples |
| [Web client](web/README.md) | The Next.js front end: pages, scripts, environment variables |

## Features

**Tasks and workflows**
- Create, edit, move and delete tasks with priority, assignee, due date, tags, custom fields and subtasks.
- Workflows are state machines. The default one is TODO → IN_PROGRESS → IN_REVIEW → DONE, with CANCELLED.
  Moves the workflow doesn't define are rejected, and some, such as cancelling, require a comment.
- Every change is recorded in a task history.
- Optimistic locking: each update sends the task's `version`, so two people can't silently overwrite
  each other. A stale version returns `409 Conflict`.

**Teams (workspaces)**
- Anyone signed in can create a team and becomes its **Owner**. Each team has its own board,
  members and roles, and nobody outside it can see its tasks (they get `404`, so a team's
  existence doesn't leak).
- Team roles: **Owner**, **Admin**, **Member** and **Viewer** (read only, for clients and stakeholders).
- Invite by link: an owner or admin invites an email address with a role and gets a one-time link.
  The link works only for that address, expires after 7 days, and only a hash of it is stored.
  Invites also show up in the invitee's inbox in the app.
- Safeguards: only owners manage admins and owners, a team always keeps at least one owner, and
  removing someone unassigns their open tasks in that team.
- Webhooks only receive events from teams their owner belongs to.

**Users and access control**
- Sign-up through the API creates both the user record and the Auth0 login.
- Account roles: **Admin** (platform administrator, acts as an owner in every team), **Team lead**,
  **Member** and **Observer** (read only everywhere). New users get Member.
- Task rule inside a team: owners and admins can change anything. Members can edit or move tasks
  they created or are assigned (and a team lead can for people on their team), and delete the ones
  they created. Viewers and Observers can only read.

**Integrations**
- Webhooks with HMAC-signed payloads and automatic retries. Targets must be HTTPS public
  addresses, which is checked on save and before every delivery to prevent SSRF.
- API keys for scripts and other services. Keys are hashed at rest and limited to the creator's permissions.
- In-app notifications with read state and per-user preferences.

**Operations**
- `/health`, `/ready` and `/health/deep` checks, plus Prometheus metrics at `/metrics`.
- Structured JSON logs and optional OpenTelemetry tracing.
- Rate limiting per IP and route (100 requests a minute by default, 5 a minute for sign-up).
- Redis cache that degrades gracefully: the API keeps working if Redis is down.

## Tech stack

| Layer | Tools |
| --- | --- |
| API | NestJS 11, TypeScript, TypeORM, PostgreSQL, Redis, class-validator, Swagger/OpenAPI |
| Auth | Auth0 (RS256 JWTs, Universal Login with PKCE, Management API for sign-up) |
| Web | Next.js 16 (static export), React 19, Tailwind CSS 4, `@auth0/auth0-react` |
| Testing | Jest (unit and property-based), Jest + Supertest e2e against real Postgres and Redis, Vitest, autocannon |
| CI | GitHub Actions: lint, type-check, unit tests with coverage, build, Docker build, e2e, CodeQL, GitGuardian |
| Hosting | Render (API web service, static site, Key Value), Neon (PostgreSQL), Auth0 |

## Architecture

```mermaid
flowchart LR
    U[Browser] -->|static files| W[TaskFlow web app<br/>Render static site]
    U -->|login, PKCE| A[Auth0]
    W -->|Bearer JWT| API[NestJS API<br/>Render web service]
    API -->|verify JWT via JWKS| A
    API -->|create users| A
    API --> DB[(PostgreSQL<br/>Neon)]
    API --> R[(Redis<br/>Render Key Value)]
    API -->|signed webhooks| X[External services]
```

The API is organised by business domain:

```
src/
├── common/                 Shared infrastructure: config, cache, database, health, logging,
│                           metrics, tracing, security (rate limits), filters and pipes
├── modules/
│   ├── user-domain/        Users, roles, permissions, teams, Auth0 adapter, auth guards
│   ├── task-domain/        Tasks, workflows, history, dependencies, templates
│   ├── notification-domain/ Notifications, preferences, templates, delivery log
│   └── integration-domain/ Webhooks, API keys, integration events
├── migrations/             Schema migrations (also seed roles, permissions and the default workflow)
└── main.ts                 Bootstrap: Swagger, CORS, validation, versioning (/api/v1)
web/                        TaskFlow, the Next.js client
test/                       End-to-end suite and load test
```

Every request passes a global `AuthGuard` (verifies the JWT or API key) and then a
`PermissionsGuard` (checks the route's required permission). Services then apply row-level rules,
such as who may edit a given task.

## Quick start

Local development without an Auth0 account. Requires Node 22 and Docker.

```bash
git clone https://github.com/AvishManiar21/task-management-api.git
cd task-management-api
npm install
cp .env.example .env              # then set DATABASE_PASSWORD and AUTH_DEV_BYPASS=true
docker compose up -d              # PostgreSQL on 5434, Redis on 6379
npm run migration:run
docker exec -i task-management-postgres psql -U postgres -d task_management < seed-dev-user.sql
npm run start:dev                 # http://localhost:3001
```

Open http://localhost:3001/api/docs to try the API. With `AUTH_DEV_BYPASS=true`, every request runs
as a local admin user, so no token is needed. See the [installation guide](docs/INSTALLATION.md) for
details, the web app, and running with real Auth0.

## API overview

All routes are under `/api/v1` and need a Bearer token or API key, except sign-up and the health
checks. The full, interactive reference is in [Swagger](https://task-management-api-lm5q.onrender.com/api/docs).

| Area | Routes |
| --- | --- |
| Users | `POST /users/register` (public), `GET /users/me`, `GET /users`, `GET/PUT/DELETE /users/:id`, `GET /users/:id/activity` |
| Teams (workspaces) | `GET/POST /workspaces`, `GET/PATCH/DELETE /workspaces/:id`, `GET /workspaces/:id/members`, `PATCH/DELETE /workspaces/:id/members/:userId`, `GET/POST /workspaces/:id/invites`, `DELETE /workspaces/:id/invites/:inviteId` |
| Invites | `GET /invites`, `POST /invites/preview`, `POST /invites/accept`, `POST /invites/:id/accept`, `POST /invites/:id/decline` |
| Account roles | `GET/POST /users/:id/roles`, `DELETE /users/:id/roles/:roleId`, `GET/POST /users/teams`, `POST /users/:id/team` |
| Tasks | `GET/POST /tasks`, `GET/PUT/DELETE /tasks/:id`, `PATCH /tasks/:id/transition` |
| Workflows | `GET/POST /workflows`, `GET /workflows/default`, `GET/DELETE /workflows/:id`, `GET /workflows/:workflowId/states/:stateId/transitions` |
| Notifications | `GET/POST /notifications`, `GET /notifications/unread/count`, `PUT /notifications/:id/read`, `PUT /notifications/read-all`, `GET/PUT /preferences` |
| Webhooks | `GET/POST /webhooks/subscriptions`, `GET/PUT/DELETE /webhooks/subscriptions/:id`, `POST /webhooks/subscriptions/:id/regenerate-secret`, deliveries |
| API keys | `GET/POST /api-keys`, `GET/PUT/DELETE /api-keys/:id`, `POST /api-keys/:id/revoke` |
| Health | `GET /health`, `GET /ready`, `GET /health/deep`, `GET /metrics` (no `/api/v1` prefix) |

## Testing

```bash
npm test             # unit tests (225)
npm run test:cov     # with coverage
npm run test:e2e     # end-to-end against real Postgres and Redis (153 tests)
npm run test:load    # load test (see below)
cd web && npm test   # web client tests (62)
```

The e2e suite boots the whole application. It signs its own RS256 tokens with a local key and mocks
only the Auth0 Management API, so the real auth and permission code paths are exercised. CI runs
everything on every pull request.

**Load test**, from 2026-12-24: production build on a laptop, real Auth0 JWT verification,
25 connections, 20 seconds per scenario, 0 errors:

| Scenario | req/s | p50 | p99 |
| --- | ---: | ---: | ---: |
| `GET /health` | 574 | 29 ms | 215 ms |
| `GET /api/v1/tasks` | 114 | 207 ms | 397 ms |
| `GET /api/v1/tasks/:id` | 195 | 123 ms | 211 ms |
| `POST /api/v1/tasks` | 50 | 492 ms | 768 ms |

Against the live free-tier deployment, at 1 request per second: p50 59 ms and p99 127 ms for listing tasks.
How to run it is in the [installation guide](docs/INSTALLATION.md#load-test).

## Security

- Auth0 OAuth2/OIDC with RS256 tokens verified against the tenant's JWKS. Passwords are never stored by the API.
- Permission checks on every route, plus row-level rules for tasks, webhooks and API keys. Other
  users' webhooks and keys return 404.
- Input validation on every DTO and parameterised queries through TypeORM.
- Rate limiting, configurable CORS, HMAC-signed webhooks with SSRF protection, and hashed API keys.
- The local login bypass (`AUTH_DEV_BYPASS`) is rejected when `NODE_ENV=production`.
- CodeQL and GitGuardian scan every pull request.

## License

MIT. See [LICENSE](LICENSE).
