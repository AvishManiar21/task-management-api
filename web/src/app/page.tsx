'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { ServerPill } from '@/components/ServerStatus';
import { buttonClass } from '@/components/ui/Button';
import { useServerWake } from '@/hooks/useServerWake';
import { apiDocsUrl, config } from '@/lib/config';

const FEATURES = [
  { title: 'Workflow board', body: 'Tasks move through the API’s workflow states. Each column is a state; each move is a validated transition.' },
  { title: 'Role-based access', body: 'Creator, assignee, team lead and admin rules are enforced by the API and reflected in the UI.' },
  { title: 'Auth0 sign-in', body: 'Universal Login with Authorization Code + PKCE. The API validates RS256 access tokens on every call.' },
  { title: 'Notifications', body: 'In-app notifications with an unread count, read state and mark-all-as-read.' },
];

const STACK = {
  API: ['NestJS', 'TypeScript', 'PostgreSQL', 'TypeORM', 'Redis', 'Auth0 JWT', 'OpenAPI'],
  Web: ['Next.js', 'React', 'Tailwind CSS', '@auth0/auth0-react', 'Vitest'],
  Ops: ['Render', 'GitHub Actions', 'Docker Compose'],
};

export default function LandingPage() {
  const { isAuthenticated, loginWithRedirect } = useAuth0();
  const server = useServerWake();

  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 via-white to-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Logo />
        <nav aria-label="Site" className="flex items-center gap-1 sm:gap-2">
          <a href={apiDocsUrl} className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline-block">
            API docs
          </a>
          <a href={config.githubUrl} className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline-block">
            GitHub
          </a>
          {isAuthenticated ? (
            <Link href="/dashboard/" className={buttonClass('primary')}>
              Open board
            </Link>
          ) : (
            <button type="button" className={buttonClass('ghost')} onClick={() => loginWithRedirect({ appState: { returnTo: '/dashboard/' } })}>
              Log in
            </button>
          )}
        </nav>
      </header>

      <main id="main">
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
          <ServerPill state={server.state} />
          <h1 className="mt-5 max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            A task board on top of a production-style NestJS API.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-600">
            TaskFlow is the web client for a task management microservice: workflows with validated state transitions, role-based access control,
            optimistic locking and notifications — all behind Auth0.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {isAuthenticated ? (
              <Link href="/dashboard/" className={buttonClass('primary', 'px-5 py-2.5')}>
                Go to your board
              </Link>
            ) : (
              <>
                <Link href="/signup/" className={buttonClass('primary', 'px-5 py-2.5')}>
                  Create an account
                </Link>
                <button
                  type="button"
                  className={buttonClass('secondary', 'px-5 py-2.5')}
                  onClick={() => loginWithRedirect({ appState: { returnTo: '/dashboard/' } })}
                >
                  Log in
                </button>
              </>
            )}
            <a href={apiDocsUrl} className={buttonClass('ghost', 'px-5 py-2.5')}>
              Explore the API →
            </a>
          </div>
          {server.state === 'waking' && (
            <p className="mt-4 text-sm text-slate-500">The API sleeps when idle on its free instance; it is starting up now and will be ready in under a minute.</p>
          )}
        </section>

        <section aria-labelledby="features" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <h2 id="features" className="sr-only">
            Features
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <h3 className="font-semibold text-slate-900">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{feature.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="stack" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
            <h2 id="stack" className="text-lg font-semibold">
              Tech stack
            </h2>
            <dl className="mt-5 grid gap-6 sm:grid-cols-3">
              {Object.entries(STACK).map(([group, items]) => (
                <div key={group}>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">{group}</dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {items.map((item) => (
                      <span key={item} className="rounded-md bg-white/10 px-2 py-1 text-xs font-medium text-slate-100">
                        {item}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-slate-500 sm:px-6">
          <span>TaskFlow · MIT licensed</span>
          <span className="flex gap-4">
            <a className="hover:text-slate-800" href={apiDocsUrl}>
              API docs
            </a>
            <a className="hover:text-slate-800" href={config.githubUrl}>
              Source on GitHub
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
