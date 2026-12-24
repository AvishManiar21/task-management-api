'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DemoBoard } from '@/components/landing/DemoBoard';
import { LockingTimeline } from '@/components/landing/LockingTimeline';
import { WorkflowDiagram } from '@/components/landing/WorkflowDiagram';
import { Logo } from '@/components/Logo';
import { CountUp, Reveal } from '@/components/Reveal';
import { ServerPill } from '@/components/ServerStatus';
import { buttonClass } from '@/components/ui/Button';
import { useServerWake } from '@/hooks/useServerWake';
import { apiDocsUrl, config } from '@/lib/config';

const docs = (file: string) => `${config.githubUrl}/blob/master/${file}`;

const NAV = [
  { href: '#workflow', label: 'Workflow' },
  { href: '#locking', label: 'Locking' },
  { href: '#access', label: 'Access' },
  { href: '#numbers', label: 'Numbers' },
];

const ACCESS_COLUMNS = ['Creator', 'Assignee', 'Other member', 'Team admin', 'Viewer'];
const ACCESS: { action: string; cells: boolean[] }[] = [
  { action: 'View', cells: [true, true, true, true, true] },
  { action: 'Edit or move', cells: [true, true, false, true, false] },
  { action: 'Delete', cells: [true, false, false, true, false] },
];

const PIPELINE = [
  { name: 'AuthGuard', detail: 'Verifies the Auth0 RS256 token against the tenant’s public keys, or looks up a hashed API key.', fails: '401' },
  { name: 'PermissionsGuard', detail: 'Checks the route’s permission, such as task:update, against the user’s roles.', fails: '403' },
  { name: 'Service rules', detail: 'Row-level checks: is this user in the task’s team, and are they its creator, its assignee or a team admin?', fails: '404 / 403' },
  { name: 'Version check', detail: 'Compares the version sent with the stored one before anything is written.', fails: '409' },
  { name: 'PostgreSQL', detail: 'Parameterised TypeORM queries. Each change also writes an entry to the task’s history.', fails: '—' },
];

const LOAD = [
  { route: 'GET /health', rps: 574, p50: 29, p99: 215 },
  { route: 'GET /api/v1/tasks/:id', rps: 195, p50: 123, p99: 211 },
  { route: 'GET /api/v1/tasks', rps: 114, p50: 207, p99: 397 },
  { route: 'POST /api/v1/tasks', rps: 50, p50: 492, p99: 768 },
];

const STACK: { group: string; items: string[] }[] = [
  { group: 'API', items: ['NestJS 11', 'TypeScript', 'TypeORM', 'PostgreSQL', 'Redis', 'OpenAPI'] },
  { group: 'Auth', items: ['Auth0', 'RS256 JWT', 'PKCE', 'Hashed API keys'] },
  { group: 'Web', items: ['Next.js 16', 'React 19', 'Tailwind CSS 4'] },
  { group: 'Quality', items: ['Jest', 'Supertest', 'Vitest', 'autocannon', 'CodeQL'] },
  { group: 'Hosting', items: ['Render', 'Neon', 'GitHub Actions', 'Docker'] },
];

const STATS = [
  { value: 225, label: 'unit tests' },
  { value: 153, label: 'end-to-end tests against real Postgres and Redis' },
  { value: 62, label: 'web client tests' },
  { value: 8, label: 'checks on every pull request' },
];

