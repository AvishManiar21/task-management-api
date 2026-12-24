import { Reveal } from '../Reveal';

type Who = 'you' | 'sam';

const STEPS: { who: Who; request: string; status: number; result: string }[] = [
  { who: 'you', request: 'GET /tasks/a91c', status: 200, result: 'version 4' },
  { who: 'sam', request: 'GET /tasks/a91c', status: 200, result: 'version 4' },
  { who: 'sam', request: 'PUT /tasks/a91c  { priority: "URGENT", version: 4 }', status: 200, result: 'saved, now version 5' },
  { who: 'you', request: 'PUT /tasks/a91c  { title: "…", version: 4 }', status: 409, result: 'Task was modified by another user' },
  { who: 'you', request: 'GET /tasks/a91c', status: 200, result: 'version 5, Sam’s change included' },
  { who: 'you', request: 'PUT /tasks/a91c  { title: "…", version: 5 }', status: 200, result: 'saved, now version 6' },
];

const statusClass = (status: number) => (status === 409 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800');

export function LockingTimeline() {
  return (
    <div className="rounded-lg border border-slate-300 bg-white">
      <div className="grid grid-cols-2 border-b border-slate-200 font-mono text-[11px] uppercase tracking-wider text-slate-500">
        <p className="px-4 py-2">You</p>
        <p className="border-l border-slate-200 px-4 py-2">Sam, on another laptop</p>
      </div>
      <ol>
        {STEPS.map((step, i) => (
          <Reveal as="li" key={i} delay={i * 160} className="grid grid-cols-2 border-b border-slate-100 last:border-b-0">
            <div className={`px-4 py-3 ${step.who === 'sam' ? 'opacity-0' : ''}`} aria-hidden={step.who === 'sam' ? true : undefined}>
              {step.who === 'you' && <Step {...step} />}
            </div>
            <div className="border-l border-slate-200 px-4 py-3">{step.who === 'sam' && <Step {...step} />}</div>
          </Reveal>
        ))}
      </ol>
    </div>
  );
}

function Step({ request, status, result, who }: { request: string; status: number; result: string; who: Who }) {
  return (
    <div className="font-mono text-[11px] leading-relaxed sm:text-xs">
      <span className="sr-only">{who === 'you' ? 'You: ' : 'Sam: '}</span>
      <p className="break-words text-ink">{request}</p>
      <p className="mt-1">
        <span className={`rounded px-1.5 py-0.5 font-medium ${statusClass(status)}`}>{status}</span> <span className="text-slate-600">{result}</span>
      </p>
    </div>
  );
}
