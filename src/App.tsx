import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { CustomerQuickModal } from '@/components/ui/CustomerQuickModal/CustomerQuickModal';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary/ErrorBoundary';
import { FeatureTour } from '@/components/ui/FeatureTour/FeatureTour';
import {
  FEATURE_TOUR_STEPS,
  hasSeenFeatureTour,
  markFeatureTourSeen,
} from '@/domain/featureTour';
import { InstallAppBanner } from '@/components/ui/InstallAppBanner/InstallAppBanner';
import { NotificationsDrawer } from '@/components/ui/NotificationsDrawer/NotificationsDrawer';
import { QuickSearchModal } from '@/components/ui/QuickSearchModal/QuickSearchModal';
import { TeamChatDrawer } from '@/components/ui/TeamChatDrawer/TeamChatDrawer';
import { ToastStack } from '@/components/ui/ToastStack/ToastStack';
import { WhatsNewModal } from '@/components/ui/WhatsNewModal/WhatsNewModal';
import { getConfiguredApiUrl } from '@/data/apiClient';
import { triggerHaptic } from '@/domain/haptics';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { CalendarView } from '@/features/calendar/CalendarView';
import { CustomerDetailView } from '@/features/customers/CustomerDetailView';
import { CustomersListView } from '@/features/customers/CustomersListView';
import { ExcelImportModal } from '@/features/customers/ExcelImportModal';
import { NewCustomerModal } from '@/features/customers/NewCustomerModal';
import { DashboardView } from '@/features/dashboard/DashboardView';
import { JournalView } from '@/features/journal/JournalView';
import { AppShell } from '@/features/layout/AppShell';
import { AdminSettingsView } from '@/features/settings/AdminSettingsView';
import { PushControlsContext } from '@/hooks/PushControlsContext';
import { useAppBackNavigation } from '@/hooks/useAppBackNavigation';
import { usePwaUpdates } from '@/hooks/usePwaUpdates';
import { useCrmStore } from '@/store/useCrmStore';

