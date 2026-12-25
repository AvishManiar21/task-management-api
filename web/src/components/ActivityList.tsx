import Link from 'next/link';
import { actorName, describeActivity, timeAgo } from '@/lib/activity';
import { formatDateTime } from '@/lib/dates';
import type { ActivityEntry } from '@/lib/types';

interface Props {
  entries: ActivityEntry[];
  /** Show which task each entry is about (the team feed) */
  showTask?: boolean;
}

/** A timeline of changes, newest first. Reasons given with a change are quoted under it. */
export function ActivityList({ entries, showTask = false }: Props) {
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {entries.map((entry) => (
        <li key={entry.id} className="relative">
          <span
            aria-hidden
            className={`absolute -left-[1.625rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
              entry.type === 'moved' ? 'bg-brand-500' : entry.type === 'deleted' ? 'bg-red-500' : 'bg-slate-400'
            }`}
          />
          <p className="text-sm leading-snug text-slate-700">
            <span className="font-semibold text-ink">{actorName(entry)}</span> {describeActivity(entry)}
            {showTask && (
              <>
                {' · '}
                {entry.task.deleted ? (
                  <span className="text-slate-500 line-through">{entry.task.title}</span>
                ) : (
                  <Link href={`/dashboard/?task=${entry.task.id}`} className="font-medium text-ink underline decoration-slate-300 underline-offset-2 hover:decoration-ink">
                    {entry.task.title}
                  </Link>
                )}
              </>
            )}
          </p>
          {entry.comment && (
            <blockquote className="mt-1.5 border-l-2 border-brand-500 bg-slate-50 px-3 py-1.5 text-sm text-slate-800">
              {entry.comment}
            </blockquote>
          )}
          <time dateTime={entry.at} title={formatDateTime(entry.at)} className="mt-1 block font-mono text-[11px] text-slate-500">
            {timeAgo(entry.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}
