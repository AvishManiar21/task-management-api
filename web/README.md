# TaskFlow web client

A small Next.js front end for the Task Management API in this repository. It signs users in with Auth0, shows their tasks on a board grouped by workflow state, and lets them create, edit, move and delete tasks within the API's access rules.

- **Live API:** https://task-management-api-lm5q.onrender.com ([Swagger docs](https://task-management-api-lm5q.onrender.com/api/docs))
- **Stack:** Next.js (App Router, static export), React, TypeScript, Tailwind CSS, `@auth0/auth0-react`, Vitest + Testing Library

## Pages

| Route | What it does |
| --- | --- |
| `/` | Landing page: what the project is, tech stack, API status, links to docs and GitHub, log in / sign up |
| `/signup/` | Sign-up form that calls `POST /api/v1/users/register`, with the API's password rules checked client-side |
| `/dashboard/` | Task board, one column per workflow state; filters (all / assigned to me / created by me); create dialog; detail drawer with edit, state transition and delete |
| `/notifications/` | Notification list with unread count, mark one or all as read |
| `/profile/` | Name, email, team and roles from `/users/me` and `/users/:id/roles` |

All data is fetched in the browser, so the build is plain static files in `out/`.

### Behaviour worth knowing

- **Sleeping API.** The API runs on a free Render instance that sleeps when idle. The app pings `/health` first and shows "Waking up the server…" instead of an error while it starts (up to about a minute).
- **Accounts.** A person must sign up through this app before logging in. Sign-up creates both the API user and the Auth0 login. If someone authenticates with Auth0 but has no API profile, the app says so and points them to the sign-up page.
- **Access rule.** Creator, assignee, a team lead on their team, or an admin can edit and move a task; only the creator or an admin can delete it; observers are read-only. The UI hides actions the user can't take (see `src/lib/permissions.ts`), and still handles a `403` from the API.
- **Concurrent edits.** Updates and transitions send the task `version`. On a `409` the app reloads the task and asks the user to try again.

## Run locally

Requires Node 22.

```bash
cd web
cp .env.example .env.local   # defaults already point at the live API and Auth0 tenant
npm install
npm run dev                  # http://localhost:3000
```

Use port 3000: it is the origin registered in the Auth0 application.

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Static export to `out/` |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript rules) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests (API client error mapping, permission helper, board logic, sign-up form) |

### Environment variables

All are public values that end up in the browser bundle. Defaults live in `src/lib/config.ts`.

| Variable | Default |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `https://task-management-api-lm5q.onrender.com` |
| `NEXT_PUBLIC_AUTH0_DOMAIN` | `dev-xjfci05q1gj7ucoa.us.auth0.com` |
| `NEXT_PUBLIC_AUTH0_CLIENT_ID` | `pGsZLm0SDuSopw0vpMqraw3zr04hUNVg` |
| `NEXT_PUBLIC_AUTH0_AUDIENCE` | `https://api.task-management.com` |

## Deploy

The app is a static site. Pick one host:

**Vercel**

1. Import the GitHub repository.
2. Set **Root Directory** to `web`. Framework preset: Next.js. No other settings are needed.
3. Optionally set the `NEXT_PUBLIC_*` variables above.

**Render static site**

1. New → Static Site → this repository.
2. Root directory: `web`. Build command: `npm install && npm run build`. Publish directory: `out` (that is `web/out` from the repository root).
3. Optionally set the `NEXT_PUBLIC_*` variables.

**After deploying**, two settings outside this folder must include the new origin (for example `https://taskflow.vercel.app`):

1. **Auth0** → Applications → the SPA application → add the origin to **Allowed Callback URLs**, **Allowed Logout URLs** and **Allowed Web Origins**. Without this, login fails with a callback mismatch.
2. **API CORS** → on the API service, set `CORS_ORIGINS` to a comma-separated list of exact origins, e.g. `http://localhost:3000,https://taskflow.vercel.app`. The API splits this value into a list, so a lone `*` is matched literally and no browser origin is allowed.

### Sessions and reloads

The Auth0 SDK keeps tokens in memory and restores the session on reload with silent authentication. Browsers that block third-party cookies can drop the session on reload; logging in again restores it.
