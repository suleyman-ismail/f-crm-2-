import { useEffect, useRef, useState } from 'react';
import {
  BookOpenText,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  MoreHorizontal,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { getCustomerCardColorMeta } from '@/domain/constants';
import type { WorkspaceSectionId } from '@/domain/workspaceTabs';
import { useCrmStore } from '@/store/useCrmStore';

const SECTION_META: Record<
  WorkspaceSectionId,
  { label: string; icon: typeof LayoutDashboard }
> = {
  dashboard: { label: 'Табло', icon: LayoutDashboard },
  customers: { label: 'Клиенти', icon: Users },
  calendar: { label: 'Календар и задачи', icon: CalendarDays },
  journal: { label: 'Дневник', icon: BookOpenText },
  settings: { label: 'Настройки', icon: Settings },
};

export function WorkspaceTabBar() {
  const workspaceTabs = useCrmStore((s) => s.workspaceTabs);
  const activeWorkspaceTabId = useCrmStore((s) => s.activeWorkspaceTabId);
  const activateWorkspaceTab = useCrmStore((s) => s.activateWorkspaceTab);
  const closeWorkspaceTab = useCrmStore((s) => s.closeWorkspaceTab);
  const closeOtherWorkspaceTabs = useCrmStore((s) => s.closeOtherWorkspaceTabs);
  const closeAllCustomerTabs = useCrmStore((s) => s.closeAllCustomerTabs);
  const customers = useCrmStore((s) => s.customers);

  const [overflowLeft, setOverflowLeft] = useState(false);
  const [overflowRight, setOverflowRight] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const tabRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const menuRef = useRef<HTMLDivElement>(null);

  const closableCount = workspaceTabs.filter((t) => !(t.kind === 'section' && t.pinned)).length;
  const openCustomerCount = workspaceTabs.filter((t) => t.kind === 'customer').length;

  useEffect(() => {
    const activeEl = tabRefs.current[activeWorkspaceTabId];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [activeWorkspaceTabId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const listEl = listRef.current;
    const checkOverflow = () => {
      if (el.clientWidth === 0) {
        setOverflowLeft(false);
        setOverflowRight(false);
        return;
      }
      setOverflowLeft(el.scrollLeft > 4);
      setOverflowRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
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
  }, [workspaceTabs.length, activeWorkspaceTabId]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <nav
      data-tour="workspace-tabs"
      aria-label="Отворени раздели в работното пространство"
      className="sticky top-0 z-20 hidden h-12 shrink-0 items-center gap-1 border-b border-zinc-300/80 bg-zinc-200/90 px-2 backdrop-blur dark:border-[#273244] dark:bg-[#1E2430]/95 lg:flex"
    >
      {overflowLeft && (
        <button
          type="button"
          aria-label="Превърти отворените раздели наляво"
          onClick={() => scrollRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition hover:bg-zinc-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}

      <div
        ref={scrollRef}
        onWheel={(e) => {
          const el = e.currentTarget;
          if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
          }
        }}
        className="kcrm-no-scrollbar flex h-full min-w-0 flex-1 items-end overflow-x-auto"
      >
        <ul ref={listRef} className="flex h-full shrink-0 items-end gap-1 pt-1.5">
          {workspaceTabs.map((tab) => {
            const isActive = tab.id === activeWorkspaceTabId;

            if (tab.kind === 'section') {
              const meta = SECTION_META[tab.section];
              const Icon = meta.icon;

              return (
                <li
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1 && !tab.pinned) {
                      e.preventDefault();
                      closeWorkspaceTab(tab.id);
                    }
                  }}
                  className={`group flex h-9 shrink-0 items-center rounded-t-xl border transition ${
                    isActive
                      ? 'relative z-10 -mb-px h-[37px] border-x border-t border-zinc-300/80 border-b-white bg-white font-bold text-slate-950 shadow-[0_-1px_4px_rgba(0,0,0,0.06)] dark:border-[#273244] dark:border-b-[#0D1118] dark:bg-[#0D1118] dark:text-white'
                      : 'border-transparent border-r-zinc-300/60 text-zinc-600 hover:bg-zinc-300/55 hover:text-zinc-900 dark:border-r-slate-700/60 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => activateWorkspaceTab(tab.id)}
                    title={meta.label}
                    className={`flex h-full items-center gap-1.5 whitespace-nowrap px-3 text-xs focus-visible:outline-2 focus-visible:outline-[#F37321] ${
                      tab.pinned ? 'rounded-t-xl' : 'rounded-ts-xl pe-1.5'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-[#F37321]' : 'text-zinc-500 dark:text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{meta.label}</span>
                  </button>

                  {!tab.pinned && (
                    <button
                      type="button"
                      aria-label={`Затвори раздел ${meta.label}`}
                      onClick={() => closeWorkspaceTab(tab.id)}
                      className="me-1.5 flex h-5 w-5 items-center justify-center rounded-md text-zinc-500 opacity-70 transition hover:bg-zinc-200 hover:text-zinc-900 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#F37321] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            }

            const customer = customers.find((c) => c.id === tab.customerId);
            const label = customer?.companyName ?? 'Клиент';
            const colorMeta = getCustomerCardColorMeta(customer?.cardColor);
            const hasCustomColor = Boolean(customer?.cardColor && customer.cardColor !== 'default');
            const dotColor = colorMeta.stripeColor || colorMeta.swatch;

            return (
              <li
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    closeWorkspaceTab(tab.id);
                  }
                }}
                className={`group flex h-9 shrink-0 items-center rounded-t-xl border-b-2 transition ${
                  isActive
                    ? 'border-[#F37321] bg-[#F4F5F7] font-bold text-slate-950 dark:bg-[#111827] dark:text-white'
                    : 'border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <button
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => activateWorkspaceTab(tab.id)}
                  title={label}
                  className="flex h-full items-center gap-1.5 whitespace-nowrap rounded-ts-xl ps-3 pe-1.5 text-xs focus-visible:outline-2 focus-visible:outline-[#F37321]"
                >
                  {hasCustomColor ? (
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: dotColor }}
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                    />
                  ) : (
                    <Building2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-[#F37321]' : 'text-zinc-500 dark:text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="max-w-[165px] truncate">{label}</span>
                </button>

                <button
                  type="button"
                  aria-label={`Затвори раздел ${label}`}
                  onClick={() => closeWorkspaceTab(tab.id)}
                  className="me-1.5 flex h-5 w-5 items-center justify-center rounded-md text-zinc-500 opacity-70 transition hover:bg-zinc-200 hover:text-zinc-900 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#F37321] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {overflowRight && (
        <button
          type="button"
          aria-label="Превърти отворените раздели надясно"
          onClick={() => scrollRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition hover:bg-zinc-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}

      {closableCount >= 2 && (
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            aria-label="Опции за разделите"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-[#F37321] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Действия с разделите"
              className="absolute end-0 top-full z-40 mt-1.5 w-60 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-xl dark:border-[#273244] dark:bg-[#181E29]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeOtherWorkspaceTabs(activeWorkspaceTabId);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center rounded-lg px-3 py-2 text-start text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Затвори останалите раздели
              </button>
              {openCustomerCount > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeAllCustomerTabs();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center rounded-lg px-3 py-2 text-start text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Затвори всички клиентски раздели
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
