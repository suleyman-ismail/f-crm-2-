import { z } from 'zod';
import type { CustomerDetailTab } from '@/types/crm';

export type ActiveSectionId =
  | 'dashboard'
  | 'customers'
  | 'tasks'
  | 'calendar'
  | 'journal'
  | 'settings';

export type WorkspaceSectionId =
  | 'dashboard'
  | 'customers'
  | 'calendar'
  | 'journal'
  | 'settings';

export type WorkspaceTab =
  | {
      id: `section:${WorkspaceSectionId}`;
      kind: 'section';
      section: WorkspaceSectionId;
      pinned?: boolean;
    }
  | {
      id: `customer:${string}`;
      kind: 'customer';
      customerId: string;
      customerTab: CustomerDetailTab;
    };

export interface WorkspaceTabsState {
  tabs: WorkspaceTab[];
  activeTabId: string;
}

export const DASHBOARD_TAB_ID = 'section:dashboard' as const;
export const MAX_OPEN_WORKSPACE_TABS = 12;
export const SIDEBAR_COLLAPSED_KEY = 'fcrm_sidebar_collapsed_v1';
const WORKSPACE_TABS_KEY_PREFIX = 'fcrm_workspace_tabs_v1_';

const workspaceSectionIdSchema = z.enum([
  'dashboard',
  'customers',
  'calendar',
  'journal',
  'settings',
]);

const customerDetailTabSchema = z.enum([
  'timeline',
  'projects',
  'notes',
  'emails',
  'client_files',
  'our_docs',
  'pricing',
  'logistics',
  'tasks',
]);

function normalizeCustomerSubTab(tab?: CustomerDetailTab): CustomerDetailTab {
  if (!tab || tab === 'emails') return tab === 'emails' ? 'timeline' : 'notes';
  return tab;
}

const workspaceTabSchema = z.union([
  z.object({
    id: z.string().min(1),
    kind: z.literal('section'),
    section: workspaceSectionIdSchema,
    pinned: z.boolean().optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('customer'),
    customerId: z.string().min(1),
    customerTab: customerDetailTabSchema,
  }),
]);

const persistedWorkspaceStateSchema = z.object({
  tabs: z.array(workspaceTabSchema),
  activeTabId: z.string().min(1),
});

export function normalizeSectionForTab(tab: ActiveSectionId): WorkspaceSectionId {
  return tab === 'tasks' ? 'calendar' : tab;
}

export function makeSectionTab(section: WorkspaceSectionId): WorkspaceTab {
  return section === 'dashboard'
    ? { id: DASHBOARD_TAB_ID, kind: 'section', section: 'dashboard', pinned: true }
    : { id: `section:${section}`, kind: 'section', section, pinned: false };
}

export function makeCustomerTab(
  customerId: string,
  customerTab: CustomerDetailTab = 'notes',
): WorkspaceTab {
  return {
    id: `customer:${customerId}`,
    kind: 'customer',
    customerId,
    customerTab: normalizeCustomerSubTab(customerTab),
  };
}

export function createDefaultWorkspaceState(): WorkspaceTabsState {
  return {
    tabs: [makeSectionTab('dashboard')],
    activeTabId: DASHBOARD_TAB_ID,
  };
}

export function isDesktopWorkspaceViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(min-width: 1024px)').matches;
}

function ensureDashboardPinnedFirst(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const seen = new Set<string>();
  const others: WorkspaceTab[] = [];
  for (const tab of tabs) {
    const normalizedId =
      tab.kind === 'section' ? `section:${tab.section}` : `customer:${tab.customerId}`;
    if (seen.has(normalizedId)) continue;
    seen.add(normalizedId);
    if (normalizedId === DASHBOARD_TAB_ID) continue;
    if (tab.kind === 'section') {
      others.push(makeSectionTab(tab.section));
    } else {
      others.push(makeCustomerTab(tab.customerId, tab.customerTab));
    }
  }
  return [makeSectionTab('dashboard'), ...others];
}

function isTabPinned(tab: WorkspaceTab): boolean {
  return tab.kind === 'section' && Boolean(tab.pinned);
}

