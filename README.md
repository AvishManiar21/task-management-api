# Task Management API

[![CI](https://github.com/AvishManiar21/task-management-api/actions/workflows/ci.yml/badge.svg)](https://github.com/AvishManiar21/task-management-api/actions/workflows/ci.yml)

A comprehensive, production-ready REST API for task management with advanced features including user management, RBAC, workflows, notifications, webhooks, and API key management.

**Live demo:** [Web app](https://task-management-web-8kuf.onrender.com) · [API docs (Swagger)](https://task-management-api-lm5q.onrender.com/api/docs) · Health check: [`/health`](https://task-management-api-lm5q.onrender.com/health)

> Hosted on Render's free plan, so the first request after a quiet period can take about a minute while the service wakes up.

## 🚀 Features

### Core Features
- **User Management**: Complete user lifecycle with Auth0 integration
- **Role-Based Access Control (RBAC)**: Fine-grained permissions system
- **Task Management**: Full CRUD operations with state machine workflows
- **Notifications**: Multi-channel notifications (Email, In-App, Push)
- **Webhooks**: Event-driven integrations with external services
- **API Keys**: Programmatic access with scoped permissions

### Technical Features
- **Authentication**: Auth0 OAuth2/OIDC integration
- **Database**: PostgreSQL with TypeORM
- **Caching**: Redis integration with graceful degradation
- **API Documentation**: Interactive Swagger/OpenAPI documentation
- **Monitoring**: Health checks, metrics, and distributed tracing
- **Security**: Rate limiting, input validation, SQL injection prevention
- **Testing**: Unit tests, integration tests, and property-based testing

## 📋 Table of Contents

- [Prerequisites](#prerequisites)
- [Local Quick Start](#-local-quick-start)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [API Documentation](#api-documentation)
- [Authentication](#authentication)
- [Database](#database)
- [Testing](#testing)
- [Architecture](#architecture)
- [Contributing](#contributing)
- [License](#license)

## 🔧 Prerequisites

- **Node.js**: v18+ (recommended: v20+)
- **PostgreSQL**: v14+
- **Redis**: v6+ (optional, for caching)
- **Auth0 Account**: For authentication
- **npm** or **yarn**: Package manager

## ⚡ Local Quick Start

```bash
npm install
cp .env.example .env          # then set AUTH_DEV_BYPASS=true for local use
docker compose up -d          # Postgres on 5434, Redis on 6379
npm run migration:run
docker exec -i task-management-postgres psql -U postgres -d task_management < seed-dev-user.sql
npm run build && npm run start:prod
```

- API: http://localhost:3001/api/v1 (e.g. `GET /api/v1/tasks`)
- Swagger UI: http://localhost:3001/api/docs
- Health: `/health`, `/ready`, `/health/deep`; Prometheus metrics: `/metrics`

## 📦 Installation

### 1. Clone the Repository

```bash
git clone https://github.com/yourusername/task-management-api.git
cd task-management-api
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Set Up PostgreSQL

```bash
# Create database
createdb task_management

# Or using psql
psql -U postgres
CREATE DATABASE task_management;
```

### 4. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Update `.env` with your configuration (see [Configuration](#configuration) section).

### 5. Run Database Migrations

```bash
npm run migration:run
```

### 6. Seed a Local Dev User (Optional)

Roles, permissions and the default workflow are created by the migrations. To use the
API locally without Auth0, seed a dev user and set `AUTH_DEV_BYPASS=true` in `.env`:

```bash
docker exec -i task-management-postgres psql -U postgres -d task_management < seed-dev-user.sql
```

Every request is then authenticated as that user (ADMIN role). The bypass is refused
when `NODE_ENV=production`; leave it `false` anywhere but your own machine.

## ⚙️ Configuration

### Environment Variables

Create a `.env` file in the root directory:

```env
# Server Configuration
NODE_ENV=development
PORT=3001
HOST=0.0.0.0

# Database Configuration
DATABASE_HOST=localhost
DATABASE_PORT=5434
DATABASE_USERNAME=postgres
DATABASE_PASSWORD=postgres
DATABASE_NAME=task_management
DATABASE_SSL=false

# Auth0 Configuration
AUTH0_DOMAIN=your-tenant.auth0.com
AUTH0_CLIENT_ID=your_client_id
AUTH0_CLIENT_SECRET=your_client_secret
AUTH0_AUDIENCE=https://api.task-management.com
AUTH0_ISSUER=https://your-tenant.auth0.com/

# Redis Configuration (Optional)
REDIS_HOST=localhost
REDIS_PORT=6379
CACHE_TTL=300

# Security
JWT_SECRET=your-secret-key-min-256-bits
RATE_LIMIT_DEFAULT_POINTS=1000
RATE_LIMIT_DEFAULT_DURATION=3600

# Features
ENABLE_SWAGGER_DOCS=true
LOG_LEVEL=debug
TRACING_ENABLED=false
```

### Auth0 Setup

1. **Create Auth0 Account**: Sign up at [auth0.com](https://auth0.com)

2. **Create API**:
   - Go to Applications → APIs → Create API
   - Name: Task Management API
   - Identifier: `https://api.task-management.com`
   - Signing Algorithm: RS256

3. **Create Application**:
   - Go to Applications → Applications → Create Application
   - Name: Task Management Client
   - Type: Machine to Machine
   - Authorize for Task Management API

4. **Enable Password Grant** (for user authentication):
   - Go to Application Settings → Advanced Settings → Grant Types
   - Enable "Password" grant type
   - Save Changes

5. **Set Default Directory** (if using password grant):
   - Go to Settings (tenant level) → API Authorization Settings
   - Default Directory: `Username-Password-Authentication`
   - Save

6. **Enable Management API Access** (for user creation):
   - Go to Applications → Your M2M App → APIs
   - Authorize for "Auth0 Management API"
   - Grant permissions: `create:users`, `read:users`, `update:users`

## 🚀 Running the Application

### Development Mode

```bash
npm run start:dev
```

The API will be available at: http://localhost:3001

### Production Mode

```bash
# Build the application
npm run build

# Start production server
npm run start:prod
```

### Run with Docker

`docker compose --profile app up --build` starts PostgreSQL, Redis, a one-off `migrate` container and the API on http://localhost:3001. Plain `docker compose up` (as in the quick start) still starts only PostgreSQL and Redis.

```bash
cp .env.example .env   # compose reads DATABASE_PASSWORD, Auth0 and JWT values from it
# Build the image and start everything (API waits for healthy Postgres/Redis and finished migrations)
docker compose --profile app up --build -d

# Check the API
curl http://localhost:3001/health

# Logs / stop
docker compose --profile app logs -f api
docker compose --profile app down
```

The image (`Dockerfile`) is a multi-stage `node:22-alpine` build that ships only `dist/` and production dependencies and runs as the non-root `node` user. Migrations run from the compiled data source (`dist/data-source.js`), so no TypeScript tooling is needed at runtime:

```bash
docker compose --profile app run --rm migrate   # apply pending migrations
# or, against any database:
docker run --rm -e DATABASE_HOST=... -e DATABASE_PASSWORD=... task-management-api:local \
  node node_modules/typeorm/cli.js migration:run -d dist/data-source.js
```

`DATABASE_PASSWORD`, Auth0 and `JWT_SECRET` values are read from your shell or the local `.env` file.

## 📚 API Documentation

### Swagger UI

Interactive API documentation is available at:

```
http://localhost:3001/api/docs
```

### Available Endpoints

#### Authentication
- `POST /api/v1/users/register` - Register new user
- `GET /api/v1/users/me` - Get current user profile

#### Users
- `GET /api/v1/users` - List all users
- `GET /api/v1/users/:id` - Get user by ID
- `PUT /api/v1/users/:id` - Update user
- `DELETE /api/v1/users/:id` - Soft delete user

#### Tasks
- `POST /api/v1/tasks` - Create task
- `GET /api/v1/tasks` - List tasks (with filters)
- `GET /api/v1/tasks/:id` - Get task details
- `PUT /api/v1/tasks/:id` - Update task
- `PATCH /api/v1/tasks/:id/transition` - Transition task state
- `DELETE /api/v1/tasks/:id` - Delete task

#### Workflows
- `GET /api/v1/workflows` - List workflows
- `GET /api/v1/workflows/default` - Get default workflow
- `GET /api/v1/workflows/:id` - Get workflow details

#### Notifications
- `POST /api/v1/notifications` - Send notification
- `GET /api/v1/notifications` - Get user notifications
- `GET /api/v1/notifications/unread/count` - Get unread count
- `PUT /api/v1/notifications/:id/read` - Mark as read
- `PUT /api/v1/notifications/read-all` - Mark all as read

#### API Keys
- `POST /api/v1/api-keys` - Create API key
- `GET /api/v1/api-keys` - List API keys
- `GET /api/v1/api-keys/:id` - Get API key details
- `POST /api/v1/api-keys/:id/revoke` - Revoke API key

#### Webhooks
- `POST /api/v1/webhooks/subscriptions` - Create webhook subscription
- `GET /api/v1/webhooks/subscriptions` - List subscriptions
- `GET /api/v1/webhooks/deliveries/:id` - Get delivery details

#### Health & Monitoring
- `GET /api/health` - Liveness check
- `GET /api/ready` - Readiness check
- `GET /api/health/deep` - Deep health check
- `GET /api/metrics` - Prometheus metrics

## ☁️ Deploying to Render

`render.yaml` is a Render Blueprint that creates the API web service, the web frontend (a static site built from `web/`) and a Key Value (Redis) instance. PostgreSQL runs on [Neon](https://neon.com)'s free plan, because Render's free databases expire after 30 days.

1. In the Render dashboard choose **New > Blueprint** and pick this repository.
2. Fill in the values Render asks for: `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `CORS_ORIGINS`, and `DATABASE_HOST`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` and `DATABASE_NAME` from a Neon project's direct (non-pooled) connection string. The dev login bypass is refused in production, so a real Auth0 tenant is required.
3. Deploy. Migrations (including the RBAC seed data) run before the server starts.

The Blueprint uses free plans: the web service sleeps when idle and the free database expires after 30 days. On a paid plan, move `npm run migration:run` from `startCommand` to `preDeployCommand`.

## 🔐 Authentication

### Getting an Access Token

#### For M2M (Machine-to-Machine):

```bash
curl --request POST \
  --url https://your-tenant.auth0.com/oauth/token \
  --header 'content-type: application/json' \
  --data '{
    "client_id": "YOUR_CLIENT_ID",
    "client_secret": "YOUR_CLIENT_SECRET",
    "audience": "https://api.task-management.com",
    "grant_type": "client_credentials"
  }'
```

#### For Users (Password Grant):

```bash
curl --request POST \
  --url https://your-tenant.auth0.com/oauth/token \
  --header 'content-type: application/json' \
  --data '{
    "grant_type": "password",
    "username": "user@example.com",
    "password": "SecurePass123!",
    "client_id": "YOUR_CLIENT_ID",
    "client_secret": "YOUR_CLIENT_SECRET",
    "audience": "https://api.task-management.com",
    "realm": "Username-Password-Authentication"
  }'
```

### Using the Token

Include the token in the Authorization header:

```bash
curl -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  http://localhost:3001/api/v1/tasks
```

### Using an API Key

Create a key with `POST /api/v1/api-keys` (the plain key is shown once), then send it in
`X-API-Key` or as a Bearer token:

```bash
curl -H "X-API-Key: tmsk_live_..." http://localhost:3001/api/v1/tasks
```

A key acts as the user who created it, limited to the key's permissions. A key can only be
given permissions its creator holds, and keys cannot create or change other keys.

## 🗄️ Database

### Schema

The application uses PostgreSQL with the following main tables:

- `users` - User accounts
- `roles` - Role definitions
- `permissions` - Permission definitions
- `user_roles` - User-role assignments
- `role_permissions` - Role-permission assignments
- `teams` - Team organization
- `tasks` - Task records
- `workflows` - Workflow definitions
- `workflow_states` - Workflow state definitions
- `workflow_transitions` - Valid state transitions
- `notifications` - Notification records
- `notification_preferences` - User notification settings
- `webhook_subscriptions` - Webhook configurations
- `webhook_deliveries` - Webhook delivery history
- `api_keys` - API key management

### Migrations

```bash
# Run migrations
npm run migration:run

# Revert last migration
npm run migration:revert

# Generate new migration
npm run migration:generate -- MigrationName
```

### Seeding

The migrations seed the RBAC roles and permissions and the default workflow
(To Do → In Progress → In Review → Done / Cancelled). `seed-dev-user.sql` adds a
local ADMIN user for `AUTH_DEV_BYPASS` (see Installation step 6).

## 🧪 Testing

### Run All Tests

```bash
npm test
```

### Test Coverage

```bash
npm run test:cov
```

### End-to-End Tests

```bash
npm run test:e2e
```

The suite in `test/` boots the full application against a real Postgres and Redis.
Global setup drops and recreates the `task_management_e2e` database, runs the
migrations and seeds test users; it uses Redis DB index 5 and flushes only that index.
Tokens are RS256 JWTs signed by a local key whose JWKS is served from an in-process
server (`AUTH0_JWKS_URI`, ignored in production); the Auth0 Management API is mocked.
Defaults match `docker-compose.yml` (Postgres on 5434); override with the usual
`DATABASE_*` / `REDIS_*` variables. CI runs it in `.github/workflows/e2e.yml`.

### Property-Based Tests

```bash
npm run test:pbt
```

### Load Tests

```bash
LOAD_BASE_URL=http://localhost:3001 LOAD_TOKEN=<bearer token> npm run test:load
```

`test/load/load-test.mjs` uses [autocannon](https://github.com/mcollina/autocannon) to run four
scenarios: `GET /health`, list tasks, get one task and create a task. Tasks it creates are deleted
afterwards. The API allows 100 requests per minute per IP and route, so start the target with a
higher `RATE_LIMIT_PER_ROUTE` for a throughput run. `LOAD_CONNECTIONS`, `LOAD_DURATION`, `LOAD_RATE`
and `LOAD_SCENARIOS` tune the run.

Results from 2026-12-24: production build on a Windows laptop with Postgres and Redis in Docker,
Auth0 M2M token (real JWT verification), 25 connections, 20 s per scenario:

| Scenario | req/s | p50 | p90 | p99 | Errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| `GET /health` | 574 | 29 ms | 100 ms | 215 ms | 0 |
| `GET /api/v1/tasks` | 114 | 207 ms | 260 ms | 397 ms | 0 |
| `GET /api/v1/tasks/:id` | 195 | 123 ms | 148 ms | 211 ms | 0 |
| `POST /api/v1/tasks` | 50 | 492 ms | 621 ms | 768 ms | 0 |

Against the live Render free instance (Neon database), at 1 request per second to stay under the
rate limit: p50 59 ms and p99 127 ms for listing tasks, p50 88 ms and p99 463 ms for one task.

## 🏗️ Architecture

### Project Structure

```
src/
├── common/                    # Shared utilities
│   ├── decorators/           # Custom decorators
│   ├── filters/              # Exception filters
│   ├── guards/               # Authorization guards
│   ├── interceptors/         # Request/response interceptors
│   ├── pipes/                # Validation pipes
│   └── infrastructure/       # Infrastructure services
│       ├── cache/            # Cache service
│       ├── database/         # Database configuration
│       ├── health/           # Health checks
│       ├── logger/           # Logging service
│       ├── metrics/          # Metrics collection
│       └── tracing/          # Distributed tracing
├── modules/                   # Feature modules
│   ├── user-domain/          # User management
│   │   ├── user/             # User CRUD
│   │   ├── role/             # Role management
│   │   ├── permission/       # Permission system
│   │   ├── team/             # Team organization
│   │   ├── guards/           # Auth guards
│   │   └── adapters/         # Auth0 adapter
│   ├── task-domain/          # Task management
│   │   ├── task/             # Task CRUD
│   │   ├── workflow/         # Workflow engine
│   │   ├── comment/          # Task comments
│   │   └── attachment/       # File attachments
│   ├── notification-domain/  # Notifications
│   │   ├── notification/     # Notification service
│   │   ├── preference/       # User preferences
│   │   ├── template/         # Templates
│   │   └── log/              # Delivery logs
│   └── integration-domain/   # External integrations
│       ├── webhook/          # Webhook system
│       └── api-key/          # API key management
├── migrations/               # Database migrations
├── seeds/                    # Database seeds
└── main.ts                   # Application entry point
```

### Design Patterns

- **Domain-Driven Design (DDD)**: Organized by business domains
- **Repository Pattern**: Data access abstraction
- **Service Layer**: Business logic separation
- **DTO Pattern**: Data validation and transformation
- **Adapter Pattern**: External service integration
- **Strategy Pattern**: Pluggable notification channels
- **State Machine**: Workflow state transitions

### Technologies

- **Framework**: NestJS (Node.js framework)
- **Language**: TypeScript
- **ORM**: TypeORM
- **Database**: PostgreSQL
- **Cache**: Redis
- **Authentication**: Auth0 (OAuth2/OIDC)
- **Validation**: class-validator
- **Documentation**: Swagger/OpenAPI
- **Testing**: Jest
- **Monitoring**: OpenTelemetry (optional)

## 🔒 Security

### Implemented Security Measures

- **Authentication**: OAuth2/OIDC with Auth0
- **Authorization**: RBAC with fine-grained permissions, enforced on every route by a global `PermissionsGuard`
- **Task rule**: the creator, the assignee, a team lead on the creator's or assignee's team, and admins can edit or transition a task; only the creator and admins can delete it; observers are read-only
- **Ownership**: webhook subscriptions, deliveries and API keys are visible only to their owner (others get 404)
- **Webhook SSRF protection**: targets must be HTTPS and resolve to public addresses, checked on save and before every delivery; redirects are not followed
- **Rate Limiting**: per IP and route (`RATE_LIMIT_PER_ROUTE`, default 100/min); registration is limited to 5/min
- **Input Validation**: class-validator with DTOs
- **SQL Injection Prevention**: Parameterized queries (TypeORM)
- **XSS Prevention**: Output encoding
- **CORS**: Configurable cross-origin policies
- **API Keys**: Hashed storage with scoped permissions
- **Webhook Security**: HMAC signature verification
- **Secrets Management**: Environment variables

### Best Practices

- Passwords are never stored (Auth0 handles authentication)
- API keys are hashed before storage
- Soft deletes for user data
- Audit trails for sensitive operations
- Secure session management
- Regular dependency updates

## 📊 Monitoring

### Health Checks

- `/api/health` - Basic liveness check
- `/api/ready` - Readiness check (DB, cache connectivity)
- `/api/health/deep` - Comprehensive health check

### Metrics

Prometheus-compatible metrics at `/api/metrics`:

- HTTP request duration
- HTTP request count
- Active connections
- Database query performance
- Cache hit/miss rates

### Logging

Structured JSON logging with configurable levels:

```env
LOG_LEVEL=debug  # debug, info, warn, error
```

## 🤝 Contributing

Contributions are welcome! Please follow these guidelines:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Code Style

- Follow TypeScript best practices
- Use ESLint and Prettier (run `npm run lint`)
- Write tests for new features
- Update documentation as needed

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [NestJS](https://nestjs.com/) - Progressive Node.js framework
- [Auth0](https://auth0.com/) - Authentication platform
- [TypeORM](https://typeorm.io/) - ORM for TypeScript
- [PostgreSQL](https://www.postgresql.org/) - Database

## 📞 Support

For questions or issues:

- Open an issue on GitHub
- Check the [API Documentation](http://localhost:3001/api/docs)
- Review the [Architecture](#architecture) section

## 🗺️ Roadmap

- [ ] GraphQL API support
- [ ] Real-time notifications with WebSockets
- [ ] File upload and storage (S3 integration)
- [ ] Advanced analytics and reporting
- [ ] Mobile SDK (iOS/Android)
- [ ] Kubernetes deployment manifests
- [ ] Performance benchmarks

---

**Built with ❤️ using NestJS and TypeScript**