export default function LandingPage() {
  const { isAuthenticated, loginWithRedirect } = useAuth0();
  const server = useServerWake();
  const logIn = () => loginWithRedirect({ appState: { returnTo: '/dashboard/' } });

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-rule bg-paper/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 sm:px-6">
          <Logo />
          <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="rounded px-2.5 py-1.5 text-sm text-slate-600 transition-colors hover:text-ink">
                {item.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <a href={config.githubUrl} className="hidden rounded px-2.5 py-1.5 text-sm text-slate-600 transition-colors hover:text-ink sm:inline-block">
              GitHub
            </a>
            {isAuthenticated ? (
              <Link href="/dashboard/" className={buttonClass('primary')}>
                Open board
              </Link>
            ) : (
              <button type="button" className={buttonClass('secondary')} onClick={logIn}>
                Log in
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="main">
        <section className="relative">
          <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[34rem] [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden="true" />
          <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
            <div className="flex animate-rise flex-wrap items-center gap-3">
              <ServerPill state={server.state} />
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">NestJS API · Next.js client · portfolio project</span>
            </div>
            <h1 className="mt-6 max-w-4xl animate-rise text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.035em] text-ink [animation-delay:80ms] sm:text-6xl lg:text-7xl">
              A task tracker, built the way production APIs are built.
            </h1>
            <p className="mt-6 max-w-2xl animate-rise text-lg leading-relaxed text-slate-600 [animation-delay:160ms]">
              Workflows enforced as state machines, access checked on every request, and optimistic locking so two people never overwrite each other.
              Running live on Render, Neon and Auth0, with 440 automated tests behind it.
            </p>
            <div className="mt-8 flex animate-rise flex-wrap items-center gap-3 [animation-delay:240ms]">
              {isAuthenticated ? (
                <Link href="/dashboard/" className={buttonClass('primary', 'px-5 py-2.5')}>
                  Go to your board
                </Link>
              ) : (
                <>
                  <Link href="/signup/" className={buttonClass('primary', 'px-5 py-2.5')}>
                    Create an account
                  </Link>
                  <button type="button" className={buttonClass('secondary', 'px-5 py-2.5')} onClick={logIn}>
                    Log in
                  </button>
                </>
              )}
              <a href={apiDocsUrl} className="px-2 text-sm font-medium text-ink underline decoration-slate-300 underline-offset-4 transition-colors hover:decoration-ink">
                API reference
              </a>
            </div>
            {server.state === 'waking' && (
              <p className="mt-4 animate-fade text-sm text-slate-500">
                The API runs on a free instance that sleeps when idle. It&apos;s starting now and will be ready within a minute.
              </p>
            )}

            <div className="mt-14 animate-rise [animation-delay:340ms]">
              <DemoBoard />
              <p className="mt-3 text-sm text-slate-500">
                Try it: start a task, cancel one without a comment, or simulate a teammate&apos;s edit and then move that card. These are the rules the API
                enforces.
              </p>
            </div>
          </div>
        </section>

        <section aria-label="At a glance" className="border-y border-rule bg-white">
          <dl className="mx-auto grid max-w-6xl grid-cols-2 px-4 sm:px-6 md:grid-cols-4 md:divide-x md:divide-rule">
            {STATS.map((stat, i) => (
              <Reveal key={stat.label} delay={i * 90} className="py-7 md:px-6 md:first:pl-0">
                <dt className="sr-only">{stat.label}</dt>
                <dd>
                  <span className="block text-4xl font-semibold tracking-tight text-ink">
                    <CountUp value={stat.value} />
                  </span>
                  <span className="mt-1 block max-w-[14rem] text-sm text-slate-600" aria-hidden="true">
                    {stat.label}
                  </span>
                </dd>
              </Reveal>
            ))}
          </dl>
        </section>

        <Chapter
          id="workflow"
          number="01"
          title="The workflow is a state machine"
          lede="Each column on the board is a workflow state, and each move is a transition the workflow defines. The API refuses anything else."
        >
          <div className="grid gap-10 lg:grid-cols-[1fr_18rem] lg:items-center">
            <div className="rounded-lg border border-slate-300 bg-white p-4 sm:p-6">
              <WorkflowDiagram />
            </div>
            <Reveal delay={150}>
              <ul className="space-y-4 text-sm leading-relaxed text-slate-700">
                <li>
                  <Key tone="ink" /> Free moves forward through the workflow.
                </li>
                <li>
                  <Key tone="accent" /> Moves that need a reason: cancelling, sending back from review, reopening. Without a comment the API returns{' '}
                  <Code>400</Code>.
                </li>
                <li>
                  A move the workflow doesn&apos;t define, such as TODO straight to DONE, also returns <Code>400</Code>.
                </li>
                <li>Workflows are data, not code: new ones with their own states and rules can be created through the API.</li>
              </ul>
            </Reveal>
          </div>
        </Chapter>

        <Chapter
          id="locking"
          number="02"
          title="Two people, one task, no lost work"
          lede="Every task carries a version number. A save has to name the version it was based on, so a stale save is rejected instead of silently overwriting someone else's change."
        >
          <LockingTimeline />
          <Reveal className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-600">
            The web app handles the <Code>409</Code> for you: it reloads the task, shows the latest version and asks you to try again.
          </Reveal>
        </Chapter>

        <Chapter
          id="access"
          number="03"
          title="Every request is checked twice"
          lede="Guards decide whether you may call a route at all. The service then decides whether you may touch this particular task."
        >
          <ol className="grid gap-px overflow-hidden rounded-lg border border-slate-300 bg-slate-300 md:grid-cols-5">
            {PIPELINE.map((step, i) => (
              <Reveal as="li" key={step.name} delay={i * 110} className="flex flex-col bg-white p-4">
                <span className="font-mono text-[11px] text-slate-500">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="mt-2 text-sm font-semibold text-ink">{step.name}</h3>
                <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-slate-600">{step.detail}</p>
                <p className="mt-3 font-mono text-[11px] text-slate-500">
                  fails with <span className={step.fails === '—' ? '' : 'font-medium text-brand-700'}>{step.fails}</span>
                </p>
              </Reveal>
            ))}
          </ol>

          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_20rem]">
            <Reveal className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
              <table className="w-full min-w-[32rem] text-sm">
                <caption className="sr-only">Who can do what with a task</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-left">
                    <th scope="col" className="px-4 py-3 font-mono text-[11px] font-normal uppercase tracking-wider text-slate-500">
                      On a task
                    </th>
                    {ACCESS_COLUMNS.map((column) => (
                      <th key={column} scope="col" className="px-3 py-3 text-center text-xs font-semibold text-slate-800">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ACCESS.map((row) => (
                    <tr key={row.action} className="border-b border-slate-100 last:border-b-0">
                      <th scope="row" className="px-4 py-3 text-left font-medium text-ink">
                        {row.action}
                      </th>
                      {row.cells.map((allowed, i) => (
                        <td key={ACCESS_COLUMNS[i]} className="px-3 py-3 text-center">
                          <span
                            role="img"
                            aria-label={allowed ? 'Allowed' : 'Not allowed'}
                            className={`inline-block h-2.5 w-2.5 rounded-full ${allowed ? 'bg-ink' : 'border border-slate-300'}`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Reveal>
            <Reveal delay={120} className="space-y-3 text-sm leading-relaxed text-slate-700">
              <p>
                Every task lives in a team. Anyone can start one and becomes its <strong className="font-semibold">Owner</strong>, then invites
                people as <strong className="font-semibold">Admin</strong>, <strong className="font-semibold">Member</strong> or{' '}
                <strong className="font-semibold">Viewer</strong> with a one-time link tied to their email.
              </p>
              <p>
                People outside a team get 404 for its tasks, as with other people&apos;s webhooks and API keys, so their existence isn&apos;t
                revealed. A team always keeps at least one owner.
              </p>
              <p>The board hides controls you can&apos;t use, but the API is what enforces the rules.</p>
            </Reveal>
          </div>
        </Chapter>

        <Chapter
          id="numbers"
          number="04"
          title="Measured, not guessed"
          lede="A load test against a production build, with real Auth0 token checks on every request: 25 connections, 20 seconds per route, zero errors."
        >
          <Reveal className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
            <table className="w-full min-w-[34rem] text-sm">
              <caption className="sr-only">Load test results</caption>
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  <th scope="col" className="px-4 py-3 text-left font-normal">
                    Route
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-normal">
                    Requests / s
                  </th>
                  <td className="hidden sm:table-cell" />
                  <th scope="col" className="px-4 py-3 text-right font-normal">
                    p50
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-normal">
                    p99
                  </th>
                </tr>
              </thead>
              <tbody className="tabular">
                {LOAD.map((row, i) => (
                  <tr key={row.route} className="border-b border-slate-100 last:border-b-0">
                    <th scope="row" className="px-4 py-3 text-left font-mono text-xs font-normal text-ink">
                      {row.route}
                    </th>
                    <td className="px-4 py-3 text-right font-medium text-ink">
                      <CountUp value={row.rps} />
                    </td>
                    <td className="hidden w-1/3 px-4 py-3 sm:table-cell" aria-hidden="true">
                      <Reveal delay={i * 100} className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <span className="block h-full rounded-full bg-ink" style={{ width: `${(row.rps / LOAD[0].rps) * 100}%` }} />
                      </Reveal>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">{row.p50} ms</td>
                    <td className="px-4 py-3 text-right text-slate-600">{row.p99} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
          <Reveal className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-500">
            Run on a laptop with <Code>npm run test:load</Code>. Creating a task is the slowest route: it checks the workflow and assignee, then writes the task and its first history entry.
          </Reveal>
        </Chapter>

        <Chapter id="stack" number="05" title="What it's made of" lede="One repository: the API, the web client, the test suites, the load test and the deployment blueprint.">
          <Reveal className="grid gap-px overflow-hidden rounded-lg border border-slate-300 bg-slate-300 sm:grid-cols-2 lg:grid-cols-5">
            {STACK.map((group) => (
              <div key={group.group} className="bg-white p-4">
                <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{group.group}</h3>
                <ul className="mt-3 space-y-1.5 text-sm text-ink">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </Reveal>
          <Reveal className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {[
              { href: config.githubUrl, label: 'Source code' },
              { href: apiDocsUrl, label: 'Swagger reference' },
              { href: docs('docs/WALKTHROUGH.md'), label: 'Walkthrough' },
              { href: docs('docs/INSTALLATION.md'), label: 'Run it locally' },
              { href: docs('docs/DEPLOYMENT.md'), label: 'Deploy your own' },
            ].map((link) => (
              <a key={link.label} href={link.href} className="font-medium text-ink underline decoration-slate-300 underline-offset-4 transition-colors hover:decoration-ink">
                {link.label}
              </a>
            ))}
          </Reveal>
        </Chapter>

        <section className="bg-ink text-paper">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 md:flex-row md:items-end md:justify-between">
            <Reveal>
              <h2 className="max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">See it with real data.</h2>
              <p className="mt-3 max-w-lg text-slate-400">
                Create an account and you get your own board on the live API. Sign-up creates your profile and your Auth0 login in one step.
              </p>
            </Reveal>
            <Reveal delay={120} className="flex flex-wrap gap-3">
              {isAuthenticated ? (
                <Link href="/dashboard/" className="inline-flex items-center rounded-md bg-paper px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-white">
                  Open your board
                </Link>
              ) : (
                <>
                  <Link href="/signup/" className="inline-flex items-center rounded-md bg-paper px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-white">
                    Create an account
                  </Link>
                  <button
                    type="button"
                    onClick={logIn}
                    className="inline-flex items-center rounded-md px-5 py-2.5 text-sm font-medium text-paper ring-1 ring-inset ring-slate-600 transition-colors hover:ring-slate-400"
                  >
                    Log in
                  </button>
                </>
              )}
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="bg-ink text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-6 text-sm sm:px-6">
          <span>TaskFlow · MIT licensed</span>
          <span className="flex gap-5">
            <a className="transition-colors hover:text-paper" href={apiDocsUrl}>
              API docs
            </a>
            <a className="transition-colors hover:text-paper" href={config.githubUrl}>
              GitHub
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}

function Chapter({ id, number, title, lede, children }: { id: string; number: string; title: string; lede: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16 border-b border-rule">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
        <Reveal className="mb-10 grid gap-4 md:grid-cols-[6rem_1fr]">
          <span className="font-mono text-sm text-brand-600">{number}</span>
          <div>
            <h2 id={`${id}-title`} className="max-w-3xl text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-4xl">
              {title}
            </h2>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-slate-600">{lede}</p>
          </div>
        </Reveal>
        <div className="md:pl-[7rem]">{children}</div>
      </div>
    </section>
  );
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-ink">{children}</code>;
}

function Key({ tone }: { tone: 'ink' | 'accent' }) {
  return (
    <svg viewBox="0 0 28 8" className="mr-1.5 inline-block h-2 w-7 align-middle" aria-hidden="true">
      <line x1="0" y1="4" x2="28" y2="4" strokeWidth="1.5" className={tone === 'ink' ? 'stroke-ink' : 'stroke-brand-600'} />
    </svg>
  );
}