function enforceMaxTabs(tabs: WorkspaceTab[], protectTabId?: string): WorkspaceTab[] {
  let next = ensureDashboardPinnedFirst(tabs);
  while (next.length > MAX_OPEN_WORKSPACE_TABS) {
    const customersIdx = next.findIndex((t) => t.id === 'section:customers');
    let evictIdx = -1;
    if (customersIdx >= 0) {
      // Protect section:customers and evict the rightmost (oldest) customer tab first
      for (let i = next.length - 1; i >= 0; i -= 1) {
        const t = next[i];
        if (t.kind === 'customer' && t.id !== protectTabId) {
          evictIdx = i;
          break;
        }
      }
      if (evictIdx === -1) {
        for (let i = next.length - 1; i >= 0; i -= 1) {
          const t = next[i];
          if (!isTabPinned(t) && t.id !== 'section:customers' && t.id !== protectTabId) {
            evictIdx = i;
            break;
          }
        }
      }
    }
    if (evictIdx === -1) {
      evictIdx = next.findIndex((t) => !isTabPinned(t) && t.id !== protectTabId);
    }
    if (evictIdx === -1) break;
    next = [...next.slice(0, evictIdx), ...next.slice(evictIdx + 1)];
  }
  return next;
}

export function upsertSectionWorkspaceTab(
  tabs: WorkspaceTab[],
  section: ActiveSectionId,
): WorkspaceTabsState {
  const normalized = normalizeSectionForTab(section);
  const targetId = `section:${normalized}` as const;
  const base = ensureDashboardPinnedFirst(tabs);
  if (base.some((t) => t.id === targetId)) {
    return { tabs: base, activeTabId: targetId };
  }
  const next = enforceMaxTabs([...base, makeSectionTab(normalized)], targetId);
  return { tabs: next, activeTabId: targetId };
}

export function upsertCustomerWorkspaceTab(
  tabs: WorkspaceTab[],
  customerId: string,
  explicitSubTab?: CustomerDetailTab,
): WorkspaceTabsState & { customerTab: CustomerDetailTab } {
  const targetId = `customer:${customerId}` as const;
  const base = ensureDashboardPinnedFirst(tabs);
  const existing = base.find((t) => t.id === targetId);
  if (existing && existing.kind === 'customer') {
    const normalizedExplicit =
      explicitSubTab !== undefined ? normalizeCustomerSubTab(explicitSubTab) : undefined;
    const customerTab = normalizedExplicit ?? normalizeCustomerSubTab(existing.customerTab);
    const nextTabs =
      normalizedExplicit !== undefined
        ? base.map((t) => (t.id === targetId ? { ...existing, customerTab } : t))
        : base;
    return { tabs: nextTabs, activeTabId: targetId, customerTab };
  }
  const customerTab = normalizeCustomerSubTab(explicitSubTab);
  const newTab = makeCustomerTab(customerId, customerTab);
  const customersIdx = base.findIndex((t) => t.id === 'section:customers');
  const inserted =
    customersIdx >= 0
      ? [...base.slice(0, customersIdx + 1), newTab, ...base.slice(customersIdx + 1)]
      : [...base, newTab];
  const nextTabs = enforceMaxTabs(inserted, targetId);
  return { tabs: nextTabs, activeTabId: targetId, customerTab };
}

export function updateCustomerTabSubTab(
  tabs: WorkspaceTab[],
  customerId: string,
  subTab: CustomerDetailTab,
): WorkspaceTab[] {
  const targetId = `customer:${customerId}`;
  const normalized = normalizeCustomerSubTab(subTab);
  return tabs.map((t) =>
    t.id === targetId && t.kind === 'customer' && t.customerTab !== normalized
      ? { ...t, customerTab: normalized }
      : t,
  );
}

export function remapCustomerTabId(
  tabs: WorkspaceTab[],
  activeTabId: string,
  fromCustomerId: string,
  toCustomerId: string,
): WorkspaceTabsState & { changed: boolean } {
  if (!fromCustomerId || !toCustomerId || fromCustomerId === toCustomerId) {
    return { tabs, activeTabId, changed: false };
  }
  const fromTabId = `customer:${fromCustomerId}`;
  const toTabId = `customer:${toCustomerId}`;
  let found = false;
  const mapped = tabs.map((t): WorkspaceTab => {
    if (t.kind === 'customer' && t.customerId === fromCustomerId) {
      found = true;
      return makeCustomerTab(toCustomerId, t.customerTab);
    }
    return t;
  });
  const activeChanged = activeTabId === fromTabId;
  if (!found && !activeChanged) {
    return { tabs, activeTabId, changed: false };
  }
  const deduped = ensureDashboardPinnedFirst(mapped);
  const nextActiveTabId = activeChanged ? toTabId : activeTabId;
  const resolvedActive = deduped.some((t) => t.id === nextActiveTabId)
    ? nextActiveTabId
    : DASHBOARD_TAB_ID;
  return {
    tabs: deduped,
    activeTabId: resolvedActive,
    changed: true,
  };
}

