import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  Send,
  Smile,
  SmilePlus,
  X,
} from 'lucide-react';
import { PushPermissionStrip } from '@/components/ui/PushPermissionStrip/PushPermissionStrip';
import { lockBodyScroll } from '@/domain/bodyScrollLock';
import { extractMentionedUsers } from '@/domain/chatMentions';
import { QUICK_CHAT_REACTIONS, TEAM_CHAT_EMOJIS } from '@/domain/constants';
import { canWrite, getUnreadCustomerChatCount } from '@/domain/permissions';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer } from '@/types/crm';

interface CustomerChatWidgetProps {
  customer: Customer;
  inModal?: boolean;
}

export function CustomerChatWidget({ customer, inModal = false }: CustomerChatWidgetProps) {
  const user = useCrmStore((s) => s.user);
  const users = useCrmStore((s) => s.users);
  const messages = useCrmStore((s) => s.customerMessages);
  const open = useCrmStore((s) => s.chatDrawerOpen);
  const setOpen = useCrmStore((s) => s.setChatDrawerOpen);
  const sendCustomerMessage = useCrmStore((s) => s.sendCustomerMessage);
  const toggleCustomerMessagePin = useCrmStore((s) => s.toggleCustomerMessagePin);
  const toggleCustomerMessageReaction = useCrmStore((s) => s.toggleCustomerMessageReaction);
  const markCustomerMessagesRead = useCrmStore((s) => s.markCustomerMessagesRead);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [reactionExpanded, setReactionExpanded] = useState(false);
  const [pinnedListExpanded, setPinnedListExpanded] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimerRef = useRef<number | null>(null);

  const customerMsgs = useMemo(
    () =>
      messages
        .filter((m) => m.customerId === customer.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [messages, customer.id],
  );

  const pinnedMsgs = useMemo(
    () =>
      customerMsgs
        .filter((m) => m.pinned)
        .sort((a, b) => (b.pinnedAt || b.createdAt).localeCompare(a.pinnedAt || a.createdAt)),
    [customerMsgs],
  );

  const unread = getUnreadCustomerChatCount(messages, customer.id, user?.id);
  const writable = canWrite(user);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setComposerEmojiOpen(false);
      setReactionPickerMsgId(null);
      setReactionExpanded(false);
      setPinnedListExpanded(false);
      return;
    }
    const releaseScrollLock = lockBodyScroll();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (composerEmojiOpen) {
          setComposerEmojiOpen(false);
          return;
        }
        if (reactionPickerMsgId) {
          setReactionPickerMsgId(null);
          setReactionExpanded(false);
          return;
        }
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, setOpen, composerEmojiOpen, reactionPickerMsgId]);

  useEffect(() => {
    if (open) {
      if (unread > 0) void markCustomerMessagesRead(customer.id);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  }, [open, customerMsgs.length, unread, customer.id, markCustomerMessagesRead]);

  const jumpToMessage = (messageId: string) => {
    const node = messageRefs.current[messageId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedMsgId(null);
      }, 1600);
    }
  };

  const insertEmojiIntoComposer = (emoji: string) => {
    const input = inputRef.current;
    if (!input) {
      setText((prev) => `${prev}${emoji}`);
      return;
    }
    const start = input.selectionStart ?? text.length;
    const end = input.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${emoji}${text.slice(end)}`;
    setText(next);
    requestAnimationFrame(() => {
      input.focus();
      const caret = start + emoji.length;
      input.setSelectionRange(caret, caret);
    });
  };

  const mentionedUsers = useMemo(
    () => extractMentionedUsers(text, users, user?.id),
    [text, users, user?.id],
  );
  const mentionedIdSet = useMemo(
    () => new Set(mentionedUsers.map((u) => u.id)),
    [mentionedUsers],
  );

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    const mentionedIds = mentionedUsers.map((u) => u.id);
    setSending(true);
    setComposerEmojiOpen(false);
    try {
      await sendCustomerMessage(customer.id, text.trim(), mentionedIds);
      setText('');
    } finally {
      setSending(false);
    }
  };

  const getAuthorName = (authorId: string) => {
    if (authorId === user?.id) return 'Вие';
    return users.find((u) => u.id === authorId)?.fullName ?? 'Екип';
  };

  const getReactorNames = (userIds: string[]) =>
    userIds
      .map((uid) => (uid === user?.id ? 'Вие' : users.find((u) => u.id === uid)?.fullName ?? 'Екип'))
      .join(', ');

  const latestPinned = pinnedMsgs[0] ?? null;

  return (
    <>
      {/* Floating Team Chat Button on mobile/tablet full-page only (desktop & modal use inline button) */}
      {!inModal && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Отвори екипния чат за ${customer.companyName} (${unread} непрочетени)`}
          title="Екипен чат"
          className="fixed end-3.5 bottom-22 z-30 flex h-12 w-12 items-center justify-center gap-2 rounded-full bg-[#111827] text-xs font-bold text-white shadow-xl ring-2 ring-[#F37321] transition hover:scale-105 active:scale-95 sm:h-auto sm:w-auto sm:px-4 sm:py-3 lg:hidden"
        >
          <MessageSquare className="h-5 w-5 text-[#F37321]" />
          <span className="hidden sm:inline">Екипен чат</span>
          {unread > 0 && (
            <span className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F37321] px-1 text-[11px] font-extrabold text-white sm:static">
              {unread}
            </span>
          )}
        </button>
      )}

      {/* Slide-Over Team Chat Drawer for this Customer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Екипен чат за ${customer.companyName}`}
          onClick={() => setOpen(false)}
        >
          <div
            className="flex h-dvh w-full max-w-md flex-col border-s border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
            onClick={(e) => {
              e.stopPropagation();
              if (reactionPickerMsgId) {
                setReactionPickerMsgId(null);
                setReactionExpanded(false);
              }
            }}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-[#111827] px-4 py-3.5 pt-safe text-white dark:border-zinc-800">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{customer.companyName}</p>
                <p className="text-[11px] text-[#F37321]">
                  Вътрешен чат на екипа · {customerMsgs.length} съобщения
                  {pinnedMsgs.length > 0 ? ` · ${pinnedMsgs.length} закачени` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Затвори чата"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <PushPermissionStrip compact />

            {/* Pinned Messages Sticky Header Bar */}
            {latestPinned && (
              <div
                aria-label="Закачени съобщения"
                className="shrink-0 border-b border-amber-200/90 bg-amber-50/90 px-3.5 py-2 dark:border-amber-800/60 dark:bg-amber-950/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => jumpToMessage(latestPinned.id)}
                    aria-label="Отиди до закаченото съобщение"
                    className="flex min-w-0 flex-1 items-start gap-2 text-start focus-visible:outline-2 focus-visible:outline-[#F37321]"
                  >
                    <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-[#F37321] text-[#F37321]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-extrabold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                        {pinnedMsgs.length > 1
                          ? `Закачени отгоре (${pinnedMsgs.length})`
                          : 'Закачено съобщение'}
                      </p>
                      <p className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-100">
                        <span className="font-bold">{getAuthorName(latestPinned.authorId)}:</span>{' '}
                        {latestPinned.body}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {pinnedMsgs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPinnedListExpanded((v) => !v)}
                        aria-expanded={pinnedListExpanded}
                        aria-label={
                          pinnedListExpanded
                            ? 'Свий списъка със закачени съобщения'
                            : 'Покажи всички закачени съобщения'
                        }
                        className="inline-flex items-center gap-0.5 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-200"
                      >
                        <span>{pinnedListExpanded ? 'Свий' : 'Всички'}</span>
                        {pinnedListExpanded ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    )}
                    {writable && pinnedMsgs.length === 1 && (
                      <button
                        type="button"
                        onClick={() => void toggleCustomerMessagePin(latestPinned.id, false)}
                        aria-label="Откачи съобщението"
                        title="Откачи"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-amber-900 hover:bg-amber-200/70 dark:text-amber-200 dark:hover:bg-amber-900/50"
                      >
                        <PinOff className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {pinnedListExpanded && pinnedMsgs.length > 1 && (
                  <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto border-t border-amber-200/80 pt-2 dark:border-amber-800/60">
                    {pinnedMsgs.map((pm) => (
                      <div
                        key={pm.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-1.5 text-xs dark:bg-zinc-900/85"
                      >
                        <button
                          type="button"
                          onClick={() => jumpToMessage(pm.id)}
                          className="min-w-0 flex-1 truncate text-start text-zinc-800 hover:text-[#D97706] dark:text-zinc-100 dark:hover:text-[#F37321]"
                        >
                          <span className="font-bold">{getAuthorName(pm.authorId)}:</span> {pm.body}
                        </button>
                        {writable && (
                          <button
                            type="button"
                            onClick={() => void toggleCustomerMessagePin(pm.id, false)}
                            aria-label={`Откачи съобщението от ${getAuthorName(pm.authorId)}`}
                            title="Откачи"
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-amber-100 hover:text-amber-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-amber-200"
                          >
                            <PinOff className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-y-contain bg-zinc-50 p-4 dark:bg-[#111827]">
              {customerMsgs.length === 0 ? (
                <div className="py-16 text-center text-xs text-zinc-500">
                  Все още няма съобщения от екипа за този клиент. Обсъждайте тук цени, технически детайли и доставки.
                </div>
              ) : (
                customerMsgs.map((m) => {
                  const mine = m.authorId === user?.id;
                  const reactionEntries = Object.entries(m.reactions ?? {}).filter(
                    ([, uids]) => uids.length > 0,
                  );
                  const isPickerOpen = reactionPickerMsgId === m.id;
                  const isHighlighted = highlightedMsgId === m.id;

                  return (
                    <div
                      key={m.id}
                      ref={(el) => {
                        messageRefs.current[m.id] = el;
                      }}
                      className={`relative flex flex-col rounded-2xl transition ${
                        mine ? 'items-end' : 'items-start'
                      } ${isHighlighted ? 'ring-2 ring-[#F37321] ring-offset-2 dark:ring-offset-[#111827]' : ''}`}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1.5 px-1 text-[10px] font-semibold text-zinc-500">
                        <span>
                          {getAuthorName(m.authorId)} ·{' '}
                          {new Date(m.createdAt).toLocaleTimeString('bg-BG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {m.pinned && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-900 dark:bg-amber-950/80 dark:text-amber-200">
                            <Pin className="h-2.5 w-2.5 fill-current" />
                            Закачено
                          </span>
                        )}
                      </div>

                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                          mine
                            ? 'rounded-tr-sm bg-[#F37321] font-medium text-[#111827]'
                            : 'rounded-tl-sm border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      </div>

                      {/* Reactions + Pin & Emoji Action Row */}
                      {(reactionEntries.length > 0 || writable) && (
                        <div
                          className={`mt-1 flex max-w-[92%] flex-wrap items-center gap-1 ${
                            mine ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {reactionEntries.map(([emoji, uids]) => {
                            const mineReacted = Boolean(user?.id && uids.includes(user.id));
                            const reactorTitle = getReactorNames(uids);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                disabled={!writable}
                                aria-pressed={mineReacted}
                                aria-label={`Реакция ${emoji} (${uids.length})`}
                                title={reactorTitle}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!writable) return;
                                  void toggleCustomerMessageReaction(m.id, emoji);
                                }}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition ${
                                  mineReacted
                                    ? 'border-[#F37321] bg-amber-100 text-amber-950 dark:border-[#F37321] dark:bg-amber-950/70 dark:text-amber-200'
                                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{uids.length}</span>
                              </button>
                            );
                          })}

                          {writable && (
                            <div
                              className="inline-flex items-center gap-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                aria-label="Добави реакция с емоджи"
                                aria-expanded={isPickerOpen}
                                title="Добави реакция"
                                onClick={() => {
                                  if (isPickerOpen) {
                                    setReactionPickerMsgId(null);
                                    setReactionExpanded(false);
                                  } else {
                                    setComposerEmojiOpen(false);
                                    setReactionPickerMsgId(m.id);
                                    setReactionExpanded(false);
                                  }
                                }}
                                className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                                  isPickerOpen
                                    ? 'border-[#F37321] bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-[#F37321]'
                                    : 'border-transparent text-zinc-400 hover:border-zinc-200 hover:bg-white hover:text-zinc-700 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
                                }`}
                              >
                                <SmilePlus className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                aria-pressed={Boolean(m.pinned)}
                                aria-label={
                                  m.pinned
                                    ? 'Откачи съобщението'
                                    : 'Закачи съобщението отгоре'
                                }
                                title={m.pinned ? 'Откачи' : 'Закачи отгоре'}
                                onClick={() => void toggleCustomerMessagePin(m.id, !m.pinned)}
                                className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                                  m.pinned
                                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/80 dark:text-[#F37321]'
                                    : 'border-transparent text-zinc-400 hover:border-zinc-200 hover:bg-white hover:text-zinc-700 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
                                }`}
                              >
                                {m.pinned ? (
                                  <PinOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Pin className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Per-Message Reaction Popover */}
                      {writable && isPickerOpen && (
                        <div
                          role="group"
                          aria-label="Избери бърза реакция"
                          onClick={(e) => e.stopPropagation()}
                          className={`mt-1.5 z-20 max-w-[92%] rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 ${
                            mine ? 'self-end' : 'self-start'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-1">
                            {(reactionExpanded ? TEAM_CHAT_EMOJIS : QUICK_CHAT_REACTIONS).map(
                              (emoji) => {
                                const active = Boolean(
                                  user?.id && (m.reactions?.[emoji] ?? []).includes(user.id),
                                );
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    aria-label={`Добави реакция ${emoji}`}
                                    aria-pressed={active}
                                    onClick={() => {
                                      void toggleCustomerMessageReaction(m.id, emoji);
                                      setReactionPickerMsgId(null);
                                      setReactionExpanded(false);
                                    }}
                                    className={`flex h-8 w-8 items-center justify-center rounded-xl text-base transition hover:scale-110 hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                                      active ? 'bg-amber-100 ring-1 ring-[#F37321] dark:bg-amber-950/70' : ''
                                    }`}
                                  >
                                    {emoji}
                                  </button>
                                );
                              },
                            )}
                            {!reactionExpanded && (
                              <button
                                type="button"
                                aria-label="Покажи повече емоджита"
                                title="Повече емоджита"
                                onClick={() => setReactionExpanded(true)}
                                className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {writable && (
              <div className="relative shrink-0 space-y-2 border-t border-zinc-200 bg-white p-3 pb-safe dark:border-zinc-800 dark:bg-zinc-950">
                {/* Composer Emoji Picker Popover */}
                {composerEmojiOpen && (
                  <div
                    role="dialog"
                    aria-label="Избор на емоджи за съобщението"
                    onClick={(e) => e.stopPropagation()}
                    className="mb-1 rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <div className="mb-1.5 flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                        Добави емоджи
                      </span>
                      <button
                        type="button"
                        onClick={() => setComposerEmojiOpen(false)}
                        aria-label="Затвори менюто с емоджита"
                        className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-8 gap-1">
                      {TEAM_CHAT_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-label={`Добави ${emoji} в съобщението`}
                          onClick={() => insertEmojiIntoComposer(emoji)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:scale-110 hover:bg-amber-50 dark:hover:bg-zinc-800"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick @mention chips */}
                {users.length > 1 && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      {users
                        .filter((u) => u.id !== user?.id && u.active)
                        .slice(0, 6)
                        .map((u) => {
                          const isMentioned = mentionedIdSet.has(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => setText((prev) => `${prev}${prev ? ' ' : ''}@${u.username} `)}
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold transition ${
                                isMentioned
                                  ? 'border border-[#F37321] bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-950/70 dark:text-amber-300'
                                  : 'bg-zinc-100 text-zinc-700 hover:bg-amber-100 dark:bg-zinc-800 dark:text-zinc-300'
                              }`}
                            >
                              @{u.username}
                            </button>
                          );
                        })}
                    </div>
                    {mentionedUsers.length > 0 && (
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Известие само за: {mentionedUsers.map((u) => `@${u.username}`).join(', ')}
                      </p>
                    )}
                  </div>
                )}

                <form onSubmit={handleSend} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setReactionPickerMsgId(null);
                      setReactionExpanded(false);
                      setComposerEmojiOpen((v) => !v);
                    }}
                    aria-label="Добави емоджи в съобщението"
                    aria-expanded={composerEmojiOpen}
                    title="Добави емоджи"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                      composerEmojiOpen
                        ? 'border-[#F37321] bg-amber-50 text-[#D97706] dark:bg-amber-950/50 dark:text-[#F37321]'
                        : 'border-zinc-300 bg-zinc-50 text-zinc-600 hover:border-[#F37321] hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white'
                    }`}
                  >
                    <Smile className="h-4.5 w-4.5" />
                  </button>
                  <input
                    ref={inputRef}
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Пишете на екипа (или маркирайте с @име)..."
                    aria-label="Съобщение до екипа"
                    className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#F37321] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={!text.trim() || sending}
                    aria-label="Изпрати съобщение"
                    className="kcrm-orange-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-xl disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
