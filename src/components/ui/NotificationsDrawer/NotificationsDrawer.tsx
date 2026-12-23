import { useEffect } from 'react';
import { Bell, Calendar, CheckCheck, CheckSquare, FileText, MessageSquare, UserPlus, X } from 'lucide-react';
import { PushPermissionStrip } from '@/components/ui/PushPermissionStrip/PushPermissionStrip';
import { lockBodyScroll } from '@/domain/bodyScrollLock';
import { useCrmStore } from '@/store/useCrmStore';

export function NotificationsDrawer() {
  const open = useCrmStore((s) => s.notificationsDrawerOpen);
  const setOpen = useCrmStore((s) => s.setNotificationsDrawerOpen);
  const setGeneralChatOpen = useCrmStore((s) => s.setGeneralChatOpen);
  const setInboundInboxOpen = useCrmStore((s) => s.setInboundInboxOpen);
  const notifications = useCrmStore((s) => s.notifications);
  const markRead = useCrmStore((s) => s.markNotificationsRead);
  const openCustomer = useCrmStore((s) => s.openCustomer);
  const setActiveTab = useCrmStore((s) => s.setActiveTab);

  useEffect(() => {
    if (!open) return;
    const releaseScrollLock = lockBodyScroll();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, setOpen]);

  if (!open) return null;

  const sorted = [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unreadCount = sorted.filter((n) => !n.read).length;

  const handleOpenLink = async (id: string, linkPath: string) => {
    await markRead([id]);
    if (linkPath === '/general-chat') {
      setGeneralChatOpen(true);
      return;
    }
    if (linkPath === '/inbound-inbox') {
      setInboundInboxOpen(true);
      setOpen(false);
      return;
    }
    if (linkPath.startsWith('/customer/')) {
      const [pathPart, query] = linkPath.split('?');
      const cid = pathPart.replace('/customer/', '');
      const initialTab = query?.includes('tab=tasks')
        ? 'tasks'
        : query?.includes('tab=emails')
          ? 'emails'
          : query?.includes('tab=client_files')
            ? 'client_files'
            : query?.includes('tab=our_docs')
              ? 'our_docs'
              : 'notes';
      openCustomer(cid, query?.includes('chat=1'), initialTab);
      return;
    }
    if (linkPath === '/tasks') {
      setActiveTab('tasks');
      setOpen(false);
      return;
    }
    if (linkPath === '/calendar') {
      setActiveTab('calendar');
      setOpen(false);
      return;
    }
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Център за известия"
      onClick={() => setOpen(false)}
    >
      <div
        className="flex h-dvh w-full max-w-md flex-col border-s border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3.5 pt-safe dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#F37321]" />
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">
              Известия {unreadCount > 0 ? `(${unreadCount})` : ''}
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markRead()}
                aria-label="Маркирай всички известия като прочетени"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <CheckCheck className="h-4 w-4" />
                Прочети всички
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Затвори панела с известия"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <PushPermissionStrip />

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-y-contain p-3 pb-safe">
          {sorted.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Все още нямате известия. Активността на екипа се появява тук незабавно.
            </div>
          ) : (
            sorted.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => void handleOpenLink(n.id, n.linkPath)}
                className={`flex w-full items-start gap-3 rounded-xl border p-3 text-start transition ${
                  n.read
                    ? 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/70'
                    : 'border-amber-300 bg-amber-50/70 hover:bg-amber-50 dark:border-amber-700/60 dark:bg-amber-950/30'
                }`}
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#111827] text-[#F37321]">
                  {n.type === 'chat_message' ? (
                    <MessageSquare className="h-4 w-4" />
                  ) : n.type === 'new_customer' ? (
                    <UserPlus className="h-4 w-4" />
                  ) : n.type === 'task_assigned' ? (
                    <CheckSquare className="h-4 w-4" />
                  ) : n.type === 'calendar_event' || n.type === 'task_reminder' ? (
                    <Calendar className="h-4 w-4" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                      {n.title}
                    </p>
                    {!n.read && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#F37321]" />
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">
                    {n.body}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {new Date(n.createdAt).toLocaleString('bg-BG', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
