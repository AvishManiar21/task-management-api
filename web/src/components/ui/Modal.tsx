'use client';

import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  variant?: 'dialog' | 'drawer';
}

/** Native <dialog> gives focus trapping, Escape to close and an inert background for free. */
export function Modal({ open, onClose, title, children, variant = 'dialog' }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const layout =
    variant === 'drawer'
      ? 'm-0 ml-auto h-dvh max-h-none w-full max-w-lg rounded-none border-l border-slate-300'
      : 'm-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-slate-300';

  return (
    <dialog
      ref={ref}
      aria-label={title}
      data-variant={variant}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={`bg-white p-0 text-ink shadow-[0_24px_60px_-20px_rgb(22_21_15/0.45)] ${layout}`}
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">{title}</h2>
            <button type="button" onClick={onClose} className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-ink" aria-label="Close">
              <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden="true">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