export function closeWorkspaceTabInList(
  tabs: WorkspaceTab[],
  activeTabId: string,
  targetTabId: string,
): WorkspaceTabsState {
  const base = ensureDashboardPinnedFirst(tabs);
  const idx = base.findIndex((t) => t.id === targetTabId);
  if (idx === -1) {
    return {
      tabs: base,
      activeTabId: base.some((t) => t.id === activeTabId) ? activeTabId : DASHBOARD_TAB_ID,
    };
  }
  const target = base[idx];
  if (isTabPinned(target) || target.id === DASHBOARD_TAB_ID) {
    return { tabs: base, activeTabId };
  }
  const nextTabs = ensureDashboardPinnedFirst([...base.slice(0, idx), ...base.slice(idx + 1)]);
  if (activeTabId !== targetTabId) {
    return {
      tabs: nextTabs,
      activeTabId: nextTabs.some((t) => t.id === activeTabId) ? activeTabId : DASHBOARD_TAB_ID,
    };
  }
  const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0];
  return { tabs: nextTabs, activeTabId: fallback?.id ?? DASHBOARD_TAB_ID };
}

export function closeOtherWorkspaceTabsInList(
  tabs: WorkspaceTab[],
  keepTabId: string,
): WorkspaceTabsState {
  const base = ensureDashboardPinnedFirst(tabs);
  const keep = base.find((t) => t.id === keepTabId);
  if (!keep || keep.id === DASHBOARD_TAB_ID) {
    return createDefaultWorkspaceState();
  }
  return {
    tabs: [makeSectionTab('dashboard'), keep],
    activeTabId: keep.id,
  };
}

export function closeAllCustomerTabsInList(
  tabs: WorkspaceTab[],
  activeTabId: string,
): WorkspaceTabsState {
  const base = ensureDashboardPinnedFirst(tabs);
  const nextTabs = base.filter((t) => t.kind !== 'customer');
  if (nextTabs.some((t) => t.id === activeTabId)) {
    return { tabs: nextTabs, activeTabId };
  }
  const customersSection = nextTabs.find((t) => t.id === 'section:customers');
  return {
    tabs: nextTabs,
    activeTabId: customersSection ? customersSection.id : DASHBOARD_TAB_ID,
  };
}

export function pruneMissingCustomerTabs(
  tabs: WorkspaceTab[],
  activeTabId: string,
  validCustomerIds: ReadonlySet<string>,
): WorkspaceTabsState & { changed: boolean } {
  const base = ensureDashboardPinnedFirst(tabs);
  const nextTabs = base.filter(
    (t) => t.kind !== 'customer' || validCustomerIds.has(t.customerId),
  );
  const changed = nextTabs.length !== base.length;
  const activeStillValid = nextTabs.some((t) => t.id === activeTabId);
  const nextActiveId = activeStillValid
    ? activeTabId
    : nextTabs.some((t) => t.id === 'section:customers')
      ? 'section:customers'
      : DASHBOARD_TAB_ID;
  return {
    tabs: nextTabs,
    activeTabId: nextActiveId,
    changed: changed || nextActiveId !== activeTabId,
  };
}

function getWorkspaceStorageKey(userId: string): string {
  return `${WORKSPACE_TABS_KEY_PREFIX}${userId}`;
}

export function loadPersistedWorkspaceState(
  userId?: string,
  validCustomerIds?: ReadonlySet<string>,
): WorkspaceTabsState {
  if (!userId || typeof localStorage === 'undefined') {
    return createDefaultWorkspaceState();
  }
  try {
    const raw = localStorage.getItem(getWorkspaceStorageKey(userId));
    if (!raw) return createDefaultWorkspaceState();
    const parsed = persistedWorkspaceStateSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return createDefaultWorkspaceState();
    const normalized = enforceMaxTabs(
      parsed.data.tabs.map((t): WorkspaceTab =>
        t.kind === 'section'
          ? makeSectionTab(t.section)
          : makeCustomerTab(t.customerId, t.customerTab),
      ),
      parsed.data.activeTabId,
    );
    const activeCandidate = normalized.some((t) => t.id === parsed.data.activeTabId)
      ? parsed.data.activeTabId
      : DASHBOARD_TAB_ID;
    if (validCustomerIds) {
      const pruned = pruneMissingCustomerTabs(normalized, activeCandidate, validCustomerIds);
      return { tabs: pruned.tabs, activeTabId: pruned.activeTabId };
    }
    return { tabs: normalized, activeTabId: activeCandidate };
  } catch {
    return createDefaultWorkspaceState();
  }
}

export function savePersistedWorkspaceState(
  userId: string | undefined,
  tabs: WorkspaceTab[],
  activeTabId: string,
): void {
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    const payload = {
      tabs: ensureDashboardPinnedFirst(tabs),
      activeTabId,
    };
    localStorage.setItem(getWorkspaceStorageKey(userId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function loadSidebarCollapsed(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore storage restrictions
  }
}
