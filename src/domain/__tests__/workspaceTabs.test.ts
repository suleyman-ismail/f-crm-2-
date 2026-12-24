import { beforeEach, describe, expect, it } from 'vitest';
import {
  closeAllCustomerTabsInList,
  closeOtherWorkspaceTabsInList,
  closeWorkspaceTabInList,
  createDefaultWorkspaceState,
  DASHBOARD_TAB_ID,
  loadPersistedWorkspaceState,
  loadSidebarCollapsed,
  makeCustomerTab,
  makeSectionTab,
  MAX_OPEN_WORKSPACE_TABS,
  normalizeSectionForTab,
  pruneMissingCustomerTabs,
  remapCustomerTabId,
  savePersistedWorkspaceState,
  saveSidebarCollapsed,
  SIDEBAR_COLLAPSED_KEY,
  updateCustomerTabSubTab,
  upsertCustomerWorkspaceTab,
  upsertSectionWorkspaceTab,
  type WorkspaceTab,
} from '@/domain/workspaceTabs';

function getLocalStorageKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key !== null) keys.push(key);
  }
  return keys;
}

describe('workspaceTabs', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('storage keys and schema', () => {
    it('uses fcrm_ storage keys and never writes kcrm_ keys', () => {
      expect(SIDEBAR_COLLAPSED_KEY).toBe('fcrm_sidebar_collapsed_v1');

      saveSidebarCollapsed(true);
      savePersistedWorkspaceState(
        'usr_1',
        [makeSectionTab('dashboard'), makeCustomerTab('cus_1', 'notes')],
        'customer:cus_1',
      );

      const keys = getLocalStorageKeys();
      expect(keys).toContain('fcrm_sidebar_collapsed_v1');
      expect(keys).toContain('fcrm_workspace_tabs_v1_usr_1');
      expect(keys.some((k) => k.includes('kcrm_'))).toBe(false);
    });

    it('rejects persisted inbox section in schema and falls back to default state', () => {
      localStorage.setItem(
        'fcrm_workspace_tabs_v1_usr_1',
        JSON.stringify({
          tabs: [
            { id: 'section:dashboard', kind: 'section', section: 'dashboard', pinned: true },
            { id: 'section:inbox', kind: 'section', section: 'inbox', pinned: false },
          ],
          activeTabId: 'section:inbox',
        }),
      );

      const loaded = loadPersistedWorkspaceState('usr_1');
      expect(loaded).toEqual(createDefaultWorkspaceState());
    });

    it('normalizes legacy tasks section to calendar', () => {
      expect(normalizeSectionForTab('tasks')).toBe('calendar');
      expect(normalizeSectionForTab('customers')).toBe('customers');

      const next = upsertSectionWorkspaceTab([makeSectionTab('dashboard')], 'tasks');
      expect(next.activeTabId).toBe('section:calendar');
      expect(next.tabs.some((t) => t.id === 'section:calendar')).toBe(true);
    });
  });

  describe('emails sub-tab normalization', () => {
    it('normalizes emails to timeline in makeCustomerTab', () => {
      expect(makeCustomerTab('cus_1')).toEqual({
        id: 'customer:cus_1',
        kind: 'customer',
        customerId: 'cus_1',
        customerTab: 'notes',
      });
      expect(makeCustomerTab('cus_1', 'emails')).toEqual({
        id: 'customer:cus_1',
        kind: 'customer',
        customerId: 'cus_1',
        customerTab: 'timeline',
      });
    });

    it('normalizes emails to timeline in upsertCustomerWorkspaceTab for new and existing tabs', () => {
      const opened = upsertCustomerWorkspaceTab([makeSectionTab('dashboard')], 'cus_1', 'emails');
      expect(opened.customerTab).toBe('timeline');
      expect(opened.tabs[1]).toMatchObject({ id: 'customer:cus_1', customerTab: 'timeline' });

      const updated = upsertCustomerWorkspaceTab(
        [makeSectionTab('dashboard'), makeCustomerTab('cus_1', 'pricing')],
        'cus_1',
        'emails',
      );
      expect(updated.customerTab).toBe('timeline');
      expect(updated.tabs[1]).toMatchObject({ id: 'customer:cus_1', customerTab: 'timeline' });

      const legacyTabs: WorkspaceTab[] = [
        makeSectionTab('dashboard'),
        { id: 'customer:cus_1', kind: 'customer', customerId: 'cus_1', customerTab: 'emails' },
      ];
      const preserved = upsertCustomerWorkspaceTab(legacyTabs, 'cus_1');
      expect(preserved.customerTab).toBe('timeline');
      expect(preserved.tabs[1]).toMatchObject({ id: 'customer:cus_1', customerTab: 'timeline' });
    });

    it('normalizes emails to timeline in updateCustomerTabSubTab', () => {
      const tabs = [makeSectionTab('dashboard'), makeCustomerTab('cus_1', 'tasks')];
      const updated = updateCustomerTabSubTab(tabs, 'cus_1', 'emails');
      expect(updated[1]).toMatchObject({ id: 'customer:cus_1', customerTab: 'timeline' });
    });
  });

  describe('tab management operations', () => {
    it('keeps Табло pinned first and deduplicates tabs', () => {
      const next = upsertSectionWorkspaceTab(
        [
          makeSectionTab('customers'),
          makeSectionTab('dashboard'),
          makeSectionTab('customers'),
        ],
        'journal',
      );

      expect(next.tabs[0]).toEqual({
        id: DASHBOARD_TAB_ID,
        kind: 'section',
        section: 'dashboard',
        pinned: true,
      });
      expect(next.tabs.map((t) => t.id)).toEqual([
        'section:dashboard',
        'section:customers',
        'section:journal',
      ]);
      expect(next.activeTabId).toBe('section:journal');
    });

    it('prevents closing pinned Табло and handles active/inactive close fallbacks', () => {
      const tabs = [
        makeSectionTab('dashboard'),
        makeSectionTab('customers'),
        makeCustomerTab('cus_1', 'notes'),
        makeCustomerTab('cus_2', 'pricing'),
      ];

      const tryCloseDashboard = closeWorkspaceTabInList(tabs, 'customer:cus_1', DASHBOARD_TAB_ID);
      expect(tryCloseDashboard.tabs.map((t) => t.id)).toEqual(tabs.map((t) => t.id));
      expect(tryCloseDashboard.activeTabId).toBe('customer:cus_1');

      const closeInactive = closeWorkspaceTabInList(tabs, 'customer:cus_2', 'customer:cus_1');
      expect(closeInactive.tabs.map((t) => t.id)).toEqual([
        'section:dashboard',
        'section:customers',
        'customer:cus_2',
      ]);
      expect(closeInactive.activeTabId).toBe('customer:cus_2');

      const closeActive = closeWorkspaceTabInList(tabs, 'customer:cus_1', 'customer:cus_1');
      expect(closeActive.activeTabId).toBe('section:customers');
      expect(closeActive.tabs.some((t) => t.id === 'customer:cus_1')).toBe(false);
    });

    it('closes other tabs while keeping Табло and target tab', () => {
      const tabs = [
        makeSectionTab('dashboard'),
        makeSectionTab('customers'),
        makeCustomerTab('cus_1', 'notes'),
        makeCustomerTab('cus_2', 'tasks'),
      ];

      const keepCustomer = closeOtherWorkspaceTabsInList(tabs, 'customer:cus_2');
      expect(keepCustomer.tabs.map((t) => t.id)).toEqual(['section:dashboard', 'customer:cus_2']);
      expect(keepCustomer.activeTabId).toBe('customer:cus_2');

      const keepDashboard = closeOtherWorkspaceTabsInList(tabs, DASHBOARD_TAB_ID);
      expect(keepDashboard).toEqual(createDefaultWorkspaceState());
    });

    it('closes all customer tabs and selects appropriate fallback active tab', () => {
      const withCustomersSection = [
        makeSectionTab('dashboard'),
        makeSectionTab('customers'),
        makeCustomerTab('cus_1', 'notes'),
        makeCustomerTab('cus_2', 'tasks'),
      ];
      const closedFromCustomer = closeAllCustomerTabsInList(withCustomersSection, 'customer:cus_1');
      expect(closedFromCustomer.tabs.map((t) => t.id)).toEqual([
        'section:dashboard',
        'section:customers',
      ]);
      expect(closedFromCustomer.activeTabId).toBe('section:customers');

      const withoutCustomersSection = [
        makeSectionTab('dashboard'),
        makeCustomerTab('cus_1', 'notes'),
      ];
      const closedToDashboard = closeAllCustomerTabsInList(
        withoutCustomersSection,
        'customer:cus_1',
      );
      expect(closedToDashboard.tabs.map((t) => t.id)).toEqual(['section:dashboard']);
      expect(closedToDashboard.activeTabId).toBe(DASHBOARD_TAB_ID);

      const keepActiveSection = closeAllCustomerTabsInList(
        [makeSectionTab('dashboard'), makeSectionTab('journal'), makeCustomerTab('cus_1')],
        'section:journal',
      );
      expect(keepActiveSection.activeTabId).toBe('section:journal');
    });

    it('remaps temporary customer tab ids and deduplicates target collisions', () => {
      const tabs = [
        makeSectionTab('dashboard'),
        makeCustomerTab('tmp_1', 'projects'),
        makeCustomerTab('cus_real', 'notes'),
      ];

      const remapped = remapCustomerTabId(tabs, 'customer:tmp_1', 'tmp_1', 'cus_real');
      expect(remapped.changed).toBe(true);
      expect(remapped.activeTabId).toBe('customer:cus_real');
      expect(remapped.tabs.map((t) => t.id)).toEqual(['section:dashboard', 'customer:cus_real']);
      expect(remapped.tabs[1]).toMatchObject({ customerTab: 'projects' });

      const unchanged = remapCustomerTabId(tabs, 'customer:tmp_1', 'tmp_1', 'tmp_1');
      expect(unchanged.changed).toBe(false);
    });

    it('prunes missing customer tabs and handles active fallback', () => {
      const tabs = [
        makeSectionTab('dashboard'),
        makeSectionTab('customers'),
        makeCustomerTab('cus_keep'),
        makeCustomerTab('cus_gone'),
      ];

      const pruned = pruneMissingCustomerTabs(tabs, 'customer:cus_gone', new Set(['cus_keep']));
      expect(pruned.changed).toBe(true);
      expect(pruned.tabs.map((t) => t.id)).toEqual([
        'section:dashboard',
        'section:customers',
        'customer:cus_keep',
      ]);
      expect(pruned.activeTabId).toBe('section:customers');

      const noChange = pruneMissingCustomerTabs(
        [makeSectionTab('dashboard'), makeCustomerTab('cus_keep')],
        'customer:cus_keep',
        new Set(['cus_keep']),
      );
      expect(noChange.changed).toBe(false);
    });

    it('evicts oldest unpinned tab when exceeding MAX_OPEN_WORKSPACE_TABS', () => {
      let state = createDefaultWorkspaceState();
      for (let i = 1; i <= MAX_OPEN_WORKSPACE_TABS; i += 1) {
        state = upsertCustomerWorkspaceTab(state.tabs, `cus_${i}`, 'notes');
      }

      expect(state.tabs).toHaveLength(MAX_OPEN_WORKSPACE_TABS);
      expect(state.tabs[0].id).toBe(DASHBOARD_TAB_ID);
      expect(state.tabs.some((t) => t.id === 'customer:cus_1')).toBe(false);
      expect(state.tabs.some((t) => t.id === 'customer:cus_2')).toBe(true);
      expect(state.activeTabId).toBe(`customer:cus_${MAX_OPEN_WORKSPACE_TABS}`);
    });
  });

  describe('persistence and reload', () => {
    it('persists and reloads workspace tabs via localStorage with email normalization and pruning', () => {
      const tabs: WorkspaceTab[] = [
        makeSectionTab('customers'),
        { id: 'customer:cus_1', kind: 'customer', customerId: 'cus_1', customerTab: 'emails' },
        makeCustomerTab('cus_2', 'pricing'),
      ];

      savePersistedWorkspaceState('usr_bg', tabs, 'customer:cus_1');

      const reloaded = loadPersistedWorkspaceState('usr_bg');
      expect(reloaded.activeTabId).toBe('customer:cus_1');
      expect(reloaded.tabs.map((t) => t.id)).toEqual([
        'section:dashboard',
        'section:customers',
        'customer:cus_1',
        'customer:cus_2',
      ]);
      expect(reloaded.tabs[2]).toMatchObject({ customerTab: 'timeline' });

      const reloadedPruned = loadPersistedWorkspaceState('usr_bg', new Set(['cus_2']));
      expect(reloadedPruned.tabs.map((t) => t.id)).toEqual([
        'section:dashboard',
        'section:customers',
        'customer:cus_2',
      ]);
      expect(reloadedPruned.activeTabId).toBe('section:customers');
    });

    it('falls back to default state on missing userId or corrupt localStorage JSON', () => {
      expect(loadPersistedWorkspaceState(undefined)).toEqual(createDefaultWorkspaceState());

      localStorage.setItem('fcrm_workspace_tabs_v1_usr_bad', '{broken-json');
      expect(loadPersistedWorkspaceState('usr_bad')).toEqual(createDefaultWorkspaceState());
    });

    it('persists and reloads sidebar collapsed state', () => {
      expect(loadSidebarCollapsed()).toBe(false);

      saveSidebarCollapsed(true);
      expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');
      expect(loadSidebarCollapsed()).toBe(true);

      saveSidebarCollapsed(false);
      expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('0');
      expect(loadSidebarCollapsed()).toBe(false);
    });

    it('opens new customer tabs right next to section:customers when that tab is open', () => {
      let tabs = createDefaultWorkspaceState().tabs;
      tabs = upsertSectionWorkspaceTab(tabs, 'customers').tabs;
      tabs = upsertSectionWorkspaceTab(tabs, 'calendar').tabs;
      tabs = upsertSectionWorkspaceTab(tabs, 'settings').tabs;

      const first = upsertCustomerWorkspaceTab(tabs, 'cus_a', 'notes');
      expect(first.tabs.map((t) => t.id)).toEqual([
        DASHBOARD_TAB_ID,
        'section:customers',
        'customer:cus_a',
        'section:calendar',
        'section:settings',
      ]);

      const second = upsertCustomerWorkspaceTab(first.tabs, 'cus_b', 'pricing');
      expect(second.tabs.map((t) => t.id)).toEqual([
        DASHBOARD_TAB_ID,
        'section:customers',
        'customer:cus_b',
        'customer:cus_a',
        'section:calendar',
        'section:settings',
      ]);

      // Overflowing MAX_OPEN_WORKSPACE_TABS keeps section:customers and evicts oldest customer (ov_1)
      let overflow = upsertSectionWorkspaceTab(createDefaultWorkspaceState().tabs, 'customers').tabs;
      for (let i = 1; i <= MAX_OPEN_WORKSPACE_TABS + 1; i += 1) {
        overflow = upsertCustomerWorkspaceTab(overflow, `ov_${i}`).tabs;
      }
      expect(overflow).toHaveLength(MAX_OPEN_WORKSPACE_TABS);
      expect(overflow[0].id).toBe(DASHBOARD_TAB_ID);
      expect(overflow[1].id).toBe('section:customers');
      expect(overflow[2].id).toBe(`customer:ov_${MAX_OPEN_WORKSPACE_TABS + 1}`);
      expect(overflow.some((t) => t.id === 'customer:ov_1')).toBe(false);
    });
  });
});
