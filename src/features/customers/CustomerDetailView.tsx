import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  ChevronDown,
  ChevronRight,
  Clock,
  CheckSquare,
  Container,
  Edit3,
  ExternalLink,
  FileDown,
  FileText,
  FolderKanban,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Pin,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '@/components/ui/ConfirmModal/ConfirmModal';
import { CustomerTimelinePanel } from '@/components/ui/CustomerTimelinePanel/CustomerTimelinePanel';
import {
  CustomerTagChips,
  CustomerTagPicker,
} from '@/components/ui/CustomerTagPicker/CustomerTagPicker';
import { LossReasonModal } from '@/components/ui/LossReasonModal/LossReasonModal';
import { PassiveCustomerModal } from '@/components/ui/PassiveCustomerModal/PassiveCustomerModal';
import { StagePipelineBar } from '@/components/ui/StagePipelineBar/StagePipelineBar';
import { getCustomerCardColorMeta, PRODUCT_GROUP_LABELS } from '@/domain/constants';
import { buildFollowUpDueDate } from '@/domain/stages';
import { buildWhatsAppUrl } from '@/domain/pricing';
import { canManageUsers, canWrite, getUnreadCustomerChatCount } from '@/domain/permissions';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer, CustomerDetailTab, CustomerStage, LostCustomerStage } from '@/types/crm';
import { NewCustomerModal } from './NewCustomerModal';
import { WorkspaceBoard } from './WorkspaceBoard';
import { PricingQuotePanel } from './PricingQuotePanel';
import { CustomerProjectsPanel } from './CustomerProjectsPanel';
import { CustomerTasksPanel, LogisticsPanel } from './LogisticsTasksPanel';
import { CustomerChatWidget } from './CustomerChatDrawer';

interface CustomerDetailViewProps {
  customer: Customer;
  mode?: 'page' | 'modal';
}

