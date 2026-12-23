import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Wrench,
} from 'lucide-react';
import { CustomerTagChips } from '@/components/ui/CustomerTagPicker/CustomerTagPicker';
import { QuickStageMenu } from '@/components/ui/QuickStageMenu/QuickStageMenu';
import { getCustomerCardColorMeta } from '@/domain/constants';
import {
  getActivePipelineStages,
  isLostStage,
  isPassiveStage,
} from '@/domain/stages';
import { buildWhatsAppUrl } from '@/domain/pricing';
import { getUnreadCustomerChatCount } from '@/domain/permissions';
import type {
  Customer,
  CustomerMessage,
  CustomerStage,
  CustomerTag,
  CustomerTask,
  LostCustomerStage,
  UserProfile,
} from '@/types/crm';

interface CustomersBoardViewProps {
  customers: Customer[];
  customerTags: CustomerTag[];
  users: UserProfile[];
  currentUserId?: string;
  customerMessages: CustomerMessage[];
  tasks: CustomerTask[];
  writable: boolean;
  onOpenCustomer: (customerId: string, openChat?: boolean) => void;
  onChangeStage: (customerId: string, stage: CustomerStage) => void;
  onRequestPassive?: (customer: Customer) => void;
  onRequestLost: (customer: Customer, lossType?: LostCustomerStage) => void;
  onOpenTagMenu?: (customerId: string, anchor: { x: number; y: number }) => void;
  onTogglePin?: (customerId: string) => void;
}

type BoardColumnId = CustomerStage | 'lost_group';

interface BoardColumn {
  id: BoardColumnId;
  label: string;
  dotColor: string;
  isPassiveColumn?: boolean;
  isLostColumn?: boolean;
}

