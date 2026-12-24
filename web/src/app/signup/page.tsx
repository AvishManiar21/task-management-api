'use client';

import { useAuth0 } from '@auth0/auth0-react';
import Link from 'next/link';
import { useState } from 'react';
import { Logo } from '@/components/Logo';
import { useApi } from '@/components/Providers';
import { ServerPill } from '@/components/ServerStatus';
import { SignupForm } from '@/components/SignupForm';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useServerWake } from '@/hooks/useServerWake';

const STEPS = [
  { title: 'Your profile is created', body: 'The API stores your user record and gives you the Member role.' },
  { title: 'Your Auth0 login is created', body: 'Through the Auth0 Management API. The app never stores your password.' },
  { title: 'You log in', body: 'Auth0’s sign-in page returns a short-lived token that the API checks on every request.' },
];

export default function SignupPage() {
  const api = useApi();
  const server = useServerWake();
  const { loginWithRedirect } = useAuth0();
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);

  const logIn = (email?: string) =>
    loginWithRedirect({ appState: { returnTo: '/dashboard/' }, authorizationParams: email ? { login_hint: email } : undefined });

  return (
    <div className="min-h-dvh">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <ServerPill state={server.state} />
        </div>
      </header>
      <main id="main" className="mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1fr_24rem] lg:gap-20 lg:pt-20">
        <div className="max-w-md animate-rise">
          {registeredEmail ? (
            <div className="space-y-5">
              <h1 className="text-3xl font-semibold tracking-[-0.025em]">You&apos;re in.</h1>
              <Alert tone="success" title="Account created">
                Your account for <strong>{registeredEmail}</strong> is ready. Log in with the same email and password to open your board.
              </Alert>
              <Button className="w-full py-2.5" onClick={() => logIn(registeredEmail)}>
                Continue to log in
              </Button>
            </div>
          ) : (
            <>
              <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Sign up</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">Create your account</h1>
              <p className="mt-3 text-slate-600">Sign up here first. It creates your profile in the API and your Auth0 login in one step.</p>
              {server.state === 'waking' && (
                <div className="mt-5">
                  <Alert tone="warning">The API is waking up from sleep. You can fill in the form; submitting may take up to a minute.</Alert>
                </div>
              )}
              <div className="mt-8">
                <SignupForm register={api.register} onRegistered={(_user, email) => setRegisteredEmail(email)} />
              </div>
              <p className="mt-6 text-sm text-slate-600">
                Already have an account?{' '}
                <button type="button" className="font-medium text-ink underline decoration-slate-300 underline-offset-4 hover:decoration-ink" onClick={() => logIn()}>
                  Log in
                </button>
              </p>
            </>
          )}
          <p className="mt-10 text-sm">
            <Link href="/" className="text-slate-500 transition-colors hover:text-ink">
              ← Back to home
            </Link>
          </p>
        </div>

        <aside aria-labelledby="what-happens" className="animate-rise self-start border-t border-slate-300 pt-6 [animation-delay:120ms] lg:mt-24">
          <h2 id="what-happens" className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
            What happens when you submit
          </h2>
          <ol className="mt-5 space-y-6">
            {STEPS.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[2rem_1fr] gap-x-2">
                <span className="tabular font-mono text-sm text-brand-600">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <p className="text-sm font-medium text-ink">{step.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-8 rounded-md bg-ink px-4 py-3 font-mono text-[11px] leading-relaxed text-slate-300">
            <span className="text-slate-100">POST</span> /api/v1/users/register
            <br />
            <span className="text-slate-500">limited to 5 attempts a minute</span>
          </p>
        </aside>
      </main>
    </div>
  );
}
