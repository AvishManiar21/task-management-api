# Deployment guide

This guide deploys your own copy of the app the way the live demo runs, using only free plans:

| Part | Service | Free plan notes |
| --- | --- | --- |
| Database | [Neon](https://neon.com) PostgreSQL | No expiry. The database pauses when idle and wakes on the next connection. |
| Login | [Auth0](https://auth0.com) | Free tier is plenty for a demo |
| API | [Render](https://render.com) web service | Sleeps after about 15 minutes idle. The next request takes up to a minute. |
| Web app | Render static site | Always on |
| Cache | Render Key Value (Redis) | Optional. The API runs without it. |

Render also offers free PostgreSQL, but it's deleted 30 days after creation, which is why this guide uses Neon.

It takes about 30 minutes. You'll need a GitHub account with a fork of this repository.

1. [Create the database on Neon](#1-create-the-database-on-neon)
2. [Set up Auth0](#2-set-up-auth0)
3. [Deploy to Render](#3-deploy-to-render)
4. [Connect the pieces](#4-connect-the-pieces)
5. [Check the deployment](#5-check-the-deployment)
6. [Make yourself an admin](#6-make-yourself-an-admin)
7. [Running it day to day](#7-running-it-day-to-day)

## 1. Create the database on Neon

1. Sign up at [neon.com](https://neon.com) and create a project. Pick the region closest to where
   the API will run; the live demo uses **AWS US West (Oregon)**, next to Render's Oregon region.
2. Create a database named `task_management`, or use the default one.
3. Open **Connect** and copy the **direct** connection string. Use direct, not pooled: the hostname
   must not contain `-pooler`, because migrations need a direct connection. It looks like this:

   ```
   postgresql://USER:PASSWORD@ep-example-123456.us-west-2.aws.neon.tech/task_management?sslmode=require
   ```

   Keep it safe. In step 3 you'll split it into host, user, password and database name.

With the [Neon CLI](https://neon.com/docs/reference/neon-cli), the same steps are:

```bash
neon projects create --name task-management-api --region-id aws-us-west-2 --database task_management
neon connection-string --project-id <project-id> --database-name task_management
```

You don't need to create any tables. The API runs its migrations every time it starts.

## 2. Set up Auth0

Create a free tenant at [auth0.com](https://auth0.com). You'll create one API and two applications.

### 2a. The API

**Applications → APIs → Create API**

| Field | Value |
| --- | --- |
| Name | Task Management API |
| Identifier | `https://api.task-management.com`. This becomes `AUTH0_AUDIENCE`. Watch for stray spaces. |
| Signing algorithm | RS256 |

Then:
- **Settings:** turn on **Allow Skipping User Consent**.
- **Permissions:** add `admin:all`. Machine-to-machine (M2M) tokens need this scope to call the API.

### 2b. The web app (single-page application)

**Applications → Applications → Create Application → Single Page Web Applications**

- **Name:** Task Manager Web.
- Leave the URLs for now. You'll add the site's address in step 4.
- Add these local development URLs straight away:
  - **Allowed Callback URLs:** `http://localhost:3000`
  - **Allowed Logout URLs:** `http://localhost:3000`
  - **Allowed Web Origins:** `http://localhost:3000`
- **Connections tab:** make sure **Username-Password-Authentication** is enabled.
- Note the **Client ID**. It becomes `NEXT_PUBLIC_AUTH0_CLIENT_ID`.

### 2c. The backend app (used by the API for sign-up)

The API creates the Auth0 login when someone signs up, so it needs its own machine-to-machine app.

**Applications → Applications → Create Application → Machine to Machine**

1. Name it **Task API Backend**.
2. Authorize it for the **Auth0 Management API** with these permissions: `create:users`,
   `read:users`, `update:users` and `delete:users`.
3. Also authorize it for **Task Management API**, with the `admin:all` permission. That lets you
   get admin tokens for scripts and for step 6.
4. Optional, for testing logins from the command line: **Settings → Advanced Settings → Grant Types**,
   enable **Password**. Then, in **tenant Settings → General → API Authorization Settings**, set
   **Default Directory** to `Username-Password-Authentication`.
5. Note the **Client ID** and **Client Secret**. They become `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET`.

## 3. Deploy to Render

`render.yaml` in the repository is a Render Blueprint. It creates three things at once:

| Name | Type |
| --- | --- |
| `task-management-api` | Node web service, free plan, Oregon |
| `task-management-web` | Static site built from `web/` |
| `task-management-cache` | Key Value (Redis), free plan |

1. Sign up at [render.com](https://render.com) and connect your GitHub account.
2. **New → Blueprint**, pick your fork, and confirm the branch (`master`).
3. Render asks for every value marked `sync: false`:

| Variable | Value |
| --- | --- |
| `DATABASE_HOST` | From the Neon string: `ep-example-123456.us-west-2.aws.neon.tech` |
| `DATABASE_USERNAME` | The part before `:` after `//` |
| `DATABASE_PASSWORD` | The part between `:` and `@` |
| `DATABASE_NAME` | `task_management` |
| `AUTH0_DOMAIN` | Your tenant, for example `dev-abc123.us.auth0.com` |
| `AUTH0_AUDIENCE` | `https://api.task-management.com` |
| `AUTH0_CLIENT_ID` | Backend app client ID (2c) |
| `AUTH0_CLIENT_SECRET` | Backend app client secret (2c) |
| `CORS_ORIGINS` | `*` for now. You'll tighten it in step 4. |

The Blueprint already sets `DATABASE_SSL=true`, `NODE_ENV=production` and `AUTH_DEV_BYPASS=false`,
and it generates a random `JWT_SECRET`.

4. Click **Apply**.

What happens:
- **API:** builds with `npm install --include=dev && npm run build`. On start it runs
  `npm run migration:run && npm run start:prod`, so the schema and seed data are created on the first
  boot. Render waits for `/health` to return 200 before sending it traffic.
- **Static site:** builds with `npm install && npm run build` in `web/` and publishes `web/out`. It only
  rebuilds when files under `web/` change.

When both are live, note their addresses, for example:
- API: `https://task-management-api-xxxx.onrender.com`
- Web app: `https://task-management-web-xxxx.onrender.com`

### Point the web app at your services

The web app's built-in defaults point at the original demo's API and Auth0 tenant. Change them so it
uses yours: in Render, open **task-management-web → Environment** and add:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Your API address |
| `NEXT_PUBLIC_AUTH0_DOMAIN` | Your Auth0 tenant domain |
| `NEXT_PUBLIC_AUTH0_CLIENT_ID` | The SPA client ID from 2b |
| `NEXT_PUBLIC_AUTH0_AUDIENCE` | `https://api.task-management.com` |

These are public values that get built into the page, so they aren't secrets. Save, then click
**Manual Deploy → Deploy latest commit** to rebuild the site with them.

## 4. Connect the pieces

**Auth0:** open the SPA application from 2b and add the web app's address to each list, next to
the localhost entries:

```
Allowed Callback URLs:  http://localhost:3000, https://task-management-web-xxxx.onrender.com
Allowed Logout URLs:    http://localhost:3000, https://task-management-web-xxxx.onrender.com
Allowed Web Origins:    http://localhost:3000, https://task-management-web-xxxx.onrender.com
```

Without this, login fails with "Callback URL mismatch".

**CORS:** in Render, on **task-management-api → Environment**, set `CORS_ORIGINS` to the exact
origins allowed to call the API:

```
https://task-management-web-xxxx.onrender.com,http://localhost:3000
```

Save, then deploy the API again.

> **Check that environment changes took effect.** After editing environment variables, make sure the
> running version actually uses them. When the live demo switched databases, the first deploy after
> the change still ran with the old settings, and a second deploy fixed it. A simple check is to
> create a task and confirm it appears in the database you expect.

## 5. Check the deployment

```bash
API=https://task-management-api-xxxx.onrender.com
curl -i $API/health          # 200. The first call may take a minute while the service wakes up.
curl -i $API/ready           # 200, the database is reachable
curl -i $API/api/v1/tasks    # 401, auth is enforced
```

Then in a browser:
1. Open the web app and click **Create an account**. The password needs at least 8 characters, with
   upper and lower case letters, a number and a symbol.
2. Log in with the new account. You should land on the board.
3. Create a task, move it to IN_PROGRESS, then delete it.

## 6. Make yourself an admin

New accounts get the **Member** role. To make your account an admin, use an M2M token from the
backend app in 2c:

```bash
TOKEN=$(curl -s https://YOUR_TENANT.auth0.com/oauth/token \
  -H 'content-type: application/json' \
  -d '{"grant_type":"client_credentials","client_id":"BACKEND_CLIENT_ID","client_secret":"BACKEND_CLIENT_SECRET","audience":"https://api.task-management.com","scope":"admin:all"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

# Find your user id
curl -s "$API/api/v1/users?query=you@example.com" -H "Authorization: Bearer $TOKEN"

# Give that user the ADMIN role (00000000-0000-0000-0000-000000000001)
curl -s -X POST "$API/api/v1/users/USER_ID/roles" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"roleId":"00000000-0000-0000-0000-000000000001"}'
```

| Role | Role ID |
| --- | --- |
| Admin | `00000000-0000-0000-0000-000000000001` |
| Team lead | `00000000-0000-0000-0000-000000000002` |
| Member | `00000000-0000-0000-0000-000000000003` |
| Observer | `00000000-0000-0000-0000-000000000004` |

Remove a role with `DELETE /api/v1/users/USER_ID/roles/ROLE_ID`.

## 7. Running it day to day

**Deploying changes.** Merging to `master` triggers a new deploy when auto-deploy is on (Render →
service → Settings → Auto-Deploy). Services created through the API or CLI sometimes have it off. Then
use **Manual Deploy**, or the Render CLI:

```bash
render deploys create <service-id> --wait
```

**Migrations.** They run on every start. A failed migration stops the deploy, and Render keeps the
previous version running. On a paid plan, move `npm run migration:run` from the start command to a
pre-deploy command.

**Cold starts.** The free API sleeps when idle. The web app pings `/health` first and shows "Waking up
the server…" until it answers. An uptime monitor that calls `/health` every few minutes keeps it awake,
but it uses free instance hours.

**Logs.** Render → task-management-api → Logs, or `render logs -r <service-id>`. Logs are structured
JSON, one line per request.

**Database.** In the Neon console you can browse tables, run SQL, and branch the database to try a
migration safely. Free-plan compute and storage limits are generous for a demo; if you exceed them,
Neon suspends the compute until the next month instead of deleting data.

**Rotating secrets.** Change `AUTH0_CLIENT_SECRET` or `DATABASE_PASSWORD` in Render's environment
settings, deploy, and confirm with `/ready`.

**Other hosts.** The API is a standard Node 22 app with a Dockerfile, so it runs anywhere that runs
containers, such as Fly.io, Railway or a VPS. Set the same environment variables. The web app is plain
static files in `web/out`, which any static host can serve; [web/README.md](../web/README.md#deploy)
has Vercel steps.
