#!/usr/bin/env node
/**
 * HTTP load test for the API, built on autocannon.
 *
 *   LOAD_BASE_URL=http://localhost:3001 LOAD_TOKEN=<bearer token> npm run test:load
 *
 * Scenarios (each runs for LOAD_DURATION seconds with LOAD_CONNECTIONS connections):
 *   health      GET  /health                 no auth, no database
 *   list-tasks  GET  /api/v1/tasks           auth + paginated database read
 *   get-task    GET  /api/v1/tasks/:id       auth + single-row read
 *   create-task POST /api/v1/tasks           auth + write (deleted afterwards)
 *
 * The API rate-limits each IP to RATE_LIMIT_PER_ROUTE requests a minute (100 by
 * default), so start the target with a higher limit or the run measures 429s.
 * LOAD_RATE caps requests per second per connection, for runs against a
 * deployment that keeps the default limit. LOAD_SCENARIOS=health,get-task picks
 * a subset.
 */
import autocannon from 'autocannon';

const base = (process.env.LOAD_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
const token = process.env.LOAD_TOKEN;
const duration = Number(process.env.LOAD_DURATION || 20);
const connections = Number(process.env.LOAD_CONNECTIONS || 25);
const rate = process.env.LOAD_RATE ? Number(process.env.LOAD_RATE) : undefined;
const only = process.env.LOAD_SCENARIOS ? process.env.LOAD_SCENARIOS.split(',') : null;
const TITLE = `load-test ${Date.now()}`;

if (!token) {
  console.error('Set LOAD_TOKEN to a bearer token for the target API.');
  process.exit(1);
}

const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function api(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

function bench(opts) {
  return new Promise((resolve, reject) =>
    autocannon({ connections, duration, connectionRate: rate, ...opts }, (err, result) =>
      err ? reject(err) : resolve(result),
    ),
  );
}

async function cleanup() {
  let removed = 0;
  for (;;) {
    const page = await api('GET', '/api/v1/tasks?pageSize=100');
    const mine = page.tasks.filter((t) => t.title === TITLE);
    if (mine.length === 0) break;
    for (const t of mine) {
      await api('DELETE', `/api/v1/tasks/${t.id}`);
      removed++;
    }
  }
  return removed;
}

async function main() {
  console.log(
    `Target ${base} | ${connections} connections | ${duration}s per scenario` +
      (rate ? ` | max ${rate} req/s per connection` : ''),
  );

  const seed = await api('POST', '/api/v1/tasks', { title: TITLE });

  const scenarios = [
    { name: 'health', url: `${base}/health` },
    { name: 'list-tasks', url: `${base}/api/v1/tasks?pageSize=20`, headers },
    { name: 'get-task', url: `${base}/api/v1/tasks/${seed.id}`, headers },
    {
      name: 'create-task',
      url: `${base}/api/v1/tasks`,
      method: 'POST',
      headers,
      body: JSON.stringify({ title: TITLE, priority: 'LOW' }),
    },
  ].filter((s) => !only || only.includes(s.name));

  const rows = [];
  try {
    for (const { name, ...opts } of scenarios) {
      const r = await bench(opts);
      rows.push({
        scenario: name,
        'req/s': Math.round(r.requests.average),
        'p50 ms': r.latency.p50,
        'p90 ms': r.latency.p90,
        'p99 ms': r.latency.p99,
        'max ms': r.latency.max,
        requests: r.requests.total,
        'non-2xx': r.non2xx,
        errors: r.errors + r.timeouts,
      });
      console.log(`${name}: ${r.requests.total} requests`);
    }
    console.table(rows);
  } finally {
    console.log(`Cleaned up ${await cleanup()} task(s).`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
