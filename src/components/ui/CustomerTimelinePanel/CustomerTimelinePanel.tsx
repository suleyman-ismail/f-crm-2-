import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  FolderKanban,
  Mail,
  StickyNote,
} from 'lucide-react';
import {
  buildCustomerTimeline,
  countCustomerTimelineByKind,
  filterCustomerTimeline,
  formatTimelineDateTime,
  type CustomerTimelineEntry,
  type CustomerTimelineFilter,
  type CustomerTimelineKind,
} from '@/domain/customerTimeline';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer, CustomerDetailTab } from '@/types/crm';

export interface CustomerTimelinePanelProps {
  customer: Customer;
  onOpenTab?: (tab: CustomerDetailTab) => void;
}

const FILTER_OPTIONS: Array<{ id: CustomerTimelineFilter; label: string }> = [
  { id: 'all', label: 'Всички' },
  { id: 'activity', label: 'Етап' },
  { id: 'email', label: 'Имейл' },
  { id: 'note', label: 'Бележка' },
  { id: 'file', label: 'Файл' },
  { id: 'task', label: 'Задача' },
  { id: 'project', label: 'Проект' },
];

const KIND_STYLE: Record<
  CustomerTimelineKind,
  {
    iconBg: string;
    badgeClass: string;
    icon: typeof Activity;
  }
> = {
  activity: {
    iconBg: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    badgeClass: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
    icon: Activity,
  },
  email: {
    iconBg: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
    badgeClass: 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200',
    icon: Mail,
  },
  note: {
    iconBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    badgeClass: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200',
    icon: StickyNote,
  },
  file: {
    iconBg: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
    badgeClass: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200',
    icon: FileText,
  },
  task: {
    iconBg: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
    badgeClass: 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200',
    icon: CheckCircle2,
  },
  project: {
    iconBg: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
    badgeClass: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
    icon: FolderKanban,
  },
};

function EntryIcon({ entry }: { entry: CustomerTimelineEntry }) {
  if (entry.kind === 'email') {
    const EmailDirIcon = entry.direction === 'inbound' ? ArrowDownLeft : ArrowUpRight;
    return <EmailDirIcon className="h-3.5 w-3.5" />;
  }
  const Icon = KIND_STYLE[entry.kind].icon;
  return <Icon className="h-3.5 w-3.5" />;
}

export function CustomerTimelinePanel({ customer, onOpenTab }: CustomerTimelinePanelProps) {
  const activityLogs = useCrmStore((s) => s.activityLogs);
  const customerEmails = useCrmStore((s) => s.customerEmails);
  const workspaceItems = useCrmStore((s) => s.workspaceItems);
  const tasks = useCrmStore((s) => s.tasks);
  const customerProjects = useCrmStore((s) => s.customerProjects);
  const users = useCrmStore((s) => s.users);

  const [filter, setFilter] = useState<CustomerTimelineFilter>('all');

  const entries = useMemo(
    () =>
      buildCustomerTimeline({
        customerId: customer.id,
        activityLogs,
        customerEmails,
        workspaceItems,
        tasks,
        customerProjects,
        users,
      }),
    [customer.id, activityLogs, customerEmails, workspaceItems, tasks, customerProjects, users],
  );

  const counts = useMemo(() => countCustomerTimelineByKind(entries), [entries]);
  const visibleEntries = useMemo(() => filterCustomerTimeline(entries, filter), [entries, filter]);

  return (
    <section
      aria-label={`Хронология на ${customer.companyName}`}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex min-w-0 items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-[#F37321]" />
          <h2 className="text-xs font-extrabold text-zinc-900 dark:text-white">
            Хронология на събитията
          </h2>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            Само за четене · {entries.length}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Филтри на хронологията"
          className="kcrm-no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto"
        >
          {FILTER_OPTIONS.map((opt) => {
            const count = counts[opt.id];
            if (opt.id !== 'all' && count === 0 && filter !== opt.id) return null;
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(opt.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'bg-[#111827] text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                <span>{opt.label}</span>
                <span className="text-[10px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visibleEntries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-6 text-center dark:border-zinc-700 dark:bg-zinc-900/60">
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            Все още няма записи в този филтър.
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            Промените в етапа, имейлите, бележките, файловете и задачите се показват тук в хронологичен ред.
          </p>
        </div>
      ) : (
        <ol className="relative space-y-2 border-s-2 border-zinc-200 ps-4 dark:border-zinc-800">
          {visibleEntries.map((entry) => {
            const style = KIND_STYLE[entry.kind];
            return (
              <li
                key={entry.id}
                className="relative rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -start-[27px] top-3 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white dark:ring-zinc-950 ${style.iconBg}`}
                >
                  <EntryIcon entry={entry} />
                </span>

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {entry.badge && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${style.badgeClass}`}
                      >
                        {entry.badge}
                      </span>
                    )}
                    <span className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                      {entry.title}
                    </span>
                    {entry.meta && (
                      <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {entry.meta}
                      </span>
                    )}
                  </div>

                  <time
                    dateTime={entry.occurredAt}
                    className="shrink-0 text-[10px] font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    {formatTimelineDateTime(entry.occurredAt)}
                  </time>
                </div>

                {(entry.summary || entry.actorName || (entry.targetTab && onOpenTab)) && (
                  <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {entry.summary && (
                        <p className="line-clamp-2 break-words text-[11px] text-zinc-600 dark:text-zinc-300">
                          {entry.summary}
                        </p>
                      )}
                      {entry.actorName && (
                        <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                          {entry.actorName}
                        </p>
                      )}
                    </div>

                    {entry.targetTab && onOpenTab && (
                      <button
                        type="button"
                        onClick={() => onOpenTab(entry.targetTab!)}
                        className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-[#C97305] transition hover:bg-amber-50 dark:text-[#F37321] dark:hover:bg-amber-950/40"
                      >
                        Отвори в раздел →
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
