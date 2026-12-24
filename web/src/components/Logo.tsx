import Link from 'next/link';

/** Three stacked bars, the middle one shifted right: a card moving to the next column. */
export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
      <rect width="28" height="28" rx="6" className="fill-ink" />
      <rect x="6" y="7" width="10" height="3" rx="1.5" className="fill-paper" />
      <rect x="12" y="12.5" width="10" height="3" rx="1.5" className="fill-brand-500" />
      <rect x="6" y="18" width="10" height="3" rx="1.5" className="fill-paper" />
    </svg>
  );
}

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 rounded-md font-semibold tracking-tight text-ink">
      <LogoMark />
      <span>TaskFlow</span>
    </Link>
  );
}
