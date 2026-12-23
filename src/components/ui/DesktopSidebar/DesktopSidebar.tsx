import {
  Bell,
  BookOpenText,
  CalendarDays,
  CloudOff,
  CloudUpload,
  LayoutDashboard,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { GENERAL_CHAT_ID } from '@/domain/constants';
import { canWrite, getUnreadCustomerChatCount } from '@/domain/permissions';
import type { WorkspaceSectionId } from '@/domain/workspaceTabs';
import { useCrmStore } from '@/store/useCrmStore';

const PRIMARY_NAV_ITEMS: Array<{
  id: Exclude<WorkspaceSectionId, 'settings'>;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Табло', icon: LayoutDashboard },
  { id: 'customers', label: 'Клиенти', icon: Users },
  { id: 'calendar', label: 'Календар и задачи', icon: CalendarDays },
  { id: 'journal', label: 'Дневник', icon: BookOpenText },
];

export function DesktopSidebar() {
  const sidebarCollapsed = useCrmStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useCrmStore((s) => s.toggleSidebarCollapsed);
  const activeWorkspaceTabId = useCrmStore((s) => s.activeWorkspaceTabId);
  const setActiveTab = useCrmStore((s) => s.setActiveTab);
  const setNewCustomerModalOpen = useCrmStore((s) => s.setNewCustomerModalOpen);
  const setGeneralChatOpen = useCrmStore((s) => s.setGeneralChatOpen);
  const generalChatOpen = useCrmStore((s) => s.generalChatOpen);
  const setNotificationsDrawerOpen = useCrmStore((s) => s.setNotificationsDrawerOpen);
  const setQuickSearchOpen = useCrmStore((s) => s.setQuickSearchOpen);
  const darkMode = useCrmStore((s) => s.darkMode);
  const toggleDarkMode = useCrmStore((s) => s.toggleDarkMode);
  const syncing = useCrmStore((s) => s.syncing);
  const isOnline = useCrmStore((s) => s.isOnline);
  const pendingSyncCount = useCrmStore((s) => s.pendingSyncCount);
  const hydrate = useCrmStore((s) => s.hydrate);
  const flushPendingQueue = useCrmStore((s) => s.flushPendingQueue);
  const user = useCrmStore((s) => s.user);
  const customerMessages = useCrmStore((s) => s.customerMessages);
  const notifications = useCrmStore((s) => s.notifications);
  const tasks = useCrmStore((s) => s.tasks);

  const writable = canWrite(user);
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const unreadGeneralChat = getUnreadCustomerChatCount(customerMessages, GENERAL_CHAT_ID, user?.id);
  const myOpenTasks = tasks.filter((t) => !t.completed && t.assignedTo === user?.id).length;
  const settingsActive = activeWorkspaceTabId === 'section:settings';

  return (
    <aside
      aria-label="Лява странична лента"
      className={`sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-e border-slate-800 bg-[#111827] text-white transition-[width] duration-150 lg:flex ${
        sidebarCollapsed ? 'w-16' : 'w-56'
      }`}
    >
      {/* Brand + Collapse Toggle */}
      <div
        className={`flex shrink-0 border-b border-slate-800 ${
          sidebarCollapsed
            ? 'flex-col items-center gap-2 py-2.5'
            : 'h-14 items-center justify-between gap-2 px-3'
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          aria-label="F CRM Начало"
          title="F CRM"
          className="flex min-w-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#F37321]"
        >
          <img
            src="./icon-192.png"
            alt="F CRM"
            className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-[#F37321]/60"
          />
          {!sidebarCollapsed && (
            <div className="min-w-0 text-start leading-tight">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-sm font-extrabold tracking-tight text-white">F CRM</span>
                <span className="rounded bg-[#F37321] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                  FH
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">Flexi Home</p>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          aria-expanded={!sidebarCollapsed}
          aria-label={sidebarCollapsed ? 'Разшири лявото меню' : 'Свий лявото меню'}
          title={sidebarCollapsed ? 'Разшири лявото меню' : 'Свий лявото меню'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#F37321]"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Primary CTA */}
      {writable && (
        <div className={`shrink-0 p-2.5 ${sidebarCollapsed ? 'flex justify-center' : ''}`}>
          <button
            type="button"
            onClick={() => setNewCustomerModalOpen(true)}
            aria-label="Добави нов клиент"
            title="Нов клиент"
            className={`kcrm-orange-btn inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm shadow-xs transition active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F37321] ${
              sidebarCollapsed ? 'w-10 px-0' : 'w-full px-3'
            }`}
          >
            <Plus className="h-4 w-4 shrink-0 stroke-[2.6]" aria-hidden="true" />
            {!sidebarCollapsed && <span className="truncate">Нов клиент</span>}
          </button>
        </div>
      )}

      {/* Main Navigation */}
      <nav
        aria-label="Основно настолно меню"
        className={`kcrm-no-scrollbar flex-1 space-y-1 overflow-y-auto px-2 pb-2 ${
          writable ? '' : 'pt-2'
        }`}
      >
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeWorkspaceTabId === `section:${item.id}`;
          const badgeCount = item.id === 'calendar' ? myOpenTasks : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={`Меню: ${item.label}${badgeCount > 0 ? ` (${badgeCount})` : ''}`}
              title={item.label}
              className={`relative flex h-10 w-full items-center rounded-xl text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-[#F37321] ${
                sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
              } ${
                isActive
                  ? 'bg-slate-800/95 text-white before:absolute before:inset-y-1.5 before:start-0 before:w-1 before:rounded-e-full before:bg-[#F37321]'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#F37321]' : ''}`}
                aria-hidden="true"
              />
              {!sidebarCollapsed && (
                <span className="min-w-0 flex-1 truncate text-start">{item.label}</span>
              )}
              {badgeCount > 0 && !sidebarCollapsed && (
                <span className="rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-slate-100">
                  {badgeCount > 99 ? '99+' : badgeCount}
                </span>
              )}
              {badgeCount > 0 && sidebarCollapsed && (
                <span
                  aria-hidden="true"
                  className="absolute end-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-slate-700 px-1 text-[9px] font-extrabold leading-none text-slate-100"
                >
                  {badgeCount > 9 ? '9+' : badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Utilities */}
      <div className="mt-auto shrink-0 space-y-1 border-t border-slate-800 p-2">
        {(!isOnline || pendingSyncCount > 0) && (
          <button
            type="button"
            onClick={() => void flushPendingQueue()}
            aria-label={
              !isOnline
                ? `Офлайн (${pendingSyncCount} чакащи записа)`
                : `${pendingSyncCount} промени се запазват в Drive`
            }
            title={
              !isOnline
                ? 'При връзка с интернет промените ще бъдат изпратени автоматично'
                : 'Промените се запазват в Google Drive'
            }
            className={`flex h-9 w-full items-center rounded-xl text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-[#F37321] ${
              sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
            } ${
              !isOnline
                ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                : 'bg-[#F37321]/20 text-[#FF8E42] hover:bg-[#F37321]/30'
            }`}
          >
            {!isOnline ? (
              <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CloudUpload className="h-4 w-4 shrink-0 animate-pulse" aria-hidden="true" />
            )}
            {!sidebarCollapsed && (
              <span className="truncate">
                {!isOnline ? 'Офлайн' : 'Запазване'}
                {pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setQuickSearchOpen(true)}
          aria-label="Отвори бързо търсене (Ctrl+K)"
          title="Бързо търсене (Ctrl+K / ⌘K)"
          className={`flex h-9 w-full items-center rounded-xl text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#F37321] ${
            sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
          }`}
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!sidebarCollapsed && (
            <>
              <span className="flex-1 truncate text-start">Бързо търсене</span>
              <kbd className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[10px] font-semibold text-slate-400">
                ⌘K
              </kbd>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => setGeneralChatOpen(true)}
          aria-label={`Общ чат на екипа (${unreadGeneralChat} непрочетени)`}
          title="Екипен чат"
          className={`relative flex h-9 w-full items-center rounded-xl text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-[#F37321] ${
            sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
          } ${
            generalChatOpen
              ? 'bg-slate-800 text-white ring-1 ring-[#F37321]/70'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!sidebarCollapsed && <span className="flex-1 truncate text-start">Екипен чат</span>}
          {unreadGeneralChat > 0 && !sidebarCollapsed && (
            <span className="rounded-full bg-[#F37321] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
              {unreadGeneralChat > 9 ? '9+' : unreadGeneralChat}
            </span>
          )}
          {unreadGeneralChat > 0 && sidebarCollapsed && (
            <span
              aria-hidden="true"
              className="absolute end-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#F37321] px-1 text-[9px] font-extrabold leading-none text-white"
            >
              {unreadGeneralChat > 9 ? '9+' : unreadGeneralChat}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setNotificationsDrawerOpen(true)}
          aria-label={`Известия (${unreadNotifs} непрочетени)`}
          title="Известия"
          className={`relative flex h-9 w-full items-center rounded-xl text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#F37321] ${
            sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
          }`}
        >
          <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!sidebarCollapsed && <span className="flex-1 truncate text-start">Известия</span>}
          {unreadNotifs > 0 && !sidebarCollapsed && (
            <span className="rounded-full bg-[#F37321] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
              {unreadNotifs > 9 ? '9+' : unreadNotifs}
            </span>
          )}
          {unreadNotifs > 0 && sidebarCollapsed && (
            <span
              aria-hidden="true"
              className="absolute end-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#F37321] px-1 text-[9px] font-extrabold leading-none text-white"
            >
              {unreadNotifs > 9 ? '9+' : unreadNotifs}
            </span>
          )}
        </button>

        <div
          className={
            sidebarCollapsed
              ? 'flex flex-col items-center gap-1.5 pt-1'
              : 'flex flex-row gap-1.5 pt-0.5'
          }
        >
          <button
            type="button"
            onClick={() => void hydrate(true)}
            aria-label="Обнови данните"
            title="Обнови данните"
            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl bg-slate-800/60 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#F37321] ${
              sidebarCollapsed ? 'w-9' : 'flex-1'
            }`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 text-[#F37321] ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {!sidebarCollapsed && (
              <span className="truncate">{syncing ? 'Обновяване' : 'Обнови'}</span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? 'Светла тема' : 'Тъмна тема'}
            title={darkMode ? 'Светла тема' : 'Тъмна тема'}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl bg-slate-800/60 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-[#F37321] ${
              sidebarCollapsed ? 'w-9' : 'flex-1'
            }`}
          >
            {darkMode ? (
              <Sun className="h-3.5 w-3.5 shrink-0 text-[#F37321]" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
            )}
            {!sidebarCollapsed && <span className="truncate">{darkMode ? 'Светла' : 'Тъмна'}</span>}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          aria-current={settingsActive ? 'page' : undefined}
          aria-label="Настройки и екип"
          title={user ? `${user.fullName} · Настройки и екип` : 'Настройки и екип'}
          className={`relative mt-1 flex w-full items-center rounded-xl py-2 text-start transition focus-visible:outline-2 focus-visible:outline-[#F37321] ${
            sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
          } ${
            settingsActive
              ? 'bg-slate-800/95 text-white before:absolute before:inset-y-1.5 before:start-0 before:w-1 before:rounded-e-full before:bg-[#F37321]'
              : 'text-slate-200 hover:bg-slate-800/70'
          }`}
        >
          <span
            aria-hidden="true"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
              settingsActive ? 'bg-[#F37321] text-white' : 'bg-slate-700 text-white'
            }`}
          >
            {(user?.fullName?.trim()?.[0] ?? 'A').toUpperCase()}
          </span>
          {!sidebarCollapsed && (
            <>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-xs font-bold text-white">
                  {user?.fullName?.split(' ')[0] ?? 'Профил'}
                </p>
                <p className="truncate text-[10px] text-slate-400">Настройки и екип</p>
              </div>
              <Settings className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
