# Walkthrough

A guided tour of what the app does: first through the web app, then directly against the API.
You can follow it on the [live demo](https://task-management-web-8kuf.onrender.com) or on your own
copy ([installation](INSTALLATION.md), [deployment](DEPLOYMENT.md)).

- [Part 1: The web app](#part-1-the-web-app)
- [Part 2: The API with curl](#part-2-the-api-with-curl)
- [Part 3: Things worth trying](#part-3-things-worth-trying)

> The live API sleeps when idle. If the page says "Waking up the server…", give it up to a minute.

## Part 1: The web app

### 1. Create an account

1. Open the web app and click **Create an account**.
2. Enter your name, email and a password. The password needs 15 to 72 characters, which is
   the password policy of the Auth0 tenant. A short phrase is easiest. The form checks this as you type.
3. Submit. The API creates your user record and your Auth0 login in one step, and gives you the
   **Member** role.

Behind the scenes this calls `POST /api/v1/users/register`. It's the only API route that works
without logging in, and it's limited to 5 attempts a minute per IP.

### 2. Log in

Click **Log in**. You're sent to Auth0's sign-in page, and after signing in you come back to the
**board** at `/dashboard/`.

The web app never sees your password. Auth0 handles it, and the app receives a short-lived access
token (an RS256 JWT). Every API call sends that token, and the API checks it against Auth0's public keys.

### 3. Your team

The first time you log in you have no team yet, so the app asks you to **start a team**. Name it and
you become its **Owner**. If someone already invited you, the invite appears at the top instead:
click **Join team**.

Open the **Team** page to manage it:

- **Invite someone:** enter their email and pick a role, then click **Create link** and send them
  the link. It only works for that email address, expires in 7 days and is shown only once. If they
  already have an account, the invite also appears in their app.
- **Members:** change someone's role from the drop-down, or remove them. Removing someone unassigns
  their open tasks in this team.
- **Pending invites:** revoke a link that hasn't been used yet.
- **Rename** or, as an owner, **delete** the team.

| Role | What it can do |
| --- | --- |
| Owner | Everything an admin can do, plus managing admins and owners, and deleting the team |
| Admin | Invites people, manages members and viewers, and can change or delete any task |
| Member | Creates tasks, and changes the ones they created or are assigned |
| Viewer | Sees every task. Changes nothing. Good for clients |

A team always keeps at least one owner. To leave a team you own, make someone else an owner first.

You can belong to several teams. Switch between them with the team name next to the logo, or create
another one from the Team page.

### 4. The board

The board shows the tasks of the team you're in, with one column per workflow state: **TODO**, **IN_PROGRESS**, **IN_REVIEW**, **DONE** and
**CANCELLED**. Use the filters at the top to switch between **All tasks**, **Assigned to me** and
**Created by me**.

### 5. Create a task

Click **+ New task** and fill in:

| Field | Notes |
| --- | --- |
| Title | Required |
| Description | Optional |
| Priority | Low, Medium (default), High or Urgent |
| Due date | Optional |
| Assignee | A member of the team who can edit tasks, or Unassigned |

Click **Create task**. It appears in **TODO**, the workflow's starting state.

### 6. Open, edit and move a task

Click a task card to open its details panel.

- **Edit details:** change the title, description, priority, due date or assignee.
- **Move task:** pick the next state. Only moves the workflow allows are offered:

  | From | Allowed moves |
  | --- | --- |
  | TODO | IN_PROGRESS, CANCELLED* |
  | IN_PROGRESS | IN_REVIEW, CANCELLED* |
  | IN_REVIEW | DONE, back to IN_PROGRESS*, CANCELLED* |
  | DONE | reopen to TODO* |

  \* These moves need a comment explaining why. The web app asks for one, and the API rejects the move
  without it.

- **Delete task:** asks you to confirm first. Deleting is a soft delete, so the task disappears from
  the board but its history is kept.

If someone else changed the task while you had it open, the API answers `409 Conflict`. The app then
reloads the task and asks you to try again, so neither change is silently lost.

### 7. Who can do what

The interface hides buttons you're not allowed to use, and the API enforces the same rules. Inside a
team, owners, admins and members can create tasks. For an existing task:

| Action on a task | Its creator (member) | Its assignee (member) | Other member | Team owner or admin | Viewer |
| --- | :---: | :---: | :---: | :---: | :---: |
| View | ✓ | ✓ | ✓ | ✓ | ✓ |
| Edit or move | ✓ | ✓ | | ✓ | |
| Delete | ✓ | | | ✓ | |

People outside the team can't see its tasks at all.

There are also account-wide roles. **Member** is the default. **Team lead** can also edit tasks of
people on their account team. **Observer** is read only everywhere. **Admin** is the platform
administrator and acts as an owner in every team.

### 8. Notifications and profile

- **Notifications** (`/notifications/`) lists in-app notifications with an unread count. Mark one,
  or all, as read.
- **Profile** (`/profile/`) shows your name, email, your teams with your role in each, and your
  account role.

### 9. Log out

**Log out** ends both the app session and the Auth0 session.

## Part 2: The API with curl

Everything the web app does is an API call, so you can do the same from a terminal. The interactive
alternative is Swagger UI at `/api/docs`: click **Authorize**, paste a token, and use **Try it out**
on any endpoint.

```bash
API=https://task-management-api-lm5q.onrender.com   # or http://localhost:3001
```

The examples use `python` to pull single fields out of JSON responses. [jq](https://jqlang.github.io/jq/)
works just as well.

### Get a token

**Local development with `AUTH_DEV_BYPASS=true`:** skip this. Every request already runs as the
local admin, so leave out the `Authorization` header in the commands below.

**Machine-to-machine (scripts, admin tasks):** use the backend M2M app's credentials from
[deployment step 2c](DEPLOYMENT.md#2c-the-backend-app-used-by-the-api-for-sign-up). M2M tokens need
the `admin:all` scope, and the API treats them as a built-in system administrator.

```bash
TOKEN=$(curl -s https://YOUR_TENANT.auth0.com/oauth/token \
  -H 'content-type: application/json' \
  -d '{"grant_type":"client_credentials","client_id":"CLIENT_ID","client_secret":"CLIENT_SECRET","audience":"https://api.task-management.com","scope":"admin:all"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")
```

**As a user:** this needs the Password grant enabled on the backend app (deployment step 2c, item 4).

```bash
TOKEN=$(curl -s https://YOUR_TENANT.auth0.com/oauth/token \
  -H 'content-type: application/json' \
  -d '{"grant_type":"password","username":"you@example.com","password":"YOUR_PASSWORD","client_id":"CLIENT_ID","client_secret":"CLIENT_SECRET","audience":"https://api.task-management.com","realm":"Username-Password-Authentication"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

curl -s $API/api/v1/users/me -H "Authorization: Bearer $TOKEN"
```

Without a token, protected routes return `401`:

```bash
curl -i $API/api/v1/tasks          # HTTP/1.1 401 Unauthorized
```

### Sign up a user

```bash
curl -s -X POST $API/api/v1/users/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"new.person@example.com","password":"Str0ng!Passphrase","name":"New Person"}'
```

`201` means the user was created. A password that misses a rule returns `400` with the reason; an
email that's already registered returns `409`.

### Look at the workflow

```bash
curl -s $API/api/v1/workflows/default -H "Authorization: Bearer $TOKEN"
```

The response lists the `states` (TODO, IN_PROGRESS and so on, each with an `id`) and the allowed
`transitions` (`fromStateId` → `toStateId`, with `requiresComment`). You'll need a state `id` to move
a task.

### Create a task

```bash
TASK=$(curl -s -X POST $API/api/v1/tasks \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Write the release notes","priority":"HIGH","tags":["docs"]}')
echo "$TASK"
TASK_ID=$(echo "$TASK" | python -c "import sys,json;print(json.load(sys.stdin)['id'])")
```

The new task starts in the workflow's initial state (TODO), with `version: 1`. It goes into your
first team, or a new personal team if you have none. To pick one, send `"workspaceId"`; tokens for
machine-to-machine clients must always send it.

Optional fields include `description`, `assigneeId`, `dueDate` (ISO 8601), `tags`, `customFields`
(any JSON object), `parentTaskId` (for subtasks) and `estimatedHours`.

### List and filter tasks

```bash
curl -s "$API/api/v1/tasks?page=1&pageSize=20" -H "Authorization: Bearer $TOKEN"
curl -s "$API/api/v1/tasks?priority=HIGH" -H "Authorization: Bearer $TOKEN"
curl -s "$API/api/v1/tasks?assigneeId=USER_ID&isCompleted=false" -H "Authorization: Bearer $TOKEN"
```

The response has `tasks`, `total`, `page` and `pageSize`. The maximum `pageSize` is 100. You only see
tasks from teams you belong to; add `workspaceId=...` for one team. Other filters are `creatorId`,
`workflowId`, `currentStateId` and `parentTaskId`.

### Teams and invites

```bash
# Create a team (you become its owner)
TEAM_ID=$(curl -s -X POST $API/api/v1/workspaces -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"name":"Design studio"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['id'])")

# Invite someone; the response includes "token" once
curl -s -X POST $API/api/v1/workspaces/$TEAM_ID/invites -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"email":"sam@example.com","role":"MEMBER"}'

# As the invitee: accept the link's token
curl -s -X POST $API/api/v1/invites/accept -H "Authorization: Bearer $THEIR_TOKEN" \
  -H 'Content-Type: application/json' -d '{"token":"TOKEN_FROM_THE_LINK"}'

# Members, and changing a role
curl -s $API/api/v1/workspaces/$TEAM_ID/members -H "Authorization: Bearer $TOKEN"
curl -s -X PATCH $API/api/v1/workspaces/$TEAM_ID/members/USER_ID -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"role":"ADMIN"}'
```

A role change that would leave the team without an owner returns `409`. Someone outside the team
gets `404` for the team and its tasks.

### Update a task, with its version

Updates must include the task's current `version`. This is optimistic locking: it stops two people
overwriting each other's changes.

```bash
VERSION=$(curl -s $API/api/v1/tasks/$TASK_ID -H "Authorization: Bearer $TOKEN" \
  | python -c "import sys,json;print(json.load(sys.stdin)['version'])")

curl -s -X PUT $API/api/v1/tasks/$TASK_ID \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"priority\":\"URGENT\",\"version\":$VERSION}"
```

Send the same request again with the old version and you get `409 Conflict`, because the task has
moved on to the next version. Leave `version` out and you get `400`.

### Move a task through the workflow

Use the IN_PROGRESS state `id` from the workflow response:

```bash
VERSION=$(curl -s $API/api/v1/tasks/$TASK_ID -H "Authorization: Bearer $TOKEN" \
  | python -c "import sys,json;print(json.load(sys.stdin)['version'])")

curl -s -X PATCH $API/api/v1/tasks/$TASK_ID/transition \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"toStateId\":\"IN_PROGRESS_STATE_ID\",\"version\":$VERSION}"
```

A move the workflow doesn't allow, such as TODO → DONE, returns `400`. Moves marked
`requiresComment`, such as cancelling or reopening, also return `400` unless the body includes
`"comment":"why"`.

### Delete a task

```bash
curl -i -X DELETE $API/api/v1/tasks/$TASK_ID -H "Authorization: Bearer $TOKEN"   # 204 No Content
```

### Notifications

```bash
curl -s $API/api/v1/notifications -H "Authorization: Bearer $TOKEN"
curl -s $API/api/v1/notifications/unread/count -H "Authorization: Bearer $TOKEN"
curl -s -X PUT $API/api/v1/notifications/read-all -H "Authorization: Bearer $TOKEN"
```

### API keys

Scripts can use an API key instead of an Auth0 token. A key acts as the user who created it, limited
to the permissions given to the key.

```bash
curl -s -X POST $API/api/v1/api-keys \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"CI script","permissions":["task:read"]}'
```

The plain key is shown **only once** in the response. Store it, then send it in a header:

```bash
curl -s $API/api/v1/tasks -H "X-API-Key: tmsk_live_..."
```

Check the exact request body in Swagger under **API Keys**.

### Webhooks

Subscribe a URL to events, for example to post to a chat channel when a task is created:

```bash
curl -s -X POST $API/api/v1/webhooks/subscriptions \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com/hooks/tasks","events":["task.created"]}'
```

The rules:
- Targets must use HTTPS and resolve to a public address, so the server can't be used to reach
  internal systems.
- Each delivery is signed with HMAC using the subscription's secret, so the receiver can check it came
  from this API.
- Failed deliveries are retried. You can view them with `GET /webhooks/subscriptions/:id/deliveries`.

The full body format is in Swagger under **Webhooks**.

### Health and metrics

These routes have no `/api/v1` prefix and need no token:

```bash
curl -s $API/health        # liveness: the process is up
curl -s $API/ready         # readiness: database reachable
curl -s $API/health/deep   # detailed component checks
curl -s $API/metrics       # Prometheus metrics
```

## Part 3: Things worth trying

These show the parts of the design that a quick look misses:

1. **Optimistic locking.** Open the same task in two browser tabs. Edit it in one, then try to edit it
   in the other. The second tab is told the task changed instead of silently overwriting it.
2. **Workflow rules.** Try to move a TODO task straight to DONE through the API. It's refused, because
   the workflow has no such transition. Then try cancelling a task without a comment: also refused.
3. **Access control.** Create a second account. As that user, try to delete a task the first user
   created: `403`. Make the second user an Observer, and the edit buttons disappear.
4. **Rate limiting.** Send sign-up requests in a quick loop. After 5 in a minute the API answers `429`.
5. **Graceful degradation.** Locally, stop Redis with `docker stop task-management-redis`. The API logs
   that the cache is unavailable and keeps serving requests.
6. **Load.** Run `npm run test:load` against a local production build and compare with the results in
   the [README](../README.md#testing).

## Known gaps

Things the code doesn't do yet, so you're not surprised:

- **Some Auth0 sign-up errors come back as `502`.** For example, a password Auth0 considers too common
  returns `502` instead of a clearer `400`.
- **Comments and attachments** exist in the data model but have no API routes yet.
- **Invites aren't emailed.** The app gives the owner or admin a link to send themselves. If the
  invitee already has an account, the invite also appears in their app.
