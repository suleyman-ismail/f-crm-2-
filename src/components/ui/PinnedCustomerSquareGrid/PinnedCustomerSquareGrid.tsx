import { useEffect, useRef, type MouseEvent, type TouchEvent } from 'react';
import {
  MapPin,
  MessageCircle,
  MessageSquare,
  Palette,
  Pin,
  Wrench,
} from 'lucide-react';
import { CustomerTagChips } from '@/components/ui/CustomerTagPicker/CustomerTagPicker';
import { QuickStageMenu } from '@/components/ui/QuickStageMenu/QuickStageMenu';
import {
  PRODUCT_GROUP_LABELS,
  getCustomerCardColorMeta,
  getStageDef,
} from '@/domain/constants';
import { getUnreadCustomerChatCount } from '@/domain/permissions';
import { buildWhatsAppUrl } from '@/domain/pricing';
import { isLostStage, isPassiveStage } from '@/domain/stages';
import type {
  Customer,
  CustomerMessage,
  CustomerStage,
  CustomerTag,
  CustomerTask,
  LostCustomerStage,
  UserProfile,
} from '@/types/crm';

export interface PinnedCustomerSquareGridProps {
  customers: Customer[];
  customerTags: CustomerTag[];
  users: UserProfile[];
  currentUserId?: string;
  customerMessages: CustomerMessage[];
  tasks: CustomerTask[];
  writable: boolean;
  title?: string;
  onOpenCustomer: (customerId: string, openChat?: boolean) => void;
  onTogglePin?: (customerId: string) => void;
  onOpenCardMenu?: (customerId: string, anchor: { x: number; y: number }) => void;
  onChangeStage?: (customerId: string, stage: CustomerStage) => void;
  onRequestPassive?: (customer: Customer) => void;
  onRequestLost?: (customer: Customer, lossType?: LostCustomerStage) => void;
}