export function CustomersBoardView({
  customers,
  customerTags,
  users,
  currentUserId,
  customerMessages,
  tasks,
  writable,
  onOpenCustomer,
  onChangeStage,
  onRequestPassive,
  onRequestLost,
  onOpenTagMenu,
}: CustomersBoardViewProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<BoardColumnId | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  useEffect(() => cancelLongPress, []);

  const handleCardContextMenu = (e: MouseEvent, customerId: string) => {
    if (!writable || !onOpenTagMenu) return;
    e.preventDefault();
    cancelLongPress();
    onOpenTagMenu(customerId, { x: e.clientX, y: e.clientY });
  };

  const handleCardTouchStart = (e: TouchEvent, customerId: string) => {
    if (!writable || !onOpenTagMenu || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('a, input, textarea, select, [role="dialog"], [data-no-longpress]')) {
      return;
    }
    cancelLongPress();
    const touch = e.touches[0];
    const x = touch.clientX;
    const y = touch.clientY;
    longPressOriginRef.current = { x, y };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressOriginRef.current = null;
      suppressClickUntilRef.current = Date.now() + 500;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
      onOpenTagMenu(customerId, { x, y });
    }, 450);
  };

  const handleCardTouchMove = (e: TouchEvent) => {
    if (longPressTimerRef.current === null || !longPressOriginRef.current || e.touches.length !== 1) {
      return;
    }
    const touch = e.touches[0];
    const dx = touch.clientX - longPressOriginRef.current.x;
    const dy = touch.clientY - longPressOriginRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      cancelLongPress();
    }
  };

  const hasAnyInstallation = useMemo(
    () => customers.some((c) => c.includesInstallation || c.stage === 'in_installation'),
    [customers],
  );

  const columns = useMemo<BoardColumn[]>(() => {
    const active = getActivePipelineStages(hasAnyInstallation).map((st) => ({
      id: st.id as BoardColumnId,
      label: st.label,
      dotColor: st.dotColor,
    }));
    return [
      ...active,
      {
        id: 'passive',
        label: 'Пасивни',
        dotColor: '#64748B',
        isPassiveColumn: true,
      },
      {
        id: 'lost_group',
        label: 'Загубени',
        dotColor: '#E11D48',
        isLostColumn: true,
      },
    ];
  }, [hasAnyInstallation]);

  const grouped = useMemo(() => {
    const map = new Map<BoardColumnId, Customer[]>();
    for (const col of columns) map.set(col.id, []);
    for (const c of customers) {
      const colId: BoardColumnId = isLostStage(c.stage) ? 'lost_group' : c.stage;
      const bucket = map.get(colId);
      if (bucket) {
        bucket.push(c);
      } else {
        // Fallback if a customer is in an installation column not otherwise shown
        map.get('new_lead')?.push(c);
      }
    }
    for (const bucket of map.values()) {
      bucket.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    }
    return map;
  }, [columns, customers]);

  const handleDragStart = (e: DragEvent<HTMLDivElement>, customerId: string) => {
    if (!writable) return;
    e.dataTransfer.setData('text/plain', customerId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingId(customerId);
  };

  const handleDragOver = (e: DragEvent<HTMLElement>, colId: BoardColumnId) => {
    if (!writable) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverCol !== colId) setDragOverCol(colId);
  };

  const handleDrop = (e: DragEvent<HTMLElement>, colId: BoardColumnId) => {
    e.preventDefault();
    const customerId = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    setDragOverCol(null);
    if (!writable || !customerId) return;
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) return;

    if (colId === 'lost_group') {
      onRequestLost(customer);
      return;
    }

    if (colId === 'passive') {
      if (customer.stage === 'passive') return;
      if (onRequestPassive) {
        onRequestPassive(customer);
      } else {
        onChangeStage(customer.id, 'passive');
      }
      return;
    }

    if (customer.stage !== colId) {
      onChangeStage(customer.id, colId);
    }
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOverCol(null);
  };

  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const panStateRef = useRef<{ active: boolean; startX: number; startScrollLeft: number }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
  });
  const [isPanningBoard, setIsPanningBoard] = useState(false);

  useEffect(() => {
    const onMouseMove = (e: globalThis.MouseEvent) => {
      if (!panStateRef.current.active || !boardScrollRef.current) return;
      const dx = e.clientX - panStateRef.current.startX;
      boardScrollRef.current.scrollLeft = panStateRef.current.startScrollLeft - dx;
    };
    const onMouseUp = () => {
      if (!panStateRef.current.active) return;
      panStateRef.current.active = false;
      setIsPanningBoard(false);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const handleBoardMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !boardScrollRef.current) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, select, textarea, [draggable="true"], [role="menu"], [data-no-pan="true"]',
      )
    ) {
      return;
    }
    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: boardScrollRef.current.scrollLeft,
    };
    setIsPanningBoard(true);
  };

  const scrollBoardBy = (deltaX: number) => {
    boardScrollRef.current?.scrollBy({ left: deltaX, behavior: 'smooth' });
  };

  return (
    <div className="space-y-2">
      <div className="hidden items-center justify-between gap-2 sm:flex">
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Хванете празното пространство с мишката и плъзгайте наляво-надясно или използвайте стрелките за преминаване между колоните.
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollBoardBy(-360)}
            aria-label="Превърти таблото наляво"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Наляво</span>
          </button>
          <button
            type="button"
            onClick={() => scrollBoardBy(360)}
            aria-label="Превърти таблото надясно"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <span>Надясно</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={boardScrollRef}
        data-testid="customers-board-scroller"
        onMouseDown={handleBoardMouseDown}
        className={`-mx-1 overflow-x-auto px-1 pb-4 ${
          isPanningBoard ? 'cursor-grabbing select-none' : 'sm:cursor-grab'
        }`}
      >
        <div className="flex min-w-max items-start gap-3">
        {columns.map((col) => {
          const colCustomers = grouped.get(col.id) ?? [];
          const isOver = dragOverCol === col.id;
          return (
            <section
              key={col.id}
              aria-label={`Колона ${col.label} (${colCustomers.length})`}
              onDragOver={(e) => handleDragOver(e, col.id)}
              onDragLeave={() => {
                if (dragOverCol === col.id) setDragOverCol(null);
              }}
              onDrop={(e) => handleDrop(e, col.id)}
              className={`flex w-72 shrink-0 flex-col rounded-2xl border p-2.5 transition sm:w-80 ${
                col.isLostColumn
                  ? isOver
                    ? 'border-rose-500 bg-rose-50/90 ring-2 ring-rose-500/30 dark:border-rose-500 dark:bg-rose-950/50'
                    : 'border-rose-200/80 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20'
                  : col.isPassiveColumn
                    ? isOver
                      ? 'border-slate-500 bg-slate-100 ring-2 ring-slate-400/40 dark:border-slate-400 dark:bg-slate-800/80'
                      : 'border-slate-300/80 bg-slate-100/60 dark:border-slate-700/80 dark:bg-slate-900/70'
                    : isOver
                      ? 'border-[#F37321] bg-amber-50/60 ring-2 ring-[#F37321]/30 dark:border-[#F37321] dark:bg-amber-950/30'
                      : 'border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/60'
              }`}
            >
              {/* Column Header */}
              <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: col.dotColor }}
                  />
                  <h2 className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                    {col.label}
                  </h2>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-zinc-700 shadow-2xs dark:bg-zinc-800 dark:text-zinc-200">
                  {colCustomers.length}
                </span>
              </div>

              {/* Cards */}
              <div className="space-y-2">
                {colCustomers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300/80 px-3 py-5 text-center text-[11px] text-zinc-500 dark:border-zinc-700/80 dark:text-zinc-400">
                    {col.isLostColumn
                      ? 'Плъзнете загубената карта тук'
                      : col.isPassiveColumn
                        ? 'Плъзнете пасивния клиент тук'
                        : 'Плъзнете картата в този етап'}
                  </div>
                ) : (
                  colCustomers.map((c) => {
                    const unread = getUnreadCustomerChatCount(customerMessages, c.id, currentUserId);
                    const openTaskCount = tasks.filter(
                      (t) => t.customerId === c.id && !t.completed,
                    ).length;
                    const owner = users.find((u) => u.id === c.assignedTo);
                    const lost = isLostStage(c.stage);
                    const passive = isPassiveStage(c.stage);
                    const colorMeta = getCustomerCardColorMeta(c.cardColor);
                    const hasCustomColor = Boolean(c.cardColor && c.cardColor !== 'default');

                    return (
                      <div
                        key={c.id}
                        draggable={writable}
                        onDragStart={(e) => {
                          cancelLongPress();
                          handleDragStart(e, c.id);
                        }}
                        onDragEnd={handleDragEnd}
                        onContextMenu={(e) => handleCardContextMenu(e, c.id)}
                        onTouchStart={(e) => handleCardTouchStart(e, c.id)}
                        onTouchMove={handleCardTouchMove}
                        onTouchEnd={cancelLongPress}
                        onTouchCancel={cancelLongPress}
                        style={{
                          borderInlineStartColor: hasCustomColor
                            ? colorMeta.stripeColor
                            : lost
                              ? '#E11D48'
                              : passive
                                ? '#64748B'
                                : undefined,
                          WebkitTouchCallout: 'none',
                        }}
                        className={`select-none rounded-xl border border-s-[3px] border-s-zinc-200 p-2.5 shadow-xs transition hover:border-zinc-300 dark:border-s-slate-700 dark:hover:border-slate-600 ${
                          hasCustomColor
                            ? colorMeta.surfaceClass
                            : 'border-zinc-200 bg-white dark:border-[#273244] dark:bg-[#181E29]'
                        } ${
                          draggingId === c.id ? 'opacity-50 ring-2 ring-[#F37321]' : ''
                        } ${writable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (Date.now() < suppressClickUntilRef.current) return;
                              onOpenCustomer(c.id);
                            }}
                            className="flex min-w-0 flex-1 items-start gap-1 text-start focus-visible:outline-2 focus-visible:outline-[#F37321]"
                          >
                            {writable && (
                              <GripVertical
                                aria-hidden="true"
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400"
                              />
                            )}
                            <div className="min-w-0">
                              <h3 className="truncate text-[13px] font-bold leading-snug text-zinc-900 dark:text-white">
                                {c.companyName}
                              </h3>
                              <p className="truncate text-[11px] text-zinc-600 dark:text-zinc-300">
                                {[c.contactName, [c.city, c.country].filter(Boolean).join(', ')]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </button>

                          {writable && onOpenTagMenu && (
                            <div
                              data-no-longpress="true"
                              className="flex shrink-0 items-center"
                            >
                              <button
                                type="button"
                                aria-label={`Отвори менюто на картата ${c.companyName} (етикет, цвят, закачане)`}
                                title="Етикети, цвят и закачане"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  onOpenTagMenu(c.id, { x: rect.left, y: rect.bottom + 6 });
                                }}
                                className="flex h-6 w-6 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div
                          data-no-longpress="true"
                          className="mt-1.5 flex flex-wrap items-center gap-1"
                        >
                          <QuickStageMenu
                            customer={c}
                            writable={writable}
                            labelVariant="short"
                            align="start"
                            onSelectStage={(stage) => onChangeStage(c.id, stage)}
                            onSelectPassive={onRequestPassive ? () => onRequestPassive(c) : undefined}
                            onSelectLost={(lossType) => onRequestLost(c, lossType)}
                          />
                          {c.includesInstallation && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                              <Wrench className="h-2.5 w-2.5" /> Монтаж
                            </span>
                          )}
                          {openTaskCount > 0 && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                              {openTaskCount} задачи
                            </span>
                          )}
                        </div>

                        {(c.tags?.length ?? 0) > 0 && (
                          <div className="mt-1.5">
                            <CustomerTagChips
                              tagIds={c.tags}
                              catalog={customerTags}
                              maxVisible={3}
                            />
                          </div>
                        )}

                        {lost && (
                          <p className="mt-1.5 line-clamp-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] text-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                            {c.rejectionReason || 'Не е посочена причина'}
                          </p>
                        )}
                        {passive && c.rejectionReason && (
                          <p className="mt-1.5 line-clamp-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {c.rejectionReason}
                          </p>
                        )}

                        <div
                          data-no-longpress="true"
                          className="mt-2 flex items-center justify-between gap-1.5 border-t border-zinc-100 pt-1.5 dark:border-zinc-800"
                        >
                          <div className="flex min-w-0 items-center gap-1">
                            {Boolean(c.phone.trim()) && (
                              <a
                                href={buildWhatsAppUrl(c.phone)}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Пишете на ${c.companyName} в WhatsApp`}
                                className="inline-flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenCustomer(c.id, true)}
                              aria-label={`Отвори екипния чат за ${c.companyName}`}
                              className="relative inline-flex h-6.5 shrink-0 items-center gap-1 rounded-lg border border-zinc-200 px-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            >
                              <MessageSquare className="h-3 w-3 text-[#F37321]" />
                              {unread > 0 && (
                                <span className="font-extrabold text-[#F37321]">{unread}</span>
                              )}
                            </button>
                            {owner && (
                              <span className="truncate ps-1 text-[10px] text-zinc-500">
                                {owner.fullName.split(' ')[0]}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenCustomer(c.id)}
                            className="shrink-0 rounded-lg bg-zinc-100 px-2 py-1 text-[10px] font-semibold text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200"
                          >
                            Отвори
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
        </div>
      </div>
    </div>
  );
}
