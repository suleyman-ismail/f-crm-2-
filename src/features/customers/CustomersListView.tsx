import { useEffect, useMemo, useRef, useState, type MouseEvent, type TouchEvent } from 'react';
import {
  Kanban,
  List,
  MapPin,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Palette,
  Phone,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
  UserRound,
  Wrench,
} from 'lucide-react';
import { CustomersDataTable } from '@/components/ui/CustomersDataTable/CustomersDataTable';
import {
  CustomerTagChips,
  CustomerTagContextMenu,
} from '@/components/ui/CustomerTagPicker/CustomerTagPicker';
import { LossReasonModal } from '@/components/ui/LossReasonModal/LossReasonModal';
import { PassiveCustomerModal } from '@/components/ui/PassiveCustomerModal/PassiveCustomerModal';
import { PinnedCustomerSquareGrid } from '@/components/ui/PinnedCustomerSquareGrid/PinnedCustomerSquareGrid';
import { QuickStageMenu } from '@/components/ui/QuickStageMenu/QuickStageMenu';
import {
  PRODUCT_GROUP_LABELS,
  STAGE_DEFINITIONS,
  getCustomerCardColorMeta,
} from '@/domain/constants';
import { getReopenStageForPassive, isLostStage, isPassiveStage } from '@/domain/stages';
import { buildWhatsAppUrl } from '@/domain/pricing';
import { canWrite, getUnreadCustomerChatCount } from '@/domain/permissions';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer, CustomerStage, LostCustomerStage } from '@/types/crm';
import { CustomersBoardView } from './CustomersBoardView';

type CustomersViewMode = 'list' | 'table' | 'board';
type StatusTab = 'active' | 'passive' | 'lost' | 'all';
type StageFilterValue = CustomerStage | 'all' | 'active_all' | 'lost_all';

function readInitialViewMode(): CustomersViewMode {
  try {
    const saved = localStorage.getItem('fcrm_customers_view');
    if (saved === 'board') return 'board';
    if (saved === 'table') return 'table';
    return 'list';
  } catch {
    return 'list';
  }
}

function formatCompactLastContact(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 1) return 'сега';
  if (diffMin < 60) return `${diffMin} мин`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ч`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} д`;
  return new Date(ms).toLocaleDateString('bg-BG', { day: 'numeric', month: 'short' });
}

function getStageStripeColor(stage: CustomerStage): string {
  if (isLostStage(stage)) return '#E11D48';
  if (isPassiveStage(stage)) return '#64748B';
  switch (stage) {
    case 'new_lead':
      return '#0EA5E9';
    case 'quote_preparing':
    case 'quote_sent':
      return '#F37321';
    case 'accepted':
    case 'completed':
      return '#10B981';
    case 'in_production':
      return '#8B5CF6';
    case 'delivered':
    case 'in_installation':
      return '#14B8A6';
    default:
      return '#D4D4D8';
  }
}