export function PinnedCustomerSquareGrid({
  customers,
  customerTags,
  users,
  currentUserId,
  customerMessages,
  tasks,
  writable,
  title = 'Закачени клиенти',
  onOpenCustomer,
  onTogglePin,
  onOpenCardMenu,
  onChangeStage,
  onRequestPassive,
  onRequestLost,
}: PinnedCustomerSquareGridProps) {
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

  if (customers.length === 0) return null;

  const handleContextMenu = (e: MouseEvent, customerId: string) => {
    if (!writable || !onOpenCardMenu) return;
    e.preventDefault();
    cancelLongPress();
    onOpenCardMenu(customerId, { x: e.clientX, y: e.clientY });
  };

  const handleTouchStart = (e: TouchEvent, customerId: string) => {
    if (!writable || !onOpenCardMenu || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('a, button, input, textarea, select, [role="dialog"], [data-no-longpress]')) {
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
      onOpenCardMenu(customerId, { x, y });
    }, 450);
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (longPressTimerRef.current === null || !longPressOriginRef.current || e.touches.length !== 1) {
      return;
    }
    const touch = e.touches[0];
    if (
      Math.hypot(
        touch.clientX - longPressOriginRef.current.x,
        touch.clientY - longPressOriginRef.current.y,
      ) > 10
    ) {
      cancelLongPress();
    }
  };

  return (
    <section
      aria-label={title}
      className="space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5">
          <Pin className="h-3.5 w-3.5 fill-[#F37321] text-[#F37321]" />
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
            {title}
          </h2>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-950 dark:bg-amber-950/70 dark:text-amber-200">
            {customers.length}
          </span>
        </div>
        {writable && onOpenCardMenu && (
          <span className="hidden text-[11px] text-zinc-500 sm:inline dark:text-zinc-400">
            Десен бутон: цвят на картата и етикет
          </span>
        )}
      </div>

      <div
        data-testid="pinned-customers-square-grid"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
      >
        {customers.map((c) => {
          const stageDef = getStageDef(c.stage);
          const colorMeta = getCustomerCardColorMeta(c.cardColor);
          const hasCustomColor = Boolean(c.cardColor && c.cardColor !== 'default');
          const lost = isLostStage(c.stage);
          const passive = isPassiveStage(c.stage);
          const completed = c.stage === 'completed';
          const unread = getUnreadCustomerChatCount(customerMessages, c.id, currentUserId);
          const openTaskCount = tasks.filter((t) => t.customerId === c.id && !t.completed).length;
          const owner = users.find((u) => u.id === c.assignedTo);
          const locationText = [c.city, c.country].filter(Boolean).join(', ');

          const cardToneClass = hasCustomColor
            ? colorMeta.surfaceClass
            : lost
              ? 'border-rose-200/90 bg-white hover:border-rose-300 dark:border-rose-900/70 dark:bg-[#181E29] dark:hover:border-rose-800'
              : completed
                ? 'border-emerald-200/80 bg-white hover:border-emerald-300 dark:border-emerald-900/60 dark:bg-[#181E29] dark:hover:border-emerald-800'
                : 'border-zinc-200/95 bg-white hover:border-zinc-300 dark:border-[#273244] dark:bg-[#181E29] dark:hover:border-slate-600';

          return (
            <article
              key={c.id}
              data-testid={`pinned-square-card-${c.id}`}
              onContextMenu={(e) => handleContextMenu(e, c.id)}
              onTouchStart={(e) => handleTouchStart(e, c.id)}
              onTouchMove={handleTouchMove}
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
              className={`group flex min-h-[192px] select-none flex-col justify-between rounded-2xl border border-s-4 border-s-zinc-200 p-2.5 shadow-xs transition dark:border-s-slate-700 sm:min-h-[214px] ${cardToneClass}`}
            >
              {/* Top Row: Stage Badge + Unpin Quick Control */}
              <div
                data-no-longpress="true"
                className="flex items-center justify-between gap-1.5"
              >
                <div className="min-w-0 flex-1">
                  {onChangeStage && onRequestLost ? (
                    <QuickStageMenu
                      customer={c}
                      writable={writable}
                      labelVariant="short"
                      align="start"
                      onSelectStage={(stage) => onChangeStage(c.id, stage)}
                      onSelectPassive={onRequestPassive ? () => onRequestPassive(c) : undefined}
                      onSelectLost={(lossType) => onRequestLost(c, lossType)}
                    />
                  ) : (
                    <span
                      className={`inline-flex max-w-full truncate rounded-lg px-2 py-0.5 text-[10px] font-bold ${stageDef.badgeClass}`}
                    >
                      {stageDef.shortLabel}
                    </span>
                  )}
                </div>

                {writable && onTogglePin && (
                  <button
                    type="button"
                    aria-label={`Откачи ${c.companyName}`}
                    title="Откачи"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin(c.id);
                    }}
                    className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg border border-[#F37321]/60 bg-amber-50/90 text-[#D97706] transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/70 dark:text-[#F37321]"
                  >
                    <Pin className="h-3 w-3 fill-current" />
                  </button>
                )}
              </div>

              {/* Center Clickable Body: Company, Contact/Location, Product, Tags */}
              <button
                type="button"
                onClick={() => {
                  if (Date.now() < suppressClickUntilRef.current) return;
                  onOpenCustomer(c.id);
                }}
                className="my-2 flex min-w-0 flex-1 flex-col justify-start gap-1 text-start focus-visible:outline-2 focus-visible:outline-[#F37321]"
              >
                <div className="flex items-start justify-between gap-1">
                  <h3 className="line-clamp-2 break-words text-xs font-extrabold leading-snug text-zinc-950 group-hover:text-[#B45309] dark:text-white dark:group-hover:text-[#F37321] sm:text-[13px]">
                    {c.companyName}
                  </h3>
                  {c.includesInstallation && (
                    <span
                      title="С монтаж"
                      className="mt-0.5 inline-flex shrink-0 items-center rounded-full bg-indigo-100/90 p-1 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
                    >
                      <Wrench className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                {(c.contactName || locationText) && (
                  <p className="flex items-center gap-1 truncate text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
                    {locationText && (
                      <MapPin className="h-2.5 w-2.5 shrink-0 text-[#D97706] dark:text-[#F37321]" />
                    )}
                    <span className="truncate">
                      {[c.contactName, locationText].filter(Boolean).join(' · ')}
                    </span>
                  </p>
                )}

                <p className="truncate text-[10px] font-medium text-zinc-600 dark:text-zinc-300">
                  {PRODUCT_GROUP_LABELS[c.productGroup].split('(')[0].trim()}
                </p>

                {(c.tags?.length ?? 0) > 0 && (
                  <div className="mt-auto pt-1">
                    <CustomerTagChips
                      tagIds={c.tags}
                      catalog={customerTags}
                      maxVisible={2}
                    />
                  </div>
                )}
              </button>

              {/* Bottom Compact Action Strip */}
              <div
                data-no-longpress="true"
                className="flex items-center justify-between gap-1 border-t border-black/10 pt-1.5 dark:border-white/10"
              >
                <div className="flex items-center gap-1">
                  {Boolean(c.phone.trim()) && (
                    <a
                      href={buildWhatsAppUrl(c.phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Пиши на ${c.companyName} в WhatsApp`}
                      title="WhatsApp"
                      className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenCustomer(c.id, true)}
                    aria-label={`Отвори екипния чат за ${c.companyName}`}
                    title="Екипен чат"
                    className="relative inline-flex h-6.5 w-6.5 items-center justify-center rounded-lg border border-black/10 bg-white/85 text-zinc-800 transition hover:bg-white dark:border-white/15 dark:bg-zinc-900/85 dark:text-zinc-100"
                  >
                    <MessageSquare className="h-3 w-3 text-[#F37321]" />
                    {unread > 0 && (
                      <span className="absolute -end-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#F37321] px-0.5 text-[9px] font-extrabold text-[#111827]">
                        {unread}
                      </span>
                    )}
                  </button>
                  {writable && onOpenCardMenu && (
                    <button
                      type="button"
                      aria-label={`Редактирай цвета на картата и етикетите на ${c.companyName}`}
                      title="Цвят на картата и етикети"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        onOpenCardMenu(c.id, { x: rect.left, y: rect.bottom + 6 });
                      }}
                      className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-lg border border-black/10 bg-white/85 text-zinc-700 transition hover:border-[#F37321] hover:text-zinc-950 dark:border-white/15 dark:bg-zinc-900/85 dark:text-zinc-200 dark:hover:border-[#F37321]"
                    >
                      <Palette className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {openTaskCount > 0 ? (
                  <span className="truncate rounded-full bg-amber-200/85 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950 dark:bg-amber-950/80 dark:text-amber-200">
                    {openTaskCount} задачи
                  </span>
                ) : owner ? (
                  <span className="truncate text-[10px] font-semibold text-zinc-700 dark:text-zinc-300">
                    {owner.fullName.split(' ')[0]}
                  </span>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