export function CustomerDetailView({ customer, mode = 'page' }: CustomerDetailViewProps) {
  const user = useCrmStore((s) => s.user);
  const selectedCustomerTab = useCrmStore((s) => s.selectedCustomerTab);
  const setCustomerWorkspaceSubTab = useCrmStore((s) => s.setCustomerWorkspaceSubTab);
  const closeCustomer = useCrmStore((s) => s.closeCustomer);
  const updateCustomer = useCrmStore((s) => s.updateCustomer);
  const updateCustomerStage = useCrmStore((s) => s.updateCustomerStage);
  const updateCustomerTags = useCrmStore((s) => s.updateCustomerTags);
  const updateCustomerCardColor = useCrmStore((s) => s.updateCustomerCardColor);
  const toggleCustomerPin = useCrmStore((s) => s.toggleCustomerPin);
  const createCustomerTag = useCrmStore((s) => s.createCustomerTag);
  const deleteCustomerTag = useCrmStore((s) => s.deleteCustomerTag);
  const customerTags = useCrmStore((s) => s.customerTags);
  const deleteCustomer = useCrmStore((s) => s.deleteCustomer);
  const saveTask = useCrmStore((s) => s.saveTask);
  const workspaceItems = useCrmStore((s) => s.workspaceItems);
  const customerMessages = useCrmStore((s) => s.customerMessages);
  const setChatDrawerOpen = useCrmStore((s) => s.setChatDrawerOpen);
  const customerProjects = useCrmStore((s) => s.customerProjects);
  const tasks = useCrmStore((s) => s.tasks);

  const [tab, setTab] = useState<CustomerDetailTab>(selectedCustomerTab);
  const [editOpen, setEditOpen] = useState(false);
  const [passiveModalOpen, setPassiveModalOpen] = useState(false);
  const [lossModalOpen, setLossModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showFollowUpPrompt, setShowFollowUpPrompt] = useState(false);
  const [moreTabsOpen, setMoreTabsOpen] = useState(false);
  const [tabsCanScroll, setTabsCanScroll] = useState(false);
  const [tabsOverflowLeft, setTabsOverflowLeft] = useState(false);
  const [tabsOverflowRight, setTabsOverflowRight] = useState(false);
  const moreTabsRef = useRef<HTMLDivElement>(null);
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const tabsListRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Partial<Record<CustomerDetailTab, HTMLButtonElement | null>>>({});

  const handleSelectTab = (next: CustomerDetailTab) => {
    setTab(next);
    setCustomerWorkspaceSubTab(customer.id, next);
  };

  useEffect(() => {
    setTab(selectedCustomerTab);
  }, [selectedCustomerTab, customer.id]);

  useEffect(() => {
    const activeBtn = tabButtonRefs.current[tab];
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [tab]);

  useEffect(() => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const listEl = tabsListRef.current;
    const checkOverflow = () => {
      if (el.clientWidth === 0) {
        setTabsCanScroll(false);
        setTabsOverflowLeft(false);
        setTabsOverflowRight(false);
        return;
      }
      const contentWidth =
        listEl && listEl.scrollWidth > 0 ? listEl.scrollWidth : el.scrollWidth;
      const canScroll = contentWidth > el.clientWidth + 4;
      setTabsCanScroll(canScroll);
      setTabsOverflowLeft(canScroll && el.scrollLeft > 4);
      setTabsOverflowRight(canScroll && el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    };
    checkOverflow();
    el.addEventListener('scroll', checkOverflow, { passive: true });
    window.addEventListener('resize', checkOverflow);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(checkOverflow);
      resizeObserver.observe(el);
      if (listEl) resizeObserver.observe(listEl);
    }
    return () => {
      el.removeEventListener('scroll', checkOverflow);
      window.removeEventListener('resize', checkOverflow);
      resizeObserver?.disconnect();
    };
  }, [customer.id, tab, mode]);

  useEffect(() => {
    if (!moreTabsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreTabsRef.current && !moreTabsRef.current.contains(e.target as Node)) {
        setMoreTabsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreTabsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreTabsOpen]);

  useEffect(() => {
    setShowFollowUpPrompt(false);
    void (false);
    void (null);
    void (null);
  }, [customer.id]);

  const writable = canWrite(user);
  const isAdmin = canManageUsers(user);
  const unreadCustomerChat = getUnreadCustomerChatCount(customerMessages, customer.id, user?.id);
  const hasContactPillsBeforeChat = Boolean(customer.phone.trim()) || Boolean(customer.email);

  const notesCount = workspaceItems.filter(
    (w) => w.customerId === customer.id && w.bucket === 'note',
  ).length;
  const clientFilesCount = workspaceItems.filter(
    (w) => w.customerId === customer.id && w.bucket === 'client_file',
  ).length;
  const ourDocsCount = workspaceItems.filter(
    (w) => w.customerId === customer.id && w.bucket === 'our_doc',
  ).length;
  const openTasksCount = tasks.filter((t) => t.customerId === customer.id && !t.completed).length;
  const projectsCount = customerProjects.filter((p) => p.customerId === customer.id).length;

  const handleStageSelect = async (stage: CustomerStage) => {
    if (!writable || stage === customer.stage) return;
    const prevStage = customer.stage;
    await updateCustomerStage(customer.id, stage, '');
    if (stage === 'quote_sent' && prevStage !== 'quote_sent') {
      setShowFollowUpPrompt(true);
    } else if (stage !== 'quote_sent') {
      setShowFollowUpPrompt(false);
    }
  };

  const handleLossConfirm = async (lossType: LostCustomerStage, reason: string) => {
    if (!writable) return;
    setShowFollowUpPrompt(false);
    await updateCustomerStage(customer.id, lossType, reason);
  };

  const handlePassiveConfirm = async (note: string, reminderDueAt: string | null) => {
    if (!writable) return;
    setShowFollowUpPrompt(false);
    await updateCustomerStage(customer.id, 'passive', note);
    if (reminderDueAt) {
      const assignee = customer.assignedTo || user?.id || '';
      await saveTask({
        customerId: customer.id,
        title: `Повторно проследяване (пасивен) — ${customer.companyName}`,
        notes: note || 'Запланувано повторно свързване с пасивен потенциален клиент.',
        dueAt: reminderDueAt,
        assignedTo: assignee,
        notifyUsers: assignee ? [assignee] : [],
      });
    }
  };

  const handleAddFollowUpTask = async () => {
    const assignee = customer.assignedTo || user?.id || '';
    setShowFollowUpPrompt(false);
    await saveTask({
      customerId: customer.id,
      title: `Проследяване на оферта — ${customer.companyName}`,
      notes: 'Проверка на обратна връзка от клиента 3 дни след изпратена оферта.',
      dueAt: buildFollowUpDueDate(new Date(), 3),
      assignedTo: assignee,
      notifyUsers: assignee ? [assignee] : [],
    });
  };

  const handleToggleInstallation = async () => {
    if (!writable) return;
    await updateCustomer(customer.id, { includesInstallation: !customer.includesInstallation });
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteCustomer(customer.id);
      setDeleteModalOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const PRIMARY_TABS: Array<{ id: CustomerDetailTab; label: string; icon: typeof StickyNote; badge?: number }> = [
    { id: 'timeline', label: 'Обобщение', icon: Clock },
    { id: 'notes', label: 'Бележки', icon: StickyNote, badge: notesCount },
    { id: 'client_files', label: 'Файлове/Оферти', icon: FileDown, badge: clientFilesCount + ourDocsCount },
    { id: 'tasks', label: 'Задачи', icon: CheckSquare, badge: openTasksCount },
  ];

  const SECONDARY_TABS: Array<{ id: CustomerDetailTab; label: string; icon: typeof StickyNote; badge?: number }> = [
    { id: 'our_docs', label: 'Оферти', icon: FileText, badge: ourDocsCount },
    { id: 'projects', label: 'Проекти', icon: FolderKanban, badge: projectsCount },
    { id: 'pricing', label: 'Цени и PDF', icon: Calculator },
    { id: 'logistics', label: 'Логистика', icon: Container },
  ];

  const activeSecondaryTab = SECONDARY_TABS.find((t) => t.id === tab) ?? null;
  const secondaryBadgeTotal = SECONDARY_TABS.filter((t) => t.id !== 'our_docs').reduce(
    (sum, t) => sum + (t.badge ?? 0),
    0,
  );

  const isModal = mode === 'modal';
  const cardColorMeta = getCustomerCardColorMeta(customer.cardColor);

  const hasCustomCardColor = Boolean(customer.cardColor && customer.cardColor !== 'default');

  const renderHeaderUtilityActions = () => (
    <div className="flex flex-wrap items-center gap-1.5">
      {customer.driveFolderUrl && (
        <a
          href={customer.driveFolderUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <ExternalLink className="h-3.5 w-3.5 text-[#F37321]" />
          Drive
        </a>
      )}
      {!isModal && writable && (
        <button
          type="button"
          aria-pressed={Boolean(customer.pinned)}
          onClick={() => void toggleCustomerPin(customer.id)}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            customer.pinned
              ? 'border-[#F37321] bg-amber-100 text-amber-950 dark:bg-amber-950/70 dark:text-amber-200'
              : 'border-zinc-200 bg-white text-zinc-700 hover:border-[#F37321] hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
          }`}
        >
          <Pin className={`h-3.5 w-3.5 text-[#F37321] ${customer.pinned ? 'fill-current' : ''}`} />
          <span>{customer.pinned ? 'Закачен' : 'Закачи отгоре'}</span>
        </button>
      )}
      {writable && (
        <button
          type="button"
          onClick={() => setEditOpen(true)}
          className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <Edit3 className="h-3.5 w-3.5" />
          Редактирай
        </button>
      )}
      {isAdmin && (
        <button
          type="button"
          onClick={() => setDeleteModalOpen(true)}
          aria-label="Изтрий клиента"
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-zinc-900"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-3 pb-16">
      {/* Top Back button on tablet/mobile full-page only; utility actions live inside hero card */}
      {!isModal && (
        <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
          <button
            type="button"
            onClick={closeCustomer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Обратно към списъка с клиенти
          </button>
        </div>
      )}

      {/* Compact Customer Profile Card */}
      <div
        style={hasCustomCardColor ? { borderInlineStartColor: cardColorMeta.stripeColor } : undefined}
        className={`space-y-3 rounded-2xl border p-3.5 shadow-xs transition sm:p-4 ${
          hasCustomCardColor ? 'border-s-4' : ''
        } ${cardColorMeta.heroClass}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {!isModal && (
              <h1 className="text-xl font-extrabold text-zinc-900 dark:text-white sm:text-2xl">
                {customer.companyName}
              </h1>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {!isModal && customer.contactName ? `${customer.contactName} · ` : ''}
                {PRODUCT_GROUP_LABELS[customer.productGroup]}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F37321]" />
                {[customer.city, customer.country].filter(Boolean).join(', ')}
                {customer.address ? ` — ${customer.address}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <CustomerTagChips
                tagIds={customer.tags}
                catalog={customerTags}
                size="sm"
                onRemove={
                  writable
                    ? (tagId) =>
                        void updateCustomerTags(
                          customer.id,
                          (customer.tags ?? []).filter((id) => id !== tagId),
                        )
                    : undefined
                }
              />
              <CustomerTagPicker
                selectedTagIds={customer.tags}
                catalog={customerTags}
                writable={writable}
                align="start"
                cardColor={customer.cardColor}
                pinned={Boolean(customer.pinned)}
                onChangeTags={(next) => void updateCustomerTags(customer.id, next)}
                onChangeCardColor={(color) => void updateCustomerCardColor(customer.id, color)}
                onTogglePin={() => void toggleCustomerPin(customer.id)}
                onCreateTag={createCustomerTag}
                onDeleteTag={deleteCustomerTag}
              />
              {customer.cardColor && customer.cardColor !== 'default' && (
                <span
                  role="img"
                  aria-label={`Цвят на картата: ${cardColorMeta.label}`}
                  title={`Цвят на картата: ${cardColorMeta.label}`}
                  style={{ backgroundColor: cardColorMeta.swatch }}
                  className="inline-block h-3 w-3 rounded-full border border-black/15"
                />
              )}
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            {renderHeaderUtilityActions()}

            {/* Direct Contact Action Pills (hidden on mobile modal because bottom toolbar already shows WhatsApp/Ara/Mail) */}
            <div className={`${isModal ? 'hidden sm:flex' : 'flex'} flex-wrap items-center gap-1.5`}>
              {Boolean(customer.phone.trim()) && (
                <>
                  <a
                    href={buildWhatsAppUrl(customer.phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={`tel:${customer.phone.replace(/[^\d+*#]/g, '') || customer.phone.trim()}`}
                    aria-label={`Обадете се на ${customer.companyName} (${customer.phone})`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#F37321]" />
                    {customer.phone}
                  </a>
                </>
              )}
              {customer.email && (
                <a
                  href={`mailto:${customer.email}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  <Mail className="h-3.5 w-3.5 text-[#F37321]" />
                  Имейл
                </a>
              )}
              {hasContactPillsBeforeChat && (
                <span
                  aria-hidden="true"
                  className={`mx-0.5 h-6 w-px shrink-0 bg-zinc-200 dark:bg-slate-700 ${
                    isModal ? 'inline-block' : 'hidden lg:inline-block'
                  }`}
                />
              )}
              <button
                type="button"
                onClick={() => setChatDrawerOpen(true)}
                aria-label={`Отвори екипния чат за ${customer.companyName} (${unreadCustomerChat} непрочетени)`}
                className={`${
                  isModal ? 'inline-flex' : 'hidden lg:inline-flex'
                } items-center gap-1.5 rounded-xl border border-zinc-300 bg-zinc-100/90 px-3 py-2 text-xs font-semibold text-zinc-900 transition hover:border-zinc-400 hover:bg-zinc-200/80 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700`}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-zinc-700 dark:text-slate-200" aria-hidden="true" />
                <span>Чат с клиента</span>
                {unreadCustomerChat > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F37321] px-1 text-[10px] font-extrabold leading-none text-white">
                    {unreadCustomerChat > 9 ? '9+' : unreadCustomerChat}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Stage Progress Stepper + Separate Loss Flow */}
        <StagePipelineBar
          customer={customer}
          writable={writable}
          showFollowUpPrompt={showFollowUpPrompt}
          onSelectStage={(stage) => void handleStageSelect(stage)}
          onOpenPassiveModal={() => setPassiveModalOpen(true)}
          onOpenLossModal={() => setLossModalOpen(true)}
          onToggleInstallation={() => void handleToggleInstallation()}
          onAddFollowUpTask={() => void handleAddFollowUpTask()}
          onDismissFollowUpPrompt={() => setShowFollowUpPrompt(false)}
        />
      </div>

      {/* Workspace Navigation Tabs (4 primary tabs + Други dropdown for secondary tools) */}
      <div className="flex items-center gap-1.5 pb-1">
        <div className="relative min-w-0 flex-1">
          <div
            ref={tabsScrollRef}
            data-testid="customer-tabs-scroll"
            onWheel={(e) => {
              const el = e.currentTarget;
              if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                el.scrollLeft += e.deltaY;
              }
            }}
            className="kcrm-no-scrollbar flex scroll-px-2 overflow-x-auto"
          >
            <div ref={tabsListRef} data-testid="customer-tabs-list" className="flex shrink-0 gap-1.5">
              {PRIMARY_TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    ref={(el) => {
                      tabButtonRefs.current[t.id] = el;
                    }}
                    type="button"
                    onClick={() => {
                      handleSelectTab(t.id);
                      setMoreTabsOpen(false);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-[#111827] text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                        : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-[#273244] dark:bg-[#181E29] dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                    {typeof t.badge === 'number' && t.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          active
                            ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-900'
                            : 'bg-zinc-200 text-zinc-800 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {tabsCanScroll && (
              <div
                aria-hidden="true"
                data-testid="customer-tabs-end-spacer"
                className="hidden w-9 shrink-0 sm:block"
              />
            )}
          </div>
          {tabsOverflowLeft && (
            <div
              aria-hidden="true"
              data-testid="customer-tabs-left-fade"
              className={`pointer-events-none absolute inset-y-0 start-0 w-4 bg-gradient-to-r to-transparent ${
                isModal
                  ? 'from-zinc-50 dark:from-[#111827]'
                  : 'from-[#F4F5F7] dark:from-[#111827]'
              }`}
            />
          )}
          {tabsOverflowRight && (
            <>
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 end-0 w-4 bg-gradient-to-l to-transparent sm:w-9 ${
                  isModal
                    ? 'from-zinc-50 dark:from-[#111827]'
                    : 'from-[#F4F5F7] dark:from-[#111827]'
                }`}
              />
              <button
                type="button"
                aria-label="Превърти разделите надясно"
                onClick={() => tabsScrollRef.current?.scrollBy({ left: 160, behavior: 'smooth' })}
                className="absolute end-0 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white/95 text-zinc-700 shadow-xs transition hover:bg-zinc-100 dark:border-slate-700 dark:bg-[#181E29]/95 dark:text-slate-200 dark:hover:bg-slate-800 sm:flex"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        <div ref={moreTabsRef} className="relative shrink-0">
          <button
            type="button"
            aria-expanded={moreTabsOpen}
            aria-haspopup="menu"
            aria-label="Други раздели за клиента"
            onClick={() => setMoreTabsOpen((prev) => !prev)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
              activeSecondaryTab
                ? 'bg-[#111827] text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-[#273244] dark:bg-[#181E29] dark:text-slate-300'
            }`}
          >
            {activeSecondaryTab ? (
              <>
                <activeSecondaryTab.icon className="h-3.5 w-3.5" />
                <span>{activeSecondaryTab.label}</span>
                {typeof activeSecondaryTab.badge === 'number' && activeSecondaryTab.badge > 0 && (
                  <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold text-white dark:bg-zinc-900/15 dark:text-zinc-900">
                    {activeSecondaryTab.badge}
                  </span>
                )}
              </>
            ) : (
              <>
                <span>Други</span>
                {secondaryBadgeTotal > 0 && (
                  <span className="rounded-full bg-zinc-200 px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-800 dark:bg-slate-800 dark:text-slate-200">
                    {secondaryBadgeTotal}
                  </span>
                )}
              </>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${moreTabsOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {moreTabsOpen && (
            <div
              role="menu"
              aria-label="Други раздели"
              className="absolute end-0 top-full z-40 mt-1.5 w-48 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-[#273244] dark:bg-[#181E29]"
            >
              {SECONDARY_TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleSelectTab(t.id);
                      setMoreTabsOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-[#111827] text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </span>
                    {typeof t.badge === 'number' && t.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          active
                            ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-900'
                            : 'bg-zinc-200 text-zinc-800 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Active Workspace Tab Content */}
      <div>
        {tab === 'timeline' && (
          <CustomerTimelinePanel customer={customer} onOpenTab={(target) => handleSelectTab(target)} />
        )}
        {tab === 'projects' && <CustomerProjectsPanel customer={customer} />}
        {tab === 'notes' && <WorkspaceBoard customer={customer} bucket="note" />}
        {tab === 'client_files' && (
          <div className="space-y-4">
            <WorkspaceBoard
              customer={customer}
              bucket="client_file"
            />
            <WorkspaceBoard
              customer={customer}
              bucket="our_doc"
            />
          </div>
        )}
        {tab === 'our_docs' && (
          <WorkspaceBoard
            customer={customer}
            bucket="our_doc"
          />
        )}
        {tab === 'pricing' && (
          <PricingQuotePanel
            customer={customer}
          />
        )}
        {tab === 'logistics' && <LogisticsPanel customer={customer} />}
        {tab === 'tasks' && <CustomerTasksPanel customer={customer} />}
      </div>

      {/* Always-Visible Bottom-Right Team Chat Button & Drawer */}
      <CustomerChatWidget customer={customer} inModal={isModal} />

      <NewCustomerModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        editingCustomer={customer}
      />

      {/* Connected email modal disabled in F CRM */}

      <PassiveCustomerModal
        open={passiveModalOpen}
        companyName={customer.companyName}
        initialReason={customer.stage === 'passive' ? customer.rejectionReason : ''}
        onClose={() => setPassiveModalOpen(false)}
        onConfirm={handlePassiveConfirm}
      />

      <LossReasonModal
        open={lossModalOpen}
        companyName={customer.companyName}
        currentStage={customer.stage}
        initialReason={customer.rejectionReason}
        onClose={() => setLossModalOpen(false)}
        onConfirm={handleLossConfirm}
      />

      <ConfirmModal
        open={deleteModalOpen}
        title="Изтриване на клиентския запис"
        description={`Сигурни ли сте, че искате да изтриете записа за ${customer.companyName}? Това действие е необратимо.`}
        confirmLabel="Да, изтрий клиента"
        cancelLabel="Отказ"
        tone="danger"
        busy={deleting}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