export function CustomersListView() {
  const customers = useCrmStore((s) => s.customers);
  const customerTags = useCrmStore((s) => s.customerTags);
  const users = useCrmStore((s) => s.users);
  const currentUser = useCrmStore((s) => s.user);
  const customerMessages = useCrmStore((s) => s.customerMessages);
  const tasks = useCrmStore((s) => s.tasks);
  const openCustomer = useCrmStore((s) => s.openCustomer);
  const updateCustomerStage = useCrmStore((s) => s.updateCustomerStage);
  const updateCustomerTags = useCrmStore((s) => s.updateCustomerTags);
  const updateCustomerCardColor = useCrmStore((s) => s.updateCustomerCardColor);
  const toggleCustomerPin = useCrmStore((s) => s.toggleCustomerPin);
  const createCustomerTag = useCrmStore((s) => s.createCustomerTag);
  const deleteCustomerTag = useCrmStore((s) => s.deleteCustomerTag);
  const saveTask = useCrmStore((s) => s.saveTask);
  const setNewCustomerModalOpen = useCrmStore((s) => s.setNewCustomerModalOpen);

  const [viewMode, setViewMode] = useState<CustomersViewMode>(readInitialViewMode);
  const [statusTab, setStatusTab] = useState<StatusTab>('active');
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilterValue>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [onlyInstallation, setOnlyInstallation] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [passiveTarget, setPassiveTarget] = useState<Customer | null>(null);
  const [lossTarget, setLossTarget] = useState<{
    customer: Customer;
    lossType?: LostCustomerStage;
  } | null>(null);
  const [tagMenuTarget, setTagMenuTarget] = useState<{
    customerId: string;
    anchor: { x: number; y: number };
  } | null>(null);
  const [rowMenuId, setRowMenuId] = useState<string | null>(null);
  const rowMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rowMenuId) return;
    const handlePointerDown = (e: globalThis.MouseEvent) => {
      if (rowMenuRef.current && !rowMenuRef.current.contains(e.target as Node)) {
        setRowMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRowMenuId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [rowMenuId]);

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

  const writable = canWrite(currentUser);

  const openTagContextMenu = (customerId: string, anchor: { x: number; y: number }) => {
    if (!writable) return;
    setTagMenuTarget({ customerId, anchor });
  };

  const handleRowContextMenu = (e: MouseEvent, customerId: string) => {
    if (!writable) return;
    e.preventDefault();
    cancelLongPress();
    openTagContextMenu(customerId, { x: e.clientX, y: e.clientY });
  };

  const handleRowTouchStart = (e: TouchEvent, customerId: string) => {
    if (!writable || e.touches.length !== 1) return;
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
      openTagContextMenu(customerId, { x, y });
    }, 450);
  };

  const handleRowTouchMove = (e: TouchEvent) => {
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

  const handleRowOpenCustomer = (customerId: string, openChat?: boolean) => {
    if (Date.now() < suppressClickUntilRef.current) return;
    openCustomer(customerId, openChat);
  };

  const tagMenuCustomer = useMemo(
    () => (tagMenuTarget ? customers.find((c) => c.id === tagMenuTarget.customerId) ?? null : null),
    [customers, tagMenuTarget],
  );

  const handleSetViewMode = (mode: CustomersViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('fcrm_customers_view', mode);
    } catch {
      // Ignore storage quota errors in restricted modes
    }
  };

  const handleQuickStageChange = (customerId: string, stage: CustomerStage) => {
    if (!writable) return;
    void updateCustomerStage(customerId, stage, '', { suggestFollowUpToast: true });
  };

  const handleLossConfirm = async (lossType: LostCustomerStage, reason: string) => {
    if (!writable || !lossTarget) return;
    await updateCustomerStage(lossTarget.customer.id, lossType, reason);
  };

  const handlePassiveConfirm = async (note: string, reminderDueAt: string | null) => {
    if (!writable || !passiveTarget) return;
    const target = passiveTarget;
    await updateCustomerStage(target.id, 'passive', note);
    if (reminderDueAt) {
      const assignee = target.assignedTo || currentUser?.id || '';
      await saveTask({
        customerId: target.id,
        title: `Повторно проследяване (пасивен) — ${target.companyName}`,
        notes: note || 'Запланувано повторно свързване с пасивен потенциален клиент.',
        dueAt: reminderDueAt,
        assignedTo: assignee,
        notifyUsers: assignee ? [assignee] : [],
      });
    }
  };

  const statusCounts = useMemo(() => {
    let active = 0;
    let passive = 0;
    let lost = 0;
    for (const c of customers) {
      if (isLostStage(c.stage)) lost += 1;
      else if (isPassiveStage(c.stage)) passive += 1;
      else active += 1;
    }
    return { active, passive, lost, all: customers.length };
  }, [customers]);

  const handleSelectStatusTab = (next: StatusTab) => {
    setStatusTab(next);
    setStageFilter('all');
  };

  const countries = useMemo(() => {
    const set = new Set(customers.map((c) => c.country).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, 'bg'));
  }, [customers]);

  const filterStageOptions = useMemo(
    () =>
      STAGE_DEFINITIONS.filter((st) => {
        if (st.legacy && !customers.some((c) => c.stage === 'rejected')) return false;
        if (statusTab === 'active') return !st.isLost && !st.isPassive;
        if (statusTab === 'lost') return Boolean(st.isLost);
        if (statusTab === 'passive') return Boolean(st.isPassive);
        return true;
      }),
    [customers, statusTab],
  );

  const effectiveTagFilter = useMemo(
    () => (tagFilter === 'all' || customerTags.some((t) => t.id === tagFilter) ? tagFilter : 'all'),
    [tagFilter, customerTags],
  );

  const isStageFilterHidden = viewMode !== 'board' && statusTab === 'passive';
  const activeFilterCount =
    (!isStageFilterHidden && stageFilter !== 'all' ? 1 : 0) +
    (countryFilter !== 'all' ? 1 : 0) +
    (effectiveTagFilter !== 'all' ? 1 : 0) +
    (onlyInstallation ? 1 : 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (viewMode !== 'board') {
        if (statusTab === 'active' && (isLostStage(c.stage) || isPassiveStage(c.stage))) {
          return false;
        }
        if (statusTab === 'passive' && !isPassiveStage(c.stage)) {
          return false;
        }
        if (statusTab === 'lost' && !isLostStage(c.stage)) {
          return false;
        }
      }
      if (!isStageFilterHidden && stageFilter === 'active_all' && (isLostStage(c.stage) || isPassiveStage(c.stage) || c.stage === 'completed')) {
        return false;
      }
      if (!isStageFilterHidden && stageFilter === 'lost_all' && !isLostStage(c.stage)) {
        return false;
      }
      if (
        !isStageFilterHidden &&
        stageFilter !== 'all' &&
        stageFilter !== 'active_all' &&
        stageFilter !== 'lost_all' &&
        c.stage !== stageFilter
      ) {
        return false;
      }
      if (countryFilter !== 'all' && c.country !== countryFilter) return false;
      if (effectiveTagFilter !== 'all' && !(c.tags ?? []).includes(effectiveTagFilter)) return false;
      if (onlyInstallation && !c.includesInstallation) return false;
      if (!q) return true;
      const customerTagLabels = (c.tags ?? [])
        .map((id) => customerTags.find((t) => t.id === id)?.label ?? '')
        .join(' ');
      return [
        c.companyName,
        c.contactName,
        c.phone,
        c.email,
        c.country,
        c.city,
        c.rejectionReason,
        customerTagLabels,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [customers, customerTags, query, viewMode, statusTab, isStageFilterHidden, stageFilter, countryFilter, effectiveTagFilter, onlyInstallation]);

  const pinnedCustomers = useMemo(
    () =>
      [...filtered.filter((c) => c.pinned)].sort((a, b) =>
        (b.pinnedAt || b.updatedAt).localeCompare(a.pinnedAt || a.updatedAt),
      ),
    [filtered],
  );

  const regularCustomers = useMemo(
    () => filtered.filter((c) => !c.pinned),
    [filtered],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white">Клиенти</h1>
          <p className="text-xs text-zinc-500">
            Показани: {filtered.length} / {customers.length} клиента
            {writable && (
              <span className="hidden sm:inline"> · Десен клик: цвят, закачане и етикет</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* List / Table / Board Switcher */}
          <div
            data-tour="customers-view-modes"
            role="group"
            aria-label="Режим на преглед на клиенти"
            className="inline-flex rounded-xl border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => handleSetViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                viewMode === 'list'
                  ? 'bg-[#111827] text-[#F37321] dark:bg-[#F37321] dark:text-[#111827]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Списък
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'table'}
              onClick={() => handleSetViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                viewMode === 'table'
                  ? 'bg-[#111827] text-[#F37321] dark:bg-[#F37321] dark:text-[#111827]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Таблица
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'board'}
              onClick={() => handleSetViewMode('board')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                viewMode === 'board'
                  ? 'bg-[#111827] text-[#F37321] dark:bg-[#F37321] dark:text-[#111827]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Табло
            </button>
          </div>

          {writable && (
            <button
              type="button"
              onClick={() => setNewCustomerModalOpen(true)}
              className="kcrm-orange-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs lg:hidden"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Нов клиент
            </button>
          )}
        </div>
      </div>

      {/* Segmented Status Tabs (List & Table modes) */}
      {viewMode !== 'board' && (
        <div
          role="tablist"
          aria-label="Категория клиенти"
          className="kcrm-no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
        >
          {(
            [
              { id: 'active', label: 'Активни', count: statusCounts.active },
              { id: 'passive', label: 'Пасивни', count: statusCounts.passive },
              { id: 'lost', label: 'Загубени', count: statusCounts.lost },
              { id: 'all', label: 'Всички', count: statusCounts.all },
            ] as Array<{ id: StatusTab; label: string; count: number }>
          ).map((t) => {
            const active = statusTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectStatusTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? t.id === 'passive'
                      ? 'border-slate-700 bg-slate-700 text-white dark:border-slate-200 dark:bg-slate-200 dark:text-slate-900'
                      : t.id === 'lost'
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-[#111827] bg-[#111827] text-[#F37321] dark:border-[#F37321] dark:bg-[#F37321] dark:text-[#111827]'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                    active
                      ? 'bg-white/20 text-current dark:bg-black/15'
                      : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Search & Filters (single row on mobile with collapsible filter drawer) */}
      <div className="fcrm-card space-y-2 rounded-2xl p-2.5 sm:space-y-2.5 sm:p-3">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Търси фирма, телефон, държава..."
              aria-label="Търси клиент"
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50/80 ps-9 pe-3 text-sm text-zinc-900 shadow-2xs placeholder:text-zinc-400 focus:border-[#F37321] focus:bg-white focus:ring-2 focus:ring-[#F37321]/20 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white sm:h-10"
            />
          </div>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-label={
              activeFilterCount > 0 ? `Филтри (${activeFilterCount} активни)` : 'Отвори филтри'
            }
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition sm:hidden ${
              filtersOpen || activeFilterCount > 0
                ? 'border-[#F37321] bg-orange-50 text-[#C2551E] dark:bg-orange-950/40 dark:text-[#FF8E42]'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-[#F37321] px-1.5 text-[10px] font-extrabold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        <div className={`${filtersOpen ? 'flex' : 'hidden'} flex-wrap items-center gap-2 sm:flex`}>
          {!(viewMode !== 'board' && statusTab === 'passive') && (
            <select
              aria-label="Филтрирай по етап"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as StageFilterValue)}
              className="h-9 rounded-xl border border-zinc-200 bg-zinc-50/90 px-3 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-300 focus:border-[#F37321] focus:ring-2 focus:ring-[#F37321]/20 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
            >
              <option value="all">Всички етапи</option>
              {statusTab === 'all' && <option value="active_all">Всички активни процеси</option>}
              {statusTab === 'all' && <option value="lost_all">Всички загубени</option>}
              {filterStageOptions.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Филтрирай по държава"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="h-9 rounded-xl border border-zinc-200 bg-zinc-50/90 px-3 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-300 focus:border-[#F37321] focus:ring-2 focus:ring-[#F37321]/20 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">Всички държави</option>
            {countries.map((country) => (
              <option key={country} value={country}>
                {country}
              </option>
            ))}
          </select>

          <select
            aria-label="Филтрирай по етикет"
            value={effectiveTagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="h-9 rounded-xl border border-zinc-200 bg-zinc-50/90 px-3 text-xs font-semibold text-zinc-800 shadow-2xs hover:border-zinc-300 focus:border-[#F37321] focus:ring-2 focus:ring-[#F37321]/20 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">Всички етикети</option>
            {customerTags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyInstallation((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              onlyInstallation
                ? 'border-[#F37321] bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-200'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            С включен монтаж
          </button>
        </div>
      </div>

      {/* Pinned Customers Compact Square Showcase */}
      {pinnedCustomers.length > 0 && (
        <PinnedCustomerSquareGrid
          customers={pinnedCustomers}
          customerTags={customerTags}
          users={users}
          currentUserId={currentUser?.id}
          customerMessages={customerMessages}
          tasks={tasks}
          writable={writable}
          onOpenCustomer={(id, openChat) => openCustomer(id, openChat)}
          onTogglePin={(id) => void toggleCustomerPin(id)}
          onOpenCardMenu={openTagContextMenu}
          onChangeStage={handleQuickStageChange}
          onRequestPassive={(customer) => setPassiveTarget(customer)}
          onRequestLost={(customer, lossType) => setLossTarget({ customer, lossType })}
        />
      )}

      {/* Customers Content: Empty / Board / List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-14 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
            Няма намерени съвпадащи клиенти.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            От бутона <strong>+</strong> отдолу можете да добавите нов клиент или да импортирате списък от Excel.
          </p>
          {viewMode !== 'board' && customers.length > 0 && statusTab !== 'all' && (
            <button
              type="button"
              onClick={() => handleSelectStatusTab('all')}
              className="mt-3 rounded-xl border border-zinc-300 bg-zinc-50 px-3.5 py-1.5 text-xs font-bold text-zinc-800 hover:border-[#F37321] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            >
              Покажи всички клиенти ({customers.length})
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <CustomersDataTable
          customers={filtered}
          onOpenCustomer={(id) => openCustomer(id)}
        />
      ) : viewMode === 'board' ? (
        <CustomersBoardView
          customers={filtered}
          customerTags={customerTags}
          users={users}
          currentUserId={currentUser?.id}
          customerMessages={customerMessages}
          tasks={tasks}
          writable={writable}
          onOpenCustomer={(id, openChat) => openCustomer(id, openChat)}
          onChangeStage={handleQuickStageChange}
          onRequestPassive={(customer) => setPassiveTarget(customer)}
          onRequestLost={(customer, lossType) => setLossTarget({ customer, lossType })}
          onOpenTagMenu={openTagContextMenu}
          onTogglePin={(id) => void toggleCustomerPin(id)}
        />
      ) : regularCustomers.length > 0 ? (
        <div className="space-y-1.5">
          {pinnedCustomers.length > 0 && (
            <h2 className="px-0.5 text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Други клиенти ({regularCustomers.length})
            </h2>
          )}
          <div className="rounded-2xl border border-zinc-200/90 bg-white shadow-xs dark:border-[#273244] dark:bg-[#181E29]">
            {/* Fixed-aligned desktop column header */}
            <div
              aria-hidden="true"
              className="hidden items-center gap-3 rounded-t-2xl border-b border-zinc-200/90 bg-zinc-50/90 px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:border-[#273244] dark:bg-slate-900/70 dark:text-slate-400 sm:flex"
            >
              <span className="min-w-0 flex-1">Фирма</span>
              <span className="hidden w-44 shrink-0 md:block">Държава</span>
              <span className="w-36 shrink-0">Етап</span>
              <span className="hidden w-24 shrink-0 lg:block">Контакт</span>
              <span className="w-28 shrink-0 text-end">Действия</span>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-slate-800/70">
          {regularCustomers.map((c, idx) => {
            const unread = getUnreadCustomerChatCount(customerMessages, c.id, currentUser?.id);
            const openTaskCount = tasks.filter((t) => t.customerId === c.id && !t.completed).length;
            const owner = users.find((u) => u.id === c.assignedTo);
            const lost = isLostStage(c.stage);
            const passive = isPassiveStage(c.stage);
            const colorMeta = getCustomerCardColorMeta(c.cardColor);
            const hasCustomColor = Boolean(c.cardColor && c.cardColor !== 'default');
            const locationText = [c.city, c.country].filter(Boolean).join(', ');
            const stripeColor = hasCustomColor
              ? colorMeta.stripeColor
              : getStageStripeColor(c.stage);
            const lastContactLabel = formatCompactLastContact(c.updatedAt);
            const telHref = c.phone.trim()
              ? `tel:${c.phone.replace(/[^\d+*#]/g, '') || c.phone.trim()}`
              : '';

            const rowToneClass = hasCustomColor
              ? colorMeta.surfaceClass
              : idx % 2 === 0
                ? 'bg-white hover:bg-[#F37321]/[0.05] dark:bg-[#181E29] dark:hover:bg-slate-800/60'
                : 'bg-zinc-50/70 hover:bg-[#F37321]/[0.07] dark:bg-[#1F2735]/85 dark:hover:bg-slate-800/70';
            const isFirst = idx === 0;
            const isLast = idx === regularCustomers.length - 1;

            return (
              <div
                key={c.id}
                onContextMenu={(e) => handleRowContextMenu(e, c.id)}
                onTouchStart={(e) => handleRowTouchStart(e, c.id)}
                onTouchMove={handleRowTouchMove}
                onTouchEnd={cancelLongPress}
                onTouchCancel={cancelLongPress}
                style={{
                  borderInlineStartColor: stripeColor,
                  WebkitTouchCallout: 'none',
                }}
                className={`group flex select-none flex-col gap-1.5 border-s-[3px] px-3 py-1.5 transition-colors sm:flex-row sm:items-center sm:gap-3 sm:px-3.5 sm:py-1.5 ${
                  isFirst ? 'rounded-t-2xl sm:rounded-t-none' : ''
                } ${isLast ? 'rounded-b-2xl' : ''} ${rowToneClass}`}
              >
                {/* Fixed column 1 & 2: Фирма + Държава */}
                <button
                  type="button"
                  onClick={() => handleRowOpenCustomer(c.id)}
                  className="flex min-w-0 flex-1 flex-col gap-0.5 text-start focus-visible:outline-2 focus-visible:outline-[#F37321] sm:flex-row sm:items-center sm:gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {hasCustomColor && (
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: colorMeta.stripeColor }}
                          className="h-2 w-2 shrink-0 rounded-full"
                        />
                      )}
                      <h2 className="truncate text-[13px] font-bold leading-tight text-zinc-900 group-hover:text-[#C2551E] dark:text-white dark:group-hover:text-[#FF8E42]">
                        {c.companyName}
                      </h2>
                      {c.includesInstallation && (
                        <span
                          title="С включен монтаж"
                          className="hidden shrink-0 items-center rounded bg-indigo-50 px-1 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 sm:inline-flex"
                        >
                          <Wrench className="h-2.5 w-2.5" aria-hidden="true" />
                          <span className="sr-only">С включен монтаж</span>
                        </span>
                      )}
                      {openTaskCount > 0 && (
                        <span className="hidden shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 sm:inline-flex">
                          {openTaskCount} зад.
                        </span>
                      )}
                      {(c.tags?.length ?? 0) > 0 && (
                        <span className="hidden shrink-0 xl:inline-flex">
                          <CustomerTagChips
                            tagIds={c.tags}
                            catalog={customerTags}
                            maxVisible={2}
                          />
                        </span>
                      )}
                    </div>

                    <div className="hidden items-center gap-x-1.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 sm:flex">
                      {c.contactName && <span className="truncate">{c.contactName}</span>}
                      <span className="truncate text-zinc-400 dark:text-zinc-500">
                        {c.contactName ? '· ' : ''}
                        {PRODUCT_GROUP_LABELS[c.productGroup].split('(')[0].trim()}
                        {owner ? ` · ${owner.fullName.split(' ')[0]}` : ''}
                      </span>
                      {lost && c.rejectionReason && (
                        <span className="truncate font-medium text-rose-700 dark:text-rose-300">
                          · {c.rejectionReason}
                        </span>
                      )}
                      {passive && c.rejectionReason && (
                        <span className="truncate font-medium text-slate-600 dark:text-slate-300">
                          · {c.rejectionReason}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Fixed column 2: Държава */}
                  <div className="hidden w-44 shrink-0 items-center gap-1 text-[11px] text-zinc-600 md:flex dark:text-zinc-400">
                    {locationText ? (
                      <span className="inline-flex items-center gap-1 truncate font-medium text-zinc-700 dark:text-zinc-300">
                        <MapPin className="h-3 w-3 shrink-0 text-[#F37321]/80" aria-hidden="true" />
                        <span className="truncate">{locationText}</span>
                      </span>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </div>
                </button>

                {/* Fixed columns 3, 4 & 5: Етап + Последен контакт + Действия */}
                <div
                  data-no-longpress="true"
                  className="flex items-center justify-between gap-2 sm:shrink-0 sm:justify-end sm:gap-3"
                >
                  {/* Column 3: Етап */}
                  <div className="flex min-w-0 items-center gap-1.5 sm:w-36 sm:shrink-0">
                    <span className="sm:hidden">
                      <QuickStageMenu
                        customer={c}
                        writable={writable}
                        labelVariant="short"
                        onSelectStage={(stage) => handleQuickStageChange(c.id, stage)}
                        onSelectPassive={() => setPassiveTarget(c)}
                        onSelectLost={(lossType) => setLossTarget({ customer: c, lossType })}
                      />
                    </span>
                    {lastContactLabel && (
                      <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 sm:hidden">
                        · {lastContactLabel}
                      </span>
                    )}
                    <span className="hidden sm:inline-flex">
                      <QuickStageMenu
                        customer={c}
                        writable={writable}
                        labelVariant="short"
                        onSelectStage={(stage) => handleQuickStageChange(c.id, stage)}
                        onSelectPassive={() => setPassiveTarget(c)}
                        onSelectLost={(lossType) => setLossTarget({ customer: c, lossType })}
                      />
                    </span>

                    {writable && passive && (
                      <button
                        type="button"
                        onClick={() => handleQuickStageChange(c.id, getReopenStageForPassive())}
                        aria-label={`Активирай ${c.companyName}`}
                        title="Активирай"
                        className="hidden shrink-0 items-center rounded-md bg-[#111827] p-1 text-[#F37321] transition hover:bg-zinc-800 dark:bg-[#F37321] dark:text-[#111827] sm:inline-flex"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {/* Column 4: Последен контакт */}
                  <div className="hidden w-24 shrink-0 whitespace-nowrap text-[11px] font-medium text-zinc-500 dark:text-zinc-400 lg:block">
                    {lastContactLabel || '—'}
                  </div>

                  {/* Column 5: Действия (WhatsApp + Обади се + Меню — fixed slots) */}
                  <div className="flex shrink-0 items-center justify-end gap-1 sm:w-28">
                    {c.phone.trim() ? (
                      <a
                        href={buildWhatsAppUrl(c.phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Пишете на ${c.companyName} в WhatsApp`}
                        title="WhatsApp"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700 transition hover:border-emerald-600 hover:bg-emerald-600 hover:text-white dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <span aria-hidden="true" className="hidden h-7 w-7 shrink-0 sm:inline-block" />
                    )}

                    {telHref ? (
                      <a
                        href={telHref}
                        aria-label={`Обадете се на ${c.companyName} (${c.phone})`}
                        title={`Обади се: ${c.phone}`}
                        className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:border-[#F37321] hover:text-[#C2551E] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-[#F37321] dark:hover:text-[#FF8E42] sm:inline-flex"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <span aria-hidden="true" className="hidden h-7 w-7 shrink-0 sm:inline-block" />
                    )}

                    <div ref={rowMenuId === c.id ? rowMenuRef : undefined} className="relative">
                      <button
                        type="button"
                        aria-expanded={rowMenuId === c.id}
                        aria-haspopup="menu"
                        aria-label={
                          unread > 0
                            ? `${c.companyName} други действия (${unread} непрочетени съобщения)`
                            : `${c.companyName} други действия`
                        }
                        title="Други действия"
                        onClick={() => setRowMenuId((prev) => (prev === c.id ? null : c.id))}
                        className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                          rowMenuId === c.id
                            ? 'border-[#F37321] bg-amber-50 text-[#D97706] dark:bg-amber-950/60 dark:text-[#F37321]'
                            : 'border-zinc-200 bg-white text-zinc-600 hover:border-[#F37321] hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white'
                        }`}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        {unread > 0 && (
                          <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F37321] px-1 text-[9px] font-extrabold text-[#111827]">
                            {unread > 9 ? '9+' : unread}
                          </span>
                        )}
                      </button>

                      {rowMenuId === c.id && (
                        <div
                          role="menu"
                          aria-label={`Меню с действия за ${c.companyName}`}
                          className="absolute end-0 top-full z-40 mt-1.5 w-52 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-[#181E29]"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setRowMenuId(null);
                              openCustomer(c.id, true);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
                          >
                            <span className="inline-flex items-center gap-2">
                              <MessageSquare className="h-3.5 w-3.5 text-[#F37321]" />
                              Екипен чат
                            </span>
                            {unread > 0 && (
                              <span className="rounded-full bg-[#F37321] px-1.5 py-0.5 text-[10px] font-extrabold text-[#111827]">
                                {unread}
                              </span>
                            )}
                          </button>

                          {writable && (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setRowMenuId(null);
                                  void toggleCustomerPin(c.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
                              >
                                <Pin
                                  className={`h-3.5 w-3.5 text-[#F37321] ${c.pinned ? 'fill-current' : ''}`}
                                />
                                <span>{c.pinned ? 'Откачи отгоре' : 'Закачи отгоре'}</span>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setRowMenuId(null);
                                  openTagContextMenu(c.id, { x: rect.left, y: rect.bottom + 4 });
                                }}
                                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
                              >
                                <Palette className="h-3.5 w-3.5 text-[#F37321]" />
                                <span>Етикети и цвят на картата</span>
                              </button>
                            </>
                          )}

                          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setRowMenuId(null);
                              openCustomer(c.id);
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            <UserRound className="h-3.5 w-3.5" />
                            <span>Отвори профила</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
            </div>
          </div>
        </div>
      ) : null}

      {tagMenuTarget && tagMenuCustomer && (
        <CustomerTagContextMenu
          customerName={tagMenuCustomer.companyName}
          anchor={tagMenuTarget.anchor}
          selectedTagIds={tagMenuCustomer.tags}
          catalog={customerTags}
          cardColor={tagMenuCustomer.cardColor}
          pinned={Boolean(tagMenuCustomer.pinned)}
          onChangeTags={(next) => void updateCustomerTags(tagMenuCustomer.id, next)}
          onChangeCardColor={(color) => void updateCustomerCardColor(tagMenuCustomer.id, color)}
          onTogglePin={() => void toggleCustomerPin(tagMenuCustomer.id)}
          onCreateTag={createCustomerTag}
          onDeleteTag={deleteCustomerTag}
          onClose={() => setTagMenuTarget(null)}
        />
      )}

      {passiveTarget && (
        <PassiveCustomerModal
          open
          companyName={passiveTarget.companyName}
          initialReason={passiveTarget.stage === 'passive' ? passiveTarget.rejectionReason : ''}
          onClose={() => setPassiveTarget(null)}
          onConfirm={handlePassiveConfirm}
        />
      )}

      {lossTarget && (
        <LossReasonModal
          open
          companyName={lossTarget.customer.companyName}
          currentStage={lossTarget.customer.stage}
          initialLossType={lossTarget.lossType}
          initialReason={lossTarget.customer.rejectionReason}
          onClose={() => setLossTarget(null)}
          onConfirm={handleLossConfirm}
        />
      )}
    </div>
  );
}