export function App() {
  const initialized = useCrmStore((s) => s.initialized);
  const loading = useCrmStore((s) => s.loading);
  const darkMode = useCrmStore((s) => s.darkMode);
  const user = useCrmStore((s) => s.user);
  const activeTab = useCrmStore((s) => s.activeTab);
  const selectedCustomerId = useCrmStore((s) => s.selectedCustomerId);
  const customerViewMode = useCrmStore((s) => s.customerViewMode);
  const customers = useCrmStore((s) => s.customers);
  const notifications = useCrmStore((s) => s.notifications);
  const newCustomerModalOpen = useCrmStore((s) => s.newCustomerModalOpen);
  const setNewCustomerModalOpen = useCrmStore((s) => s.setNewCustomerModalOpen);
  const openCustomer = useCrmStore((s) => s.openCustomer);
  const expandCustomerToPage = useCrmStore((s) => s.expandCustomerToPage);
  const closeCustomer = useCrmStore((s) => s.closeCustomer);
  const setActiveTab = useCrmStore((s) => s.setActiveTab);
  const setGeneralChatOpen = useCrmStore((s) => s.setGeneralChatOpen);
  const setQuickSearchOpen = useCrmStore((s) => s.setQuickSearchOpen);
  const setOnlineStatus = useCrmStore((s) => s.setOnlineStatus);
  const flushPendingQueue = useCrmStore((s) => s.flushPendingQueue);
  const pushToast = useCrmStore((s) => s.pushToast);
  const vapidPublicKey = useCrmStore((s) => s.vapidPublicKey);
  const hydrate = useCrmStore((s) => s.hydrate);

  const [excelImportOpen, setExcelImportOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const pwa = usePwaUpdates(vapidPublicKey, user?.id);

  useEffect(() => {
    const handleStartTour = () => setTourOpen(true);
    window.addEventListener('fcrm:start-tour', handleStartTour);
    return () => window.removeEventListener('fcrm:start-tour', handleStartTour);
  }, []);

  useEffect(() => {
    if (!user || pwa.whatsNewRelease || hasSeenFeatureTour()) return;
    const timer = window.setTimeout(() => setTourOpen(true), 600);
    return () => window.clearTimeout(timer);
  }, [user, pwa.whatsNewRelease]);
  const swDeliveredNotifIdsRef = useRef<Set<string>>(new Set());
  const seenNotifIdsRef = useRef<Set<string> | null>(null);
  const seenNotifUserRef = useRef<string | null>(null);

  const navigateFromDeepLink = useCallback(
    (rawRoute: string) => {
      const route = rawRoute.replace(/^#/, '').trim();
      if (!route || route === '/') return;
      if (route === '/general-chat') {
        setGeneralChatOpen(true);
      } else if (route.startsWith('/customer/')) {
        const [p, q] = route.split('?');
        openCustomer(
          p.replace('/customer/', ''),
          q?.includes('chat=1'),
          q?.includes('tab=tasks')
            ? 'tasks'
            : q?.includes('tab=emails')
              ? 'timeline'
              : q?.includes('tab=client_files')
                ? 'client_files'
                : q?.includes('tab=our_docs')
                  ? 'our_docs'
                  : 'notes',
        );
      } else if (route === '/inbound-inbox') {
        useCrmStore.getState().setInboundInboxOpen(true);
      } else if (route === '/tasks') {
        setActiveTab('tasks');
      } else if (route === '/calendar') {
        setActiveTab('calendar');
      }
    },
    [openCustomer, setActiveTab, setGeneralChatOpen],
  );

  const pushControls = useMemo(
    () => ({
      pushState: pwa.pushState,
      isIos: pwa.isIos,
      onEnablePush: pwa.enablePushNotifications,
      onSendTestPush: pwa.sendTestPushNotification,
    }),
    [pwa.pushState, pwa.isIos, pwa.enablePushNotifications, pwa.sendTestPushNotification],
  );

  useAppBackNavigation({
    enabled: Boolean(user),
    excelImportOpen,
    closeExcelImport: () => setExcelImportOpen(false),
    whatsNewOpen: Boolean(pwa.whatsNewRelease),
    dismissWhatsNew: pwa.dismissWhatsNew,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Global Cmd/Ctrl + K Quick Search shortcut
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen(!useCrmStore.getState().quickSearchOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, setQuickSearchOpen]);

  // Online / Offline listeners for automatic background queue flushing
  useEffect(() => {
    const handleOnline = () => setOnlineStatus(true);
    const handleOffline = () => setOnlineStatus(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnlineStatus]);

  // Visibility-aware smart delta polling: pauses completely when tab is hidden, syncs instantly on return
  useEffect(() => {
    if (!user || !getConfiguredApiUrl()) return;
    let timer: number | null = null;

    const startPolling = () => {
      if (timer !== null) return;
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void hydrate(true);
        }
      }, 20000);
    };

    const stopPolling = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void flushPendingQueue().then(() => hydrate(true));
        startPolling();
      } else {
        stopPolling();
      }
    };

    if (document.visibilityState === 'visible') {
      startPolling();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, hydrate, flushPendingQueue]);

  // Handle Service Worker deep-link navigation & real-time push sync signals
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMsg = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED') {
        const ids = Array.isArray(event.data?.ids) ? (event.data.ids as string[]) : [];
        for (const id of ids) {
          swDeliveredNotifIdsRef.current.add(id);
        }
        if (useCrmStore.getState().user) {
          void hydrate(true);
        }
        return;
      }
      const route = event.data?.route as string | undefined;
      if (event.data?.type !== 'NAVIGATE' || !route) return;
      navigateFromDeepLink(route);
    };
    navigator.serviceWorker.addEventListener('message', onSwMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMsg);
  }, [navigateFromDeepLink, hydrate]);

  // Handle cold-start hash deep links when user taps a locked-screen Push notification
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const rawHash = window.location.hash;
    if (!rawHash || !rawHash.startsWith('#/')) return;
    const targetRoute = rawHash.slice(1);
    navigateFromDeepLink(targetRoute);
    try {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    } catch {
      // Ignore history restrictions
    }
  }, [user, navigateFromDeepLink]);

  // Live foreground & background-tab alert bridge for newly arrived team chat & comment notifications
  useEffect(() => {
    if (!user) {
      seenNotifIdsRef.current = null;
      seenNotifUserRef.current = null;
      return;
    }
    if (seenNotifUserRef.current !== user.id || seenNotifIdsRef.current === null) {
      seenNotifUserRef.current = user.id;
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }

    const seen = seenNotifIdsRef.current;
    const incoming = notifications.filter(
      (n) =>
        !n.read &&
        !seen.has(n.id) &&
        (n.type === 'chat_message' || n.type === 'item_comment'),
    );
    for (const n of notifications) {
      seen.add(n.id);
    }
    if (incoming.length === 0) return;

    const latest = incoming.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const storeNow = useCrmStore.getState();
    const isViewingSameChat =
      (latest.linkPath === '/general-chat' && storeNow.generalChatOpen) ||
      (latest.linkPath.startsWith('/customer/') &&
        latest.linkPath.includes('chat=1') &&
        storeNow.chatDrawerOpen &&
        storeNow.selectedCustomerId ===
          latest.linkPath.split('?')[0].replace('/customer/', ''));

    if (isViewingSameChat) return;

    triggerHaptic('medium');
    pushToast('info', `${latest.title}: ${latest.body}`, {
      actionLabel: latest.type === 'chat_message' ? 'Отвори чата' : 'Отвори',
      onAction: () => navigateFromDeepLink(latest.linkPath),
      durationMs: 6500,
    });

    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      !swDeliveredNotifIdsRef.current.has(latest.id) &&
      'serviceWorker' in navigator
    ) {
      void navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(latest.title, {
            body: latest.body,
            icon: 'icon-192.png',
            badge: 'icon-192.png',
            tag: latest.id,
            data: { route: latest.linkPath },
          }),
        )
        .catch(() => undefined);
    }
  }, [user, notifications, pushToast, navigateFromDeepLink]);

  if (!initialized || (loading && !user)) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#111827] text-white">
        <img src="./icon-192.png" alt="F CRM" className="h-16 w-16 rounded-2xl animate-pulse" />
        <p className="mt-3 text-xs font-semibold tracking-wider text-[#F37321]">
          F CRM се зарежда...
        </p>
      </div>
    );
  }

  const installBanner = (
    <InstallAppBanner
      visible={pwa.canShowInstallBanner}
      canNativeInstall={Boolean(pwa.installPrompt)}
      isIos={pwa.isIos}
      onInstall={pwa.triggerInstallPrompt}
      onDismiss={pwa.dismissInstallBanner}
    />
  );

  if (!user) {
    return (
      <ErrorBoundary>
        {installBanner}
        <LoginScreen />
        <ToastStack />
      </ErrorBoundary>
    );
  }

  const activeCustomer = selectedCustomerId
    ? customers.find((c) => c.id === selectedCustomerId) ?? null
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <PushControlsContext.Provider value={pushControls}>
          {installBanner}
          <WhatsNewModal
            release={pwa.whatsNewRelease}
            updateReady={pwa.updateReady}
            onDismiss={pwa.dismissWhatsNew}
            onDismissBanner={pwa.dismissUpdateBanner}
            onApplyUpdate={() => void pwa.applyUpdateNow()}
            onStartTour={() => setTourOpen(true)}
          />

        <AppShell>
          <div
            key={activeCustomer && customerViewMode === 'page' ? `cust-${activeCustomer.id}` : activeTab}
            className="fcrm-view-enter"
          >
            {activeCustomer && customerViewMode === 'page' ? (
              <CustomerDetailView key={activeCustomer.id} customer={activeCustomer} mode="page" />
            ) : activeTab === 'dashboard' ? (
              <DashboardView />
            ) : activeTab === 'customers' ? (
              <CustomersListView />
            ) : activeTab === 'tasks' ? (
              <CalendarView initialSection="tasks" />
            ) : activeTab === 'calendar' ? (
              <CalendarView initialSection="calendar" />
            ) : activeTab === 'journal' ? (
              <JournalView />
            ) : (
              <AdminSettingsView
                pushState={pwa.pushState}
                canInstallPwa={Boolean(pwa.installPrompt)}
                onEnablePush={pwa.enablePushNotifications}
                onSendTestPush={pwa.sendTestPushNotification}
                onInstallPwa={pwa.triggerInstallPrompt}
                onOpenExcelImport={() => setExcelImportOpen(true)}
              />
            )}
          </div>
        </AppShell>

        <CustomerQuickModal
          customer={activeCustomer}
          open={Boolean(activeCustomer && customerViewMode === 'modal')}
          onClose={closeCustomer}
          onExpandToPage={expandCustomerToPage}
        />
        <NewCustomerModal
          open={newCustomerModalOpen}
          onClose={() => setNewCustomerModalOpen(false)}
        />
        <ExcelImportModal open={excelImportOpen} onClose={() => setExcelImportOpen(false)} />
        <QuickSearchModal />
        <TeamChatDrawer />
        <NotificationsDrawer />
        <FeatureTour
          open={tourOpen}
          steps={FEATURE_TOUR_STEPS}
          onClose={() => {
            markFeatureTourSeen();
            setTourOpen(false);
          }}
          onComplete={() => {
            markFeatureTourSeen();
            setTourOpen(false);
          }}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
        <ToastStack />
      </PushControlsContext.Provider>
    </ErrorBoundary>
    </MotionConfig>
  );
}
export default App;
