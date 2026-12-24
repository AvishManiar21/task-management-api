import type { ReactNode } from 'react';

type Tone = 'error' | 'info' | 'success' | 'warning';

const tones: Record<Tone, string> = {
  error: 'border-red-700 bg-red-50 text-red-900',
  info: 'border-ink bg-white text-slate-800',
  success: 'border-emerald-700 bg-emerald-50 text-emerald-900',
  warning: 'border-amber-600 bg-amber-50 text-amber-950',
};

export function Alert({ tone = 'info', title, children, action }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`animate-rise rounded-md border-l-[3px] px-4 py-3 text-sm ${tones[tone]}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
        </div>
        {action}
      </div>
    </div>
  );
}
