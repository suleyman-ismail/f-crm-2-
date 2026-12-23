import { useEffect, useRef } from 'react';
import { type ActiveTab, useCrmStore } from '@/store/useCrmStore';

export const ROOT_EXIT_WINDOW_MS = 2200;
const MAX_TAB_HISTORY = 20;

interface BackHistoryState {
  kcrmBackGuard?: 'root' | 'guard';
  seq?: number;
}

export interface UseAppBackNavigationOptions {
  enabled: boolean;
  excelImportOpen: boolean;
  closeExcelImport: () => void;
  whatsNewOpen: boolean;
  dismissWhatsNew: () => void;
}

function getCurrentRelativeUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function hasOtherOpenDialog(): boolean {
  if (document.querySelectorAll('[role="menu"]').length > 0) return true;
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]'));
  return dialogs.some((el) => el.getAttribute('aria-labelledby') !== 'customer-quick-modal-title');
}

/**
 * Mobile & PWA native-like Back navigation:
 * - Intercepts hardware/gesture/browser Back via a guarded history sentinel.
 * - Closes modals, drawers, and customer views layer by layer before switching tabs.
 * - Walks back through visited tabs until Ana Sayfa (dashboard).
 * - At root (Ana Sayfa), requires a second Back press within 2.2s ("Çıkmak için tekrar geri basın")
 *   so accidental back swipes never kick the user out of the app.
 */
export function useAppBackNavigation(options: UseAppBackNavigationOptions): void {
  const activeTab = useCrmStore((s) => s.activeTab);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const tabHistoryRef = useRef<ActiveTab[]>([]);
  const prevTabRef = useRef<ActiveTab>(activeTab);
  const isPoppingTabRef = useRef(false);
  const lastRootBackAtRef = useRef(0);
  const isAllowingExitRef = useRef(false);
  const seqRef = useRef(0);

  // Track user-initiated tab switches for back-stack traversal
  useEffect(() => {
    if (!options.enabled) {
      tabHistoryRef.current = [];
      prevTabRef.current = activeTab;
      isPoppingTabRef.current = false;
      lastRootBackAtRef.current = 0;
      return;
    }

    if (isPoppingTabRef.current) {
      isPoppingTabRef.current = false;
      prevTabRef.current = activeTab;
      return;
    }

    const prev = prevTabRef.current;
    if (prev !== activeTab) {
      const stack = tabHistoryRef.current;
      if (stack[stack.length - 1] !== prev) {
        stack.push(prev);
        if (stack.length > MAX_TAB_HISTORY) {
          stack.shift();
        }
      }
      prevTabRef.current = activeTab;
      lastRootBackAtRef.current = 0;
    }
  }, [activeTab, options.enabled]);

  // Arm history sentinel and listen to popstate
  useEffect(() => {
    if (!options.enabled || typeof window === 'undefined' || !window.history) return;

    const currentUrl = getCurrentRelativeUrl();
    const existingState = (window.history.state ?? {}) as BackHistoryState & Record<string, unknown>;

    if (existingState.kcrmBackGuard !== 'guard') {
      try {
        window.history.replaceState(
          { ...existingState, kcrmBackGuard: 'root' },
          '',
          currentUrl,
        );
        window.history.pushState(
          { kcrmBackGuard: 'guard', seq: ++seqRef.current },
          '',
          currentUrl,
        );
      } catch {
        // Ignore history restrictions in sandboxed/opaque origins
      }
    }

    const rearmGuard = () => {
      try {
        window.history.pushState(
          { kcrmBackGuard: 'guard', seq: ++seqRef.current },
          '',
          getCurrentRelativeUrl(),
        );
      } catch {
        // Ignore
      }
    };

    let exitResetTimer: number | null = null;

    const onPopState = () => {
      if (isAllowingExitRef.current) return;

      const opts = optionsRef.current;
      const store = useCrmStore.getState();

      // 1. Top-level app modals & drawers
      if (opts.whatsNewOpen) {
        lastRootBackAtRef.current = 0;
        opts.dismissWhatsNew();
        rearmGuard();
        return;
      }

      if (opts.excelImportOpen) {
        lastRootBackAtRef.current = 0;
        opts.closeExcelImport();
        rearmGuard();
        return;
      }

      if (store.quickSearchOpen) {
        lastRootBackAtRef.current = 0;
        store.setQuickSearchOpen(false);
        rearmGuard();
        return;
      }

      if (store.notificationsDrawerOpen) {
        lastRootBackAtRef.current = 0;
        store.setNotificationsDrawerOpen(false);
        rearmGuard();
        return;
      }

      if (store.inboundInboxOpen) {
        lastRootBackAtRef.current = 0;
        store.setInboundInboxOpen(false);
        rearmGuard();
        return;
      }

      if (store.newCustomerModalOpen) {
        lastRootBackAtRef.current = 0;
        store.setNewCustomerModalOpen(false);
        rearmGuard();
        return;
      }

      if (store.generalChatOpen) {
        lastRootBackAtRef.current = 0;
        store.setGeneralChatOpen(false);
        rearmGuard();
        return;
      }

      if (store.chatDrawerOpen) {
        lastRootBackAtRef.current = 0;
        store.setChatDrawerOpen(false);
        rearmGuard();
        return;
      }

      // 2. Any nested local dialog (Edit Customer, File Preview, Tag Picker, iOS Install Guide, etc.)
      if (hasOtherOpenDialog()) {
        lastRootBackAtRef.current = 0;
        // Dispatch on document with bubbles:true so both document-level (CustomerTagPicker) and window-level listeners receive Escape
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        rearmGuard();
        return;
      }

      // 3. Customer preview balloon or full customer page -> return to underlying tab
      if (store.selectedCustomerId) {
        lastRootBackAtRef.current = 0;
        store.closeCustomer();
        rearmGuard();
        return;
      }

      // 4. Tab history stack -> walk back to previous tab, eventually Ana Sayfa
      const stack = tabHistoryRef.current;
      let nextTab: ActiveTab | undefined;
      while (stack.length > 0) {
        const candidate = stack.pop();
        if (candidate && candidate !== store.activeTab) {
          nextTab = candidate;
          break;
        }
      }

      if (nextTab || store.activeTab !== 'dashboard') {
        lastRootBackAtRef.current = 0;
        isPoppingTabRef.current = true;
        store.setActiveTab(nextTab ?? 'dashboard');
        rearmGuard();
        return;
      }

      // 5. At root (Ana Sayfa, nothing open) -> double-back to exit
      const now = Date.now();
      if (lastRootBackAtRef.current > 0 && now - lastRootBackAtRef.current <= ROOT_EXIT_WINDOW_MS) {
        lastRootBackAtRef.current = 0;
        isAllowingExitRef.current = true;
        window.history.back();
        exitResetTimer = window.setTimeout(() => {
          isAllowingExitRef.current = false;
        }, 300);
        return;
      }

      lastRootBackAtRef.current = now;
      rearmGuard();
      store.pushToast('info', 'Натиснете „Назад“ още веднъж за изход', {
        durationMs: ROOT_EXIT_WINDOW_MS,
      });
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (exitResetTimer !== null) {
        window.clearTimeout(exitResetTimer);
      }
    };
  }, [options.enabled]);
}
