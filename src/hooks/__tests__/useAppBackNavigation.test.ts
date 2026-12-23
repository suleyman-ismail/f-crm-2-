import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT_EXIT_WINDOW_MS, useAppBackNavigation } from '@/hooks/useAppBackNavigation';
import { useCrmStore } from '@/store/useCrmStore';

describe('useAppBackNavigation', () => {
  const pushStateSpy = vi.spyOn(window.history, 'pushState');
  const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
  const backSpy = vi.spyOn(window.history, 'back');

  beforeEach(() => {
    pushStateSpy.mockClear();
    replaceStateSpy.mockClear();
    backSpy.mockClear();
    // Reset history state so each test starts cleanly
    window.history.replaceState({}, '', '/');
    pushStateSpy.mockClear();
    replaceStateSpy.mockClear();

    useCrmStore.setState({
      activeTab: 'dashboard',
      selectedCustomerId: null,
      customerViewMode: 'modal',
      chatDrawerOpen: false,
      generalChatOpen: false,
      newCustomerModalOpen: false,
      notificationsDrawerOpen: false,
      quickSearchOpen: false,
      toasts: [],
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('arms a guarded history sentinel when enabled', () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    const replaceSpy = vi.spyOn(window.history, 'replaceState');

    renderHook(() =>
      useAppBackNavigation({
        enabled: true,
        excelImportOpen: false,
        closeExcelImport: vi.fn(),
        whatsNewOpen: false,
        dismissWhatsNew: vi.fn(),
      }),
    );

    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(window.history.state).toMatchObject({ kcrmBackGuard: 'guard' });
  });

  it('closes overlays and customer detail layer-by-layer before exiting', () => {
    const closeExcelImport = vi.fn();
    const dismissWhatsNew = vi.fn();

    useCrmStore.setState({
      activeTab: 'customers',
      selectedCustomerId: 'cust_1',
      customerViewMode: 'modal',
      chatDrawerOpen: true,
      generalChatOpen: true,
      quickSearchOpen: true,
    });

    renderHook(() =>
      useAppBackNavigation({
        enabled: true,
        excelImportOpen: false,
        closeExcelImport,
        whatsNewOpen: false,
        dismissWhatsNew,
      }),
    );

    // 1. Back closes QuickSearch first
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().quickSearchOpen).toBe(false);
    expect(useCrmStore.getState().generalChatOpen).toBe(true);
    expect(useCrmStore.getState().chatDrawerOpen).toBe(true);
    expect(useCrmStore.getState().selectedCustomerId).toBe('cust_1');

    // 1b. Back closes General Team Chat drawer next
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().generalChatOpen).toBe(false);
    expect(useCrmStore.getState().chatDrawerOpen).toBe(true);

    // 2. Back closes ChatDrawer next
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().chatDrawerOpen).toBe(false);
    expect(useCrmStore.getState().selectedCustomerId).toBe('cust_1');

    // 3. Back closes customer balloon/page next
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().selectedCustomerId).toBeNull();
    expect(useCrmStore.getState().activeTab).toBe('customers');

    // 4. Back returns from customers tab to dashboard (Ana Sayfa)
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().activeTab).toBe('dashboard');
  });

  it('walks back through visited tab history before reaching Ana Sayfa', () => {
    renderHook(() =>
      useAppBackNavigation({
        enabled: true,
        excelImportOpen: false,
        closeExcelImport: vi.fn(),
        whatsNewOpen: false,
        dismissWhatsNew: vi.fn(),
      }),
    );

    act(() => {
      useCrmStore.getState().setActiveTab('customers');
    });
    act(() => {
      useCrmStore.getState().setActiveTab('tasks');
    });
    act(() => {
      useCrmStore.getState().setActiveTab('calendar');
    });

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().activeTab).toBe('tasks');

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().activeTab).toBe('customers');

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(useCrmStore.getState().activeTab).toBe('dashboard');
  });

  it('dispatches Escape to close nested local dialogs before closing the customer balloon', () => {
    useCrmStore.setState({
      activeTab: 'customers',
      selectedCustomerId: 'cust_1',
      customerViewMode: 'modal',
    });

    const outer = document.createElement('div');
    outer.setAttribute('role', 'dialog');
    outer.setAttribute('aria-labelledby', 'customer-quick-modal-title');
    const inner = document.createElement('div');
    inner.setAttribute('role', 'dialog');
    inner.setAttribute('aria-labelledby', 'edit-customer-modal');
    document.body.append(outer, inner);

    const onDocEsc = vi.fn();
    const onWinEsc = vi.fn();
    document.addEventListener('keydown', onDocEsc);
    window.addEventListener('keydown', onWinEsc);

    renderHook(() =>
      useAppBackNavigation({
        enabled: true,
        excelImportOpen: false,
        closeExcelImport: vi.fn(),
        whatsNewOpen: false,
        dismissWhatsNew: vi.fn(),
      }),
    );

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(onDocEsc).toHaveBeenCalledTimes(1);
    expect((onDocEsc.mock.calls[0][0] as KeyboardEvent).key).toBe('Escape');
    expect(onWinEsc).toHaveBeenCalledTimes(1);
    expect((onWinEsc.mock.calls[0][0] as KeyboardEvent).key).toBe('Escape');
    expect(useCrmStore.getState().selectedCustomerId).toBe('cust_1');

    document.removeEventListener('keydown', onDocEsc);
    window.removeEventListener('keydown', onWinEsc);
  });

  it('requires double-back at root (Ana Sayfa) within exit window before allowing exit', () => {
    vi.useFakeTimers();
    const historyBackSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    renderHook(() =>
      useAppBackNavigation({
        enabled: true,
        excelImportOpen: false,
        closeExcelImport: vi.fn(),
        whatsNewOpen: false,
        dismissWhatsNew: vi.fn(),
      }),
    );

    // First Back at root: shows warning toast and does NOT exit
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(historyBackSpy).not.toHaveBeenCalled();
    expect(useCrmStore.getState().toasts.some((t) => t.message.includes('Назад'))).toBe(true);

    // Second Back within 2.2s: allows exit
    act(() => {
      vi.advanceTimersByTime(ROOT_EXIT_WINDOW_MS - 500);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(historyBackSpy).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });
});
