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

export default function SignupPage() {
  const api = useApi();
  const server = useServerWake();
  const { loginWithRedirect } = useAuth0();
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);

  const logIn = (email?: string) =>
    loginWithRedirect({ appState: { returnTo: '/dashboard/' }, authorizationParams: email ? { login_hint: email } : undefined });

  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 to-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <ServerPill state={server.state} />
      </header>
      <main id="main" className="mx-auto max-w-md px-4 pb-20 pt-6">
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
          {registeredEmail ? (
            <div className="space-y-5">
              <Alert tone="success" title="Account created">
                Your account for <strong>{registeredEmail}</strong> is ready. Log in with the same email and password to open your board.
              </Alert>
              <Button className="w-full py-2.5" onClick={() => logIn(registeredEmail)}>
                Continue to log in
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
              <p className="mt-2 text-sm text-slate-600">
                Sign up here first — this creates your profile in the API and your Auth0 login in one step.
              </p>
              {server.state === 'waking' && (
                <div className="mt-4">
                  <Alert tone="warning">The API is waking up from sleep. You can fill in the form; submitting may take up to a minute.</Alert>
                </div>
              )}
              <div className="mt-6">
                <SignupForm register={api.register} onRegistered={(_user, email) => setRegisteredEmail(email)} />
              </div>
              <p className="mt-6 text-center text-sm text-slate-600">
                Already have an account?{' '}
                <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => logIn()}>
                  Log in
                </button>
              </p>
            </>
          )}
        </div>
        <p className="mt-6 text-center text-sm">
          <Link href="/" className="text-slate-500 hover:text-slate-800">
            ← Back to home
          </Link>
        </p>
      </main>
    </div>
  );
}
