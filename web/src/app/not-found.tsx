import Link from 'next/link';
import { LogoMark } from '@/components/Logo';

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <LogoMark className="h-9 w-9 animate-rise" />
      <p className="mt-8 animate-rise font-mono text-sm text-brand-600 [animation-delay:60ms]">404</p>
      <h1 className="mt-2 animate-rise text-3xl font-semibold tracking-[-0.025em] [animation-delay:120ms]">This page isn&apos;t on the board.</h1>
      <p className="mt-3 animate-rise font-mono text-xs text-slate-500 [animation-delay:180ms]">GET {'→'} 404 Not Found</p>
      <Link
        href="/"
        className="mt-8 animate-rise text-sm font-medium text-ink underline decoration-slate-300 underline-offset-4 [animation-delay:240ms] hover:decoration-ink"
      >
        Back to home
      </Link>
    </main>
  );
}
