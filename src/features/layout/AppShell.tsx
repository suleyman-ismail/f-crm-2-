import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  BookOpenText,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  CloudOff,
  CloudUpload,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { DesktopSidebar } from '@/components/ui/DesktopSidebar/DesktopSidebar';
import { TeamPhonePromptBanner } from '@/components/ui/TeamPhonePromptBanner/TeamPhonePromptBanner';
import { WorkspaceTabBar } from '@/components/ui/WorkspaceTabBar/WorkspaceTabBar';
import { GENERAL_CHAT_ID } from '@/domain/constants';
import { canWrite, getUnreadCustomerChatCount } from '@/domain/permissions';
import { useMobileKeyboardOpen } from '@/hooks/useMobileKeyboardOpen';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useCrmStore, type ActiveTab } from '@/store/useCrmStore';

interface AppShellProps {
  children: ReactNode;
}

const MOBILE_NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Табло', icon: LayoutDashboard },
  { id: 'customers', label: 'Клиенти', icon: Users },
  { id: 'calendar', label: 'Календар', icon: CalendarDays },
];

export function AppShell({ children }: AppShellProps) {
  const activeTab = useCrmStore((s) => s.activeTab);
  const selectedCustomerId = useCrmStore((s) => s.selectedCustomerId);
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

  const writable = canWrite(user);
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const unreadGeneralChat = getUnreadCustomerChatCount(customerMessages, GENERAL_CHAT_ID, user?.id);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const keyboardOpen = useMobileKeyboardOpen();
  const isMoreTabActive =
    activeTab === 'journal' || activeTab === 'tasks' || activeTab === 'settings';

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [moreMenuOpen]);

  useEffect(() => {
    setMoreMenuOpen(false);
  }, [activeTab, selectedCustomerId]);
  const pullRefresh = usePullToRefresh({
    enabled: Boolean(user),
    isRefreshing: syncing,
    onRefresh: () => hydrate(true, true),
  });

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#F4F5F7] text-zinc-900 dark:bg-[#111827] dark:text-zinc-100 lg:flex">
      <DesktopSidebar />

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
      {/* Compact Top App Header (Mobile & Tablet only; Desktop uses DesktopSidebar + WorkspaceTabBar) */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#111827] text-white pt-safe lg:hidden">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            aria-label="F CRM Начало"
            className="flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-[#F37321] sm:gap-2.5"
          >
            <img
              src="./icon-192.png"
              alt="F CRM"
              className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-[#F37321]/60 sm:h-9 sm:w-9"
            />
            <div className="text-start leading-tight">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-sm font-extrabold tracking-tight text-white whitespace-nowrap">
                  F CRM
                </span>
                <span className="rounded bg-[#F37321] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                  FH
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 whitespace-nowrap">Flexi Home</p>
            </div>
          </button>

          {/* Right Action Controls */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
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
                    ? 'Когато има интернет, промените ще се изпратят автоматично'
                    : 'Промените се запазват във фонов режим в Google Drive'
                }
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition ${
                  !isOnline
                    ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                    : 'bg-[#F37321]/20 text-[#F37321] hover:bg-[#F37321]/30'
                }`}
              >
                {!isOnline ? (
                  <CloudOff className="h-3.5 w-3.5" />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5 animate-pulse" />
                )}
                <span className="hidden sm:inline">
                  {!isOnline ? 'Офлайн' : 'Запазване'}
                </span>
                {pendingSyncCount > 0 && <span>({pendingSyncCount})</span>}
              </button>
            )}

            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              aria-label="Отвори бързо търсене (Ctrl+K)"
              title="Бързо търсене (Ctrl+K / ⌘K)"
              className="flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-white sm:h-9 sm:w-auto sm:px-2.5"
            >
              <Search className="h-4 w-4" />
              <span className="hidden xl:inline text-xs font-medium text-zinc-400">Търси</span>
              <kbd className="hidden xl:inline rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] font-semibold text-zinc-400">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setGeneralChatOpen(true)}
              aria-label={`Общ чат на екипа (${unreadGeneralChat} непрочетени)`}
              title="Общ чат на екипа"
              className={`relative hidden h-8 w-8 items-center justify-center rounded-lg transition sm:flex sm:h-9 sm:w-9 ${
                generalChatOpen
                  ? 'bg-slate-800 text-white ring-1 ring-[#F37321]/80'
                  : 'text-zinc-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              {unreadGeneralChat > 0 && (
                <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F37321] px-1 text-[10px] font-extrabold text-white sm:end-1 sm:top-1">
                  {unreadGeneralChat > 9 ? '9+' : unreadGeneralChat}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setNotificationsDrawerOpen(true)}
              aria-label={`Известия (${unreadNotifs} непрочетени)`}
              className="relative flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-slate-800 hover:text-white sm:h-9 sm:w-9"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifs > 0 && (
                <span className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F37321] px-1 text-[10px] font-extrabold text-white sm:end-1 sm:top-1">
                  {unreadNotifs > 9 ? '9+' : unreadNotifs}
                </span>
              )}
            </button>

            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="Меню за профил и настройки"
                title={user ? `${user.fullName} · Профил и настройки` : 'Профил и настройки'}
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className={`flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition sm:h-9 sm:px-2.5 ${
                  profileMenuOpen || activeTab === 'settings'
                    ? 'bg-slate-800 text-white ring-1 ring-[#F37321]/80'
                    : 'text-zinc-200 hover:bg-slate-800'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                    profileMenuOpen || activeTab === 'settings'
                      ? 'bg-[#F37321] text-white'
                      : 'bg-slate-700 text-white'
                  }`}
                >
                  {(user?.fullName?.trim()?.[0] ?? 'A').toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-24 truncate">
                  {user?.fullName?.split(' ')[0] ?? 'Профил'}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    profileMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Меню на профила"
                  className="absolute end-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-1.5 text-zinc-800 shadow-xl dark:border-zinc-700 dark:bg-[#181E29] dark:text-zinc-100"
                >
                  {user && (
                    <div className="mb-1 border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
                      <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                        {user.fullName}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {user.email}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Обнови данните"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      void hydrate(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-semibold transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <RefreshCw
                      className={`h-4 w-4 text-[#F37321] ${syncing ? 'animate-spin' : ''}`}
                    />
                    <span>{syncing ? 'Обновяване...' : 'Обнови данните'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    aria-label={darkMode ? 'Премини към светла тема' : 'Премини към тъмна тема'}
                    onClick={() => {
                      toggleDarkMode();
                      setProfileMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-semibold transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {darkMode ? (
                      <Sun className="h-4 w-4 text-[#F37321]" />
                    ) : (
                      <Moon className="h-4 w-4 text-zinc-500 dark:text-zinc-300" />
                    )}
                    <span>{darkMode ? 'Светла тема' : 'Тъмна тема'}</span>
                  </button>

                  <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Настройки и управление на екипа"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setActiveTab('settings');
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-xs font-semibold transition ${
                      activeTab === 'settings'
                        ? 'bg-[#F37321]/15 text-[#D97706] dark:text-[#F37321]'
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                    <span>Настройки и екип</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <WorkspaceTabBar />

      {/* Pull-to-Refresh Indicator (Mobile) */}
      {(pullRefresh.isPulling || (syncing && pullRefresh.pullDistance > 0)) && (
        <div
          aria-live="polite"
          style={{ height: `${Math.max(36, pullRefresh.pullDistance)}px` }}
          className="flex items-center justify-center overflow-hidden transition-[height] duration-150 lg:hidden"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 shadow-sm dark:border-zinc-700 dark:bg-[#181E29] dark:text-zinc-200">
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#F37321] ${
                syncing ? 'animate-spin' : pullRefresh.isArmed ? 'rotate-180 transition-transform' : 'transition-transform'
              }`}
            />
            <span>
              {syncing
                ? 'Обновяване...'
                : pullRefresh.isArmed
                  ? 'Отпуснете за обновяване'
                  : 'Издърпайте надолу за обновяване'}
            </span>
          </span>
        </div>
      )}

      {/* Main Content Area (generous bottom clearance for mobile bottom bar + centered FAB) */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 pt-4 pb-32 sm:px-6 lg:max-w-[1440px] lg:pb-10">
        <TeamPhonePromptBanner />
        {children}
      </main>
      </div>

      {/* Fixed Bottom Quick-Access Bar (Mobile & Tablet, centered + FAB; auto-hides when keyboard opens) */}
      <nav
        aria-label="Мобилно долно меню за бърз достъп"
        aria-hidden={keyboardOpen || undefined}
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur pb-safe transition-transform duration-150 dark:border-zinc-800 dark:bg-[#181E29]/95 lg:hidden ${
          keyboardOpen ? 'pointer-events-none translate-y-full' : 'translate-y-0'
        }`}
      >
        <div
          className={`mx-auto grid max-w-lg items-center px-2 pt-1.5 pb-1 ${
            writable ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {MOBILE_NAV_ITEMS.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-label={`Долно меню: ${item.label}`}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'kcrm-orange-text'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {/* Centered Prominent + Add New Customer Button */}
          {writable && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setNewCustomerModalOpen(true)}
                aria-label="Бързо добавяне на клиент"
                className="kcrm-orange-btn -mt-6 flex h-14 w-14 items-center justify-center rounded-2xl shadow-lg ring-4 ring-white transition active:scale-95 dark:ring-[#181E29]"
              >
                <Plus className="h-7 w-7 stroke-[2.75]" />
              </button>
            </div>
          )}

          {MOBILE_NAV_ITEMS.slice(2, 3).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab(item.id);
                }}
                aria-label={`Долно меню: ${item.label}`}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'kcrm-orange-text'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreMenuOpen((prev) => !prev)}
            aria-expanded={moreMenuOpen}
            aria-label="Долно меню: Още"
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              moreMenuOpen || isMoreTabActive
                ? 'kcrm-orange-text'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <span className="relative inline-flex">
              <Menu className="h-5 w-5" />
              {unreadGeneralChat > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -end-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-[#F37321] ring-2 ring-white dark:ring-[#181E29]"
                />
              )}
            </span>
            <span>Още</span>
          </button>
        </div>
      </nav>

      {/* Mobile "Още" Quick Drawer */}
      {moreMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMoreMenuOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Други страници и инструменти"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl border-t border-zinc-200 bg-white px-4 pt-3 pb-6 shadow-2xl pb-safe dark:border-zinc-800 dark:bg-[#181E29]"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Още
              </span>
              <button
                type="button"
                aria-label="Затвори менюто"
                onClick={() => setMoreMenuOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('journal');
                }}
                className={`flex items-center gap-2.5 rounded-2xl border px-3 py-3 text-start text-xs font-bold transition ${
                  activeTab === 'journal'
                    ? 'border-[#F37321] bg-orange-50 text-[#C2551E] dark:bg-orange-950/40 dark:text-[#FF8E42]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-slate-900 dark:text-zinc-100'
                }`}
              >
                <BookOpenText className="h-4 w-4 shrink-0 text-[#F37321]" />
                <span>Дневник</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('tasks');
                }}
                className={`flex items-center gap-2.5 rounded-2xl border px-3 py-3 text-start text-xs font-bold transition ${
                  activeTab === 'tasks'
                    ? 'border-[#F37321] bg-orange-50 text-[#C2551E] dark:bg-orange-950/40 dark:text-[#FF8E42]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-slate-900 dark:text-zinc-100'
                }`}
              >
                <CheckSquare className="h-4 w-4 shrink-0 text-[#F37321]" />
                <span>Задачи</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setGeneralChatOpen(true);
                }}
                className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 px-3 py-3 text-start text-xs font-bold text-zinc-800 dark:border-zinc-800 dark:bg-slate-900 dark:text-zinc-100"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageSquare className="h-4 w-4 shrink-0 text-[#F37321]" />
                  <span>Екипен чат</span>
                </span>
                {unreadGeneralChat > 0 && (
                  <span className="rounded-full bg-[#F37321] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    {unreadGeneralChat > 9 ? '9+' : unreadGeneralChat}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  void hydrate(true);
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-zinc-200 bg-zinc-50 px-3 py-3 text-start text-xs font-bold text-zinc-800 dark:border-zinc-800 dark:bg-slate-900 dark:text-zinc-100"
              >
                <RefreshCw className={`h-4 w-4 shrink-0 text-[#F37321] ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Обновяване...' : 'Обнови'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleDarkMode();
                  setMoreMenuOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-zinc-200 bg-zinc-50 px-3 py-3 text-start text-xs font-bold text-zinc-800 dark:border-zinc-800 dark:bg-slate-900 dark:text-zinc-100"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4 shrink-0 text-[#F37321]" />
                ) : (
                  <Moon className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-300" />
                )}
                <span>{darkMode ? 'Светла тема' : 'Тъмна тема'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setActiveTab('settings');
                }}
                className={`flex items-center gap-2.5 rounded-2xl border px-3 py-3 text-start text-xs font-bold transition ${
                  activeTab === 'settings'
                    ? 'border-[#F37321] bg-orange-50 text-[#C2551E] dark:bg-orange-950/40 dark:text-[#FF8E42]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-slate-900 dark:text-zinc-100'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0 text-[#F37321]" />
                <span>Настройки</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
