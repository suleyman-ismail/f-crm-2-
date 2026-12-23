import { create } from 'zustand';
import type {
  ActivityLog,
  AppNotification,
  ApproveInboundEmailInput,
  BackupStatus,
  BootstrapPayload,
  CalendarEvent,
  Customer,
  CustomerCardColor,
  CustomerDetailTab,
  CustomerEmailRecord,
  CustomerMessage,
  CustomerProject,
  CustomerStage,
  CustomerTag,
  CustomerTagColor,
  CustomerTask,
  InboundEmailItem,
  InboundEmailResolutionResult,
  InboundEmailSyncResult,
  ItemComment,
  LogisticsPayment,
  ManagementJournalEntry,
  PricingItem,
  QuoteTemplate,
  SendCustomerEmailInput,
  SendCustomerEmailResult,
  SyncMetadata,
  UserProfile,
  UserRole,
  WorkspaceItem,
} from '@/types/crm';
import {
  crmApi,
  getConfiguredApiUrl,
  getStoredToken,
  isCustomerNotificationLink,
} from '@/data/apiClient';
import { deleteLocalFileBlob } from '@/data/fileStore';
import { DEFAULT_CUSTOMER_TAGS, getStageDef } from '@/domain/constants';
import { triggerHaptic } from '@/domain/haptics';
import { canWrite } from '@/domain/permissions';
import { buildFollowUpDueDate } from '@/domain/stages';
import {
  clearCachedSnapshot,
  clearMutationQueue,
  computeScopeKey,
  isLikelyNetworkError,
  readCachedSnapshot,
  readMutationQueue,
  remapTempIdInQueue,
  secureUid,
  writeCachedSnapshot,
  writeMutationQueue,
  type QueuedMutation,
} from '@/data/syncCache';
import {
  closeAllCustomerTabsInList,
  closeOtherWorkspaceTabsInList,
  closeWorkspaceTabInList,
  createDefaultWorkspaceState,
  DASHBOARD_TAB_ID,
  isDesktopWorkspaceViewport,
  loadPersistedWorkspaceState,
  loadSidebarCollapsed,
  makeSectionTab,
  pruneMissingCustomerTabs,
  remapCustomerTabId,
  savePersistedWorkspaceState,
  saveSidebarCollapsed,
  updateCustomerTabSubTab,
  upsertCustomerWorkspaceTab,
  upsertSectionWorkspaceTab,
  type ActiveSectionId,
  type WorkspaceTab,
} from '@/domain/workspaceTabs';

export type ActiveTab = ActiveSectionId;

function syncFromWorkspaceTab(
  tabs: WorkspaceTab[],
  activeTabId: string,
  currentActiveTab: ActiveTab,
): {
  workspaceTabs: WorkspaceTab[];
  activeWorkspaceTabId: string;
  activeTab: ActiveTab;
  selectedCustomerId: string | null;
  customerViewMode: 'modal' | 'page';
  selectedCustomerTab: CustomerDetailTab;
} {
  const active = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  if (active && active.kind === 'customer') {
    return {
      workspaceTabs: tabs,
      activeWorkspaceTabId: active.id,
      activeTab: 'customers',
      selectedCustomerId: active.customerId,
      customerViewMode: 'page',
      selectedCustomerTab: active.customerTab === 'emails' ? 'timeline' : active.customerTab,
    };
  }
  const section = active && active.kind === 'section' ? active.section : 'dashboard';
  const nextActiveTab: ActiveTab =
    section === 'calendar' && currentActiveTab === 'tasks' ? 'tasks' : section;
  return {
    workspaceTabs: tabs,
    activeWorkspaceTabId: active?.id ?? DASHBOARD_TAB_ID,
    activeTab: nextActiveTab,
    selectedCustomerId: null,
    customerViewMode: 'modal',
    selectedCustomerTab: 'notes',
  };
}

export interface ToastNotice {
  id: string;
  kind: 'success' | 'error' | 'info';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface StageUpdateOptions {
  skipUndo?: boolean;
  suggestFollowUpToast?: boolean;
  restoreIncludesInstallation?: boolean;
}

interface CrmStoreState {
  initialized: boolean;
  loading: boolean;
  syncing: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string;
  syncMeta: SyncMetadata | null;
  darkMode: boolean;
  sidebarCollapsed: boolean;
  workspaceTabs: WorkspaceTab[];
  activeWorkspaceTabId: string;
  activeTab: ActiveTab;
  selectedCustomerId: string | null;
  customerViewMode: 'modal' | 'page';
  selectedCustomerTab: CustomerDetailTab;
  chatDrawerOpen: boolean;
  generalChatOpen: boolean;
  newCustomerModalOpen: boolean;
  notificationsDrawerOpen: boolean;
  quickSearchOpen: boolean;
  inboundInboxOpen: boolean;
  inboundSyncing: boolean;
  toasts: ToastNotice[];

  user: UserProfile | null;
  users: UserProfile[];
  customers: Customer[];
  customerTags: CustomerTag[];
  quoteTemplates: QuoteTemplate[];
  customerProjects: CustomerProject[];
  inboundEmails: InboundEmailItem[];
  customerEmails: CustomerEmailRecord[];
  workspaceItems: WorkspaceItem[];
  itemComments: ItemComment[];
  pricingItems: PricingItem[];
  logisticsPayments: LogisticsPayment[];
  customerMessages: CustomerMessage[];
  tasks: CustomerTask[];
  calendarEvents: CalendarEvent[];
  managementJournal: ManagementJournalEntry[];
  notifications: AppNotification[];
  activityLogs: ActivityLog[];
  backupStatus: BackupStatus;
  vapidPublicKey: string;

  pushToast: (
    kind: ToastNotice['kind'],
    message: string,
    opts?: { actionLabel?: string; onAction?: () => void; durationMs?: number },
  ) => void;
  dismissToast: (id: string) => void;
  setOnlineStatus: (online: boolean) => void;
  toggleDarkMode: () => void;
  toggleSidebarCollapsed: () => void;
  setActiveTab: (tab: ActiveTab) => void;
  activateWorkspaceTab: (tabId: string) => void;
  closeWorkspaceTab: (tabId: string) => void;
  closeOtherWorkspaceTabs: (keepTabId: string) => void;
  closeAllCustomerTabs: () => void;
  setCustomerWorkspaceSubTab: (customerId: string, subTab: CustomerDetailTab) => void;
  openCustomer: (
    customerId: string,
    openChat?: boolean,
    initialTab?: CustomerDetailTab,
    viewMode?: 'modal' | 'page',
  ) => void;
  expandCustomerToPage: () => void;
  closeCustomer: () => void;
  setChatDrawerOpen: (open: boolean) => void;
  setGeneralChatOpen: (open: boolean) => void;
  setNewCustomerModalOpen: (open: boolean) => void;
  setNotificationsDrawerOpen: (open: boolean) => void;
  setQuickSearchOpen: (open: boolean) => void;
  setInboundInboxOpen: (open: boolean) => void;

  hydrate: (silent?: boolean, forceFull?: boolean) => Promise<void>;
  flushPendingQueue: () => Promise<void>;
  setupLocalAdmin: (input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
  }) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  updateOwnProfile: (input: {
    fullName: string;
    username: string;
    email: string;
    phone?: string;
  }) => Promise<UserProfile>;

  createUser: (input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
    phone?: string;
    role: UserRole;
    canViewCosts: boolean;
  }) => Promise<UserProfile>;
  updateUser: (input: {
    id: string;
    username?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    role?: UserRole;
    canViewCosts?: boolean;
    active?: boolean;
  }) => Promise<void>;
  resetUserPassword: (id: string, newPassword: string) => Promise<void>;

  createCustomer: (
    input: Omit<Customer, 'id' | 'driveFolderId' | 'driveFolderUrl' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  ) => Promise<Customer>;
  updateCustomer: (id: string, input: Partial<Customer>) => Promise<void>;
  updateCustomerStage: (
    id: string,
    stage: CustomerStage,
    rejectionReason?: string,
    opts?: StageUpdateOptions,
  ) => Promise<void>;
  updateCustomerTags: (id: string, tags: string[]) => Promise<void>;
  updateCustomerCardColor: (id: string, cardColor: CustomerCardColor) => Promise<void>;
  toggleCustomerPin: (id: string, pinned?: boolean) => Promise<void>;
  createCustomerTag: (label: string, color: CustomerTagColor) => Promise<CustomerTag | null>;
  deleteCustomerTag: (tagId: string) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;

  saveWorkspaceItem: (
    input: Omit<WorkspaceItem, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
  ) => Promise<void>;
  uploadWorkspaceFile: (input: {
    customerId: string;
    bucket: 'client_file' | 'our_doc';
    title: string;
    content: string;
    color: WorkspaceItem['color'];
    pinned: boolean;
    fileName: string;
    mimeType: string;
    fileSize: number;
    base64Data: string;
    previewDataUrl?: string;
    versionLabel?: string;
    awaitRemote?: boolean;
  }) => Promise<WorkspaceItem | undefined>;
  deleteWorkspaceItem: (id: string) => Promise<void>;

  addItemComment: (itemId: string, customerId: string, body: string) => Promise<void>;
  deleteItemComment: (id: string) => Promise<void>;

  savePricingItem: (input: Omit<PricingItem, 'id' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deletePricingItem: (id: string) => Promise<void>;
  saveLogisticsPayment: (
    input: Omit<LogisticsPayment, 'id' | 'updatedAt'> & { id?: string },
  ) => Promise<void>;

  sendCustomerMessage: (customerId: string, body: string, mentions: string[]) => Promise<void>;
  toggleCustomerMessagePin: (messageId: string, pinned?: boolean) => Promise<void>;
  toggleCustomerMessageReaction: (messageId: string, emoji: string) => Promise<void>;
  sendCustomerEmail: (input: SendCustomerEmailInput) => Promise<SendCustomerEmailResult>;
  markCustomerMessagesRead: (customerId: string) => Promise<void>;

  saveTask: (
    input: Omit<CustomerTask, 'id' | 'completed' | 'completedAt' | 'createdBy' | 'createdAt'> & {
      id?: string;
      completed?: boolean;
    },
  ) => Promise<void>;
  toggleTask: (id: string, completed: boolean) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;

  saveCalendarEvent: (
    input: Omit<CalendarEvent, 'id' | 'createdBy' | 'createdAt'> & { id?: string },
  ) => Promise<void>;
  deleteCalendarEvent: (id: string) => Promise<void>;

  saveJournalEntry: (
    input: Omit<ManagementJournalEntry, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
  ) => Promise<void>;
  deleteJournalEntry: (id: string) => Promise<void>;

  markNotificationsRead: (ids?: string[]) => Promise<void>;
  importCustomersBatch: (
    customers: Array<{
      companyName: string;
      contactName: string;
      phone: string;
      email: string;
      country: string;
      city: string;
      address: string;
      productGroup: Customer['productGroup'];
    }>,
  ) => Promise<{ addedCount: number; skippedCount: number }>;
  triggerBackupNow: () => Promise<BackupStatus>;

  saveQuoteTemplate: (input: {
    id?: string;
    name: string;
    productGroup: QuoteTemplate['productGroup'];
    modelName: string;
    language: 'en' | 'tr';
    headerTitle: string;
    introText: string;
    technicalSpecs: string;
    paymentTerms: string;
    deliveryTerms: string;
    validityDays: number;
    footerNote: string;
    letterheadDataUrl: string;
    letterheadFileName: string;
    letterheadBase64?: string;
  }) => Promise<QuoteTemplate>;
  deleteQuoteTemplate: (id: string) => Promise<void>;

  saveCustomerProject: (input: {
    id?: string;
    customerId: string;
    projectName: string;
    productGroup: CustomerProject['productGroup'];
    modelName: string;
    country: string;
    city: string;
    deliveryAddress: string;
    stage: CustomerStage;
    estimatedValueEur: number;
    includesInstallation: boolean;
    notes: string;
  }) => Promise<CustomerProject>;
  deleteCustomerProject: (id: string) => Promise<void>;

  syncInboundEmailsNow: () => Promise<InboundEmailSyncResult>;
  approveInboundEmail: (input: ApproveInboundEmailInput) => Promise<InboundEmailResolutionResult>;
  linkInboundEmail: (id: string, customerId: string) => Promise<InboundEmailResolutionResult>;
  dismissInboundEmail: (id: string) => Promise<void>;
  markEmailNotSpam: (kind: 'candidate' | 'email', id: string) => Promise<void>;
}

const initialDark =
  typeof localStorage !== 'undefined' &&
  typeof localStorage.getItem === 'function' &&
  localStorage.getItem('fcrm_theme') === 'dark';

const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

const EMPTY_BACKUP_STATUS: BackupStatus = {
  lastBackupAt: '',
  lastBackupUrl: '',
  backupCount: 0,
  autoSchedule: 'Всяка нощ в 03:00 (Google Drive)',
};

interface TempIdWaiter {
  resolve: (realId: string) => void;
  reject: (err: Error) => void;
}

let isFlushingQueue = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let bgUploadCount = 0;
let sessionEpoch = 0;
const tempIdMap = new Map<string, string>();
const rejectedTempIds = new Map<string, string>();
const tempIdWaiters = new Map<string, TempIdWaiter[]>();
const pendingUploadTempIds = new Set<string>();

function syncCount(queueLength: number): number {
  return queueLength + bgUploadCount;
}

function rejectTempIdWaiters(tempId: string, reason: string): void {
  rejectedTempIds.set(tempId, reason);
  const waiters = tempIdWaiters.get(tempId);
  if (waiters) {
    tempIdWaiters.delete(tempId);
    const err = new Error(reason);
    for (const w of waiters) w.reject(err);
  }
}

export function resetAsyncRuntimeState(reason = 'Сесията е прекратена.'): void {
  sessionEpoch += 1;
  isFlushingQueue = false;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  bgUploadCount = 0;
  pendingUploadTempIds.clear();
  tempIdMap.clear();
  rejectedTempIds.clear();
  const err = new Error(reason);
  for (const waiters of tempIdWaiters.values()) {
    for (const w of waiters) w.reject(err);
  }
  tempIdWaiters.clear();
}

function resolveTempIdWaiters(tempId: string, realId: string): void {
  tempIdMap.set(tempId, realId);
  rejectedTempIds.delete(tempId);
  const waiters = tempIdWaiters.get(tempId);
  if (waiters) {
    tempIdWaiters.delete(tempId);
    for (const w of waiters) w.resolve(realId);
  }
}

function resolveCustomerIdForUpload(id: string): Promise<string> {
  if (!id.startsWith('tmp_cus_')) return Promise.resolve(id);
  const mapped = tempIdMap.get(id);
  if (mapped) return Promise.resolve(mapped);
  const rejectedReason = rejectedTempIds.get(id);
  if (rejectedReason) return Promise.reject(new Error(rejectedReason));

  return new Promise((resolve, reject) => {
    const waiter: TempIdWaiter = {
      resolve: (realId: string) => {
        clearTimeout(timer);
        resolve(realId);
      },
      reject: (err: Error) => {
        clearTimeout(timer);
        reject(err);
      },
    };
    const timer = setTimeout(() => {
      const list = tempIdWaiters.get(id) ?? [];
      const remaining = list.filter((w) => w !== waiter);
      if (remaining.length > 0) {
        tempIdWaiters.set(id, remaining);
      } else {
        tempIdWaiters.delete(id);
      }
      const latestMapped = tempIdMap.get(id);
      if (latestMapped) {
        resolve(latestMapped);
      } else {
        reject(new Error('Качването на файла беше отменено, тъй като записът на клиента не можа да бъде завършен на сървъра.'));
      }
    }, 25000);
    const list = tempIdWaiters.get(id) ?? [];
    list.push(waiter);
    tempIdWaiters.set(id, list);
  });
}

function extractSnapshot(state: CrmStoreState): BootstrapPayload | null {
  if (!state.user) return null;
  const persistableWorkspaceItems =
    pendingUploadTempIds.size > 0
      ? state.workspaceItems.filter((w) => !pendingUploadTempIds.has(w.id))
      : state.workspaceItems;
  const persistableItemComments =
    pendingUploadTempIds.size > 0
      ? state.itemComments.filter((c) => !pendingUploadTempIds.has(c.itemId))
      : state.itemComments;
  return {
    user: state.user,
    users: state.users,
    customers: state.customers,
    customerTags: state.customerTags,
    quoteTemplates: state.quoteTemplates,
    customerProjects: state.customerProjects,
    inboundEmails: state.inboundEmails,
    customerEmails: state.customerEmails,
    workspaceItems: persistableWorkspaceItems,
    itemComments: persistableItemComments,
    pricingItems: state.pricingItems,
    logisticsPayments: state.logisticsPayments,
    customerMessages: state.customerMessages,
    tasks: state.tasks,
    calendarEvents: state.calendarEvents,
    managementJournal: state.managementJournal,
    notifications: state.notifications,
    activityLogs: state.activityLogs,
    backupStatus: state.backupStatus,
    vapidPublicKey: state.vapidPublicKey,
  };
}

function persistStateSnapshot(state: CrmStoreState): void {
  const apiUrl = getConfiguredApiUrl();
  const token = getStoredToken();
  if (!apiUrl || !token) return;
  const snap = extractSnapshot(state);
  if (!snap) return;
  writeCachedSnapshot(apiUrl, token, snap, state.syncMeta);
}

export const useCrmStore = create<CrmStoreState>((set, get) => {
  const reconcileTempEntity = (
    entityKind: QueuedMutation['entityKind'],
    tempId: string,
    serverData: unknown,
  ) => {
    if (!entityKind || !tempId || !serverData || typeof serverData !== 'object') return;
    const obj = serverData as { id?: string };
    const realId = typeof obj.id === 'string' && obj.id ? obj.id : '';
    if (!realId || realId === tempId) return;

    set((s) => {
      switch (entityKind) {
        case 'customer': {
          const srv = serverData as Partial<Customer>;
          const remappedTabs = remapCustomerTabId(
            s.workspaceTabs,
            s.activeWorkspaceTabId,
            tempId,
            realId,
          );
          if (remappedTabs.changed) {
            savePersistedWorkspaceState(s.user?.id, remappedTabs.tabs, remappedTabs.activeTabId);
          }
          return {
            workspaceTabs: remappedTabs.tabs,
            activeWorkspaceTabId: remappedTabs.activeTabId,
            customers: s.customers.map((c) =>
              c.id === tempId
                ? {
                    ...c,
                    id: realId,
                    driveFolderId: srv.driveFolderId ?? c.driveFolderId,
                    driveFolderUrl: srv.driveFolderUrl ?? c.driveFolderUrl,
                    createdBy: srv.createdBy ?? c.createdBy,
                    createdAt: srv.createdAt ?? c.createdAt,
                  }
                : c,
            ),
            selectedCustomerId: s.selectedCustomerId === tempId ? realId : s.selectedCustomerId,
            customerProjects: s.customerProjects.map((p) =>
              p.customerId === tempId ? { ...p, customerId: realId } : p,
            ),
            customerEmails: s.customerEmails.map((em) =>
              em.customerId === tempId ? { ...em, customerId: realId } : em,
            ),
            workspaceItems: s.workspaceItems.map((w) =>
              w.customerId === tempId ? { ...w, customerId: realId } : w,
            ),
            itemComments: s.itemComments.map((c) =>
              c.customerId === tempId ? { ...c, customerId: realId } : c,
            ),
            pricingItems: s.pricingItems.map((p) =>
              p.customerId === tempId ? { ...p, customerId: realId } : p,
            ),
            logisticsPayments: s.logisticsPayments.map((l) =>
              l.customerId === tempId ? { ...l, customerId: realId } : l,
            ),
            customerMessages: s.customerMessages.map((m) =>
              m.customerId === tempId ? { ...m, customerId: realId } : m,
            ),
            tasks: s.tasks.map((t) =>
              t.customerId === tempId ? { ...t, customerId: realId } : t,
            ),
            calendarEvents: s.calendarEvents.map((e) =>
              e.customerId === tempId ? { ...e, customerId: realId } : e,
            ),
            activityLogs: s.activityLogs.map((a) =>
              a.customerId === tempId ? { ...a, customerId: realId } : a,
            ),
          };
        }
        case 'workspaceItem':
          return {
            workspaceItems: s.workspaceItems.map((w) =>
              w.id === tempId ? ({ ...w, ...(serverData as Partial<WorkspaceItem>), id: realId }) : w,
            ),
            itemComments: s.itemComments.map((c) =>
              c.itemId === tempId ? { ...c, itemId: realId } : c,
            ),
          };
        case 'itemComment':
          return {
            itemComments: s.itemComments.map((c) =>
              c.id === tempId ? ({ ...c, ...(serverData as Partial<ItemComment>), id: realId }) : c,
            ),
          };
        case 'pricingItem':
          return {
            pricingItems: s.pricingItems.map((p) =>
              p.id === tempId ? ({ ...p, ...(serverData as Partial<PricingItem>), id: realId }) : p,
            ),
          };
        case 'customerMessage': {
          const srvMsg = serverData as Partial<CustomerMessage>;
          return {
            customerMessages: s.customerMessages.map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    id: realId,
                    createdAt: srvMsg.createdAt ?? m.createdAt,
                  }
                : m,
            ),
          };
        }
        case 'task':
          return {
            tasks: s.tasks.map((t) =>
              t.id === tempId ? ({ ...t, ...(serverData as Partial<CustomerTask>), id: realId }) : t,
            ),
          };
        case 'calendarEvent':
          return {
            calendarEvents: s.calendarEvents.map((e) =>
              e.id === tempId ? ({ ...e, ...(serverData as Partial<CalendarEvent>), id: realId }) : e,
            ),
          };
        case 'journalEntry':
          return {
            managementJournal: s.managementJournal.map((j) =>
              j.id === tempId
                ? ({ ...j, ...(serverData as Partial<ManagementJournalEntry>), id: realId })
                : j,
            ),
          };
        default:
          return {};
      }
    });
    persistStateSnapshot(get());
  };

  const enqueueRemoteMutation = (
    action: string,
    payload: Record<string, unknown>,
    opts?: { tempId?: string; entityKind?: QueuedMutation['entityKind'] },
  ) => {
    const apiUrl = getConfiguredApiUrl();
    const token = getStoredToken();
    const scopeKey = computeScopeKey(apiUrl, token);
    if (!apiUrl || !scopeKey) return;

    const current = readMutationQueue(apiUrl, token);
    const entry: QueuedMutation = {
      id: secureUid('mut'),
      scopeKey,
      action,
      payload,
      tempId: opts?.tempId,
      entityKind: opts?.entityKind,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    const next = [...current, entry];
    writeMutationQueue(next);
    set({ pendingSyncCount: syncCount(next.length) });
    persistStateSnapshot(get());
    void get().flushPendingQueue();
  };

  const bootApiUrl = getConfiguredApiUrl();
  const bootToken = getStoredToken();
  const bootCache = bootApiUrl && bootToken ? readCachedSnapshot(bootApiUrl, bootToken) : null;
  const bootQueue = bootApiUrl && bootToken ? readMutationQueue(bootApiUrl, bootToken) : [];
  const bootCustomerIds = new Set((bootCache?.payload.customers ?? []).map((c) => c.id));
  const bootWorkspace = bootCache?.payload.user?.id
    ? loadPersistedWorkspaceState(bootCache.payload.user.id, bootCustomerIds)
    : createDefaultWorkspaceState();
  const bootSynced = isDesktopWorkspaceViewport()
    ? syncFromWorkspaceTab(bootWorkspace.tabs, bootWorkspace.activeTabId, 'dashboard')
    : {
        workspaceTabs: bootWorkspace.tabs,
        activeWorkspaceTabId: bootWorkspace.activeTabId,
        activeTab: 'dashboard' as ActiveTab,
        selectedCustomerId: null,
        customerViewMode: 'modal' as const,
        selectedCustomerTab: 'notes' as CustomerDetailTab,
      };

  return {
    initialized: Boolean(bootCache),
    loading: false,
    syncing: Boolean(bootCache),
    isOnline: initialOnline,
    pendingSyncCount: bootQueue.length,
    lastSyncedAt: bootCache?.cachedAt ?? '',
    syncMeta: bootCache?.syncMeta ?? null,
    darkMode: initialDark,
    sidebarCollapsed: loadSidebarCollapsed(),
    workspaceTabs: bootSynced.workspaceTabs,
    activeWorkspaceTabId: bootSynced.activeWorkspaceTabId,
    activeTab: bootSynced.activeTab,
    selectedCustomerId: bootSynced.selectedCustomerId,
    customerViewMode: bootSynced.customerViewMode,
    selectedCustomerTab: bootSynced.selectedCustomerTab,
    chatDrawerOpen: false,
    generalChatOpen: false,
    newCustomerModalOpen: false,
    notificationsDrawerOpen: false,
    quickSearchOpen: false,
    inboundInboxOpen: false,
    inboundSyncing: false,
    toasts: [],

    user: bootCache?.payload.user ?? null,
    users: bootCache?.payload.users ?? [],
    customers: bootCache?.payload.customers ?? [],
    customerTags:
      bootCache?.payload.customerTags && bootCache.payload.customerTags.length > 0
        ? bootCache.payload.customerTags
        : DEFAULT_CUSTOMER_TAGS,
    quoteTemplates: bootCache?.payload.quoteTemplates ?? [],
    customerProjects: bootCache?.payload.customerProjects ?? [],
    inboundEmails: bootCache?.payload.inboundEmails ?? [],
    customerEmails: bootCache?.payload.customerEmails ?? [],
    workspaceItems: bootCache?.payload.workspaceItems ?? [],
    itemComments: bootCache?.payload.itemComments ?? [],
    pricingItems: bootCache?.payload.pricingItems ?? [],
    logisticsPayments: bootCache?.payload.logisticsPayments ?? [],
    customerMessages: bootCache?.payload.customerMessages ?? [],
    tasks: bootCache?.payload.tasks ?? [],
    calendarEvents: bootCache?.payload.calendarEvents ?? [],
    managementJournal: bootCache?.payload.managementJournal ?? [],
    notifications: bootCache?.payload.notifications ?? [],
    activityLogs: bootCache?.payload.activityLogs ?? [],
    backupStatus: bootCache?.payload.backupStatus ?? EMPTY_BACKUP_STATUS,
    vapidPublicKey: bootCache?.payload.vapidPublicKey ?? '',

    pushToast: (kind, message, opts) => {
      const id = secureUid('tst');
      const duration = opts?.durationMs ?? (opts?.actionLabel ? 5500 : 3600);
      set((s) => ({
        toasts: [
          ...s.toasts.slice(-3),
          {
            id,
            kind,
            message,
            actionLabel: opts?.actionLabel,
            onAction: opts?.onAction,
          },
        ],
      }));
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, duration);
    },

    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    setOnlineStatus: (online) => {
      set({ isOnline: online });
      if (online && get().user && getConfiguredApiUrl()) {
        void get()
          .flushPendingQueue()
          .then(() => get().hydrate(true));
      }
    },

    toggleDarkMode: () =>
      set((s) => {
        const next = !s.darkMode;
        localStorage.setItem('fcrm_theme', next ? 'dark' : 'light');
        return { darkMode: next };
      }),

    toggleSidebarCollapsed: () =>
      set((s) => {
        const next = !s.sidebarCollapsed;
        saveSidebarCollapsed(next);
        return { sidebarCollapsed: next };
      }),

    setActiveTab: (tab) =>
      set((s) => {
        const next = upsertSectionWorkspaceTab(s.workspaceTabs, tab);
        savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
        return {
          workspaceTabs: next.tabs,
          activeWorkspaceTabId: next.activeTabId,
          activeTab: tab,
          selectedCustomerId: null,
          customerViewMode: 'modal',
          selectedCustomerTab: 'notes',
          chatDrawerOpen: false,
          generalChatOpen: false,
          inboundInboxOpen: false,
        };
      }),

    activateWorkspaceTab: (tabId) =>
      set((s) => {
        if (!s.workspaceTabs.some((t) => t.id === tabId)) return s;
        savePersistedWorkspaceState(s.user?.id, s.workspaceTabs, tabId);
        const synced = syncFromWorkspaceTab(s.workspaceTabs, tabId, s.activeTab);
        return {
          ...synced,
          chatDrawerOpen: false,
          generalChatOpen: false,
          notificationsDrawerOpen: false,
          quickSearchOpen: false,
          inboundInboxOpen: false,
        };
      }),

    closeWorkspaceTab: (tabId) =>
      set((s) => {
        const next = closeWorkspaceTabInList(s.workspaceTabs, s.activeWorkspaceTabId, tabId);
        savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
        const synced = syncFromWorkspaceTab(next.tabs, next.activeTabId, s.activeTab);
        const activeChanged = next.activeTabId !== s.activeWorkspaceTabId;
        return {
          ...synced,
          chatDrawerOpen: activeChanged ? false : s.chatDrawerOpen,
        };
      }),

    closeOtherWorkspaceTabs: (keepTabId) =>
      set((s) => {
        const next = closeOtherWorkspaceTabsInList(s.workspaceTabs, keepTabId);
        savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
        const synced = syncFromWorkspaceTab(next.tabs, next.activeTabId, s.activeTab);
        return {
          ...synced,
          chatDrawerOpen: next.activeTabId !== s.activeWorkspaceTabId ? false : s.chatDrawerOpen,
        };
      }),

    closeAllCustomerTabs: () =>
      set((s) => {
        const next = closeAllCustomerTabsInList(s.workspaceTabs, s.activeWorkspaceTabId);
        savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
        const synced = syncFromWorkspaceTab(next.tabs, next.activeTabId, s.activeTab);
        return {
          ...synced,
          chatDrawerOpen: next.activeTabId !== s.activeWorkspaceTabId ? false : s.chatDrawerOpen,
        };
      }),

    setCustomerWorkspaceSubTab: (customerId, subTab) =>
      set((s) => {
        const nextTabs = updateCustomerTabSubTab(s.workspaceTabs, customerId, subTab);
        savePersistedWorkspaceState(s.user?.id, nextTabs, s.activeWorkspaceTabId);
        const normalized = subTab === 'emails' ? 'timeline' : subTab;
        return {
          workspaceTabs: nextTabs,
          selectedCustomerTab: s.selectedCustomerId === customerId ? normalized : s.selectedCustomerTab,
        };
      }),

    openCustomer: (customerId, openChat = false, initialTab, viewMode) =>
      set((s) => {
        const safeInitialTab = initialTab === 'emails' ? 'timeline' : initialTab;
        const resolvedMode = viewMode ?? (isDesktopWorkspaceViewport() ? 'page' : 'modal');
        if (resolvedMode === 'page') {
          const next = upsertCustomerWorkspaceTab(s.workspaceTabs, customerId, safeInitialTab);
          savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
          return {
            activeTab: 'customers',
            workspaceTabs: next.tabs,
            activeWorkspaceTabId: next.activeTabId,
            selectedCustomerId: customerId,
            customerViewMode: 'page',
            selectedCustomerTab: next.customerTab,
            chatDrawerOpen: openChat,
            generalChatOpen: false,
            notificationsDrawerOpen: false,
            quickSearchOpen: false,
            inboundInboxOpen: false,
          };
        }
        return {
          activeTab: s.activeTab,
          selectedCustomerId: customerId,
          customerViewMode: 'modal',
          selectedCustomerTab: safeInitialTab ?? 'notes',
          chatDrawerOpen: openChat,
          generalChatOpen: false,
          notificationsDrawerOpen: false,
          quickSearchOpen: false,
        };
      }),

    expandCustomerToPage: () =>
      set((s) => {
        if (!s.selectedCustomerId) return s;
        const next = upsertCustomerWorkspaceTab(
          s.workspaceTabs,
          s.selectedCustomerId,
          s.selectedCustomerTab,
        );
        savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
        return {
          activeTab: 'customers',
          workspaceTabs: next.tabs,
          activeWorkspaceTabId: next.activeTabId,
          customerViewMode: 'page',
          selectedCustomerTab: next.customerTab,
        };
      }),

    closeCustomer: () =>
      set((s) => {
        if (s.customerViewMode === 'page' && s.selectedCustomerId) {
          const targetId = `customer:${s.selectedCustomerId}`;
          const next = closeWorkspaceTabInList(s.workspaceTabs, s.activeWorkspaceTabId, targetId);
          savePersistedWorkspaceState(s.user?.id, next.tabs, next.activeTabId);
          const synced = syncFromWorkspaceTab(next.tabs, next.activeTabId, s.activeTab);
          return {
            ...synced,
            chatDrawerOpen: false,
          };
        }
        return {
          selectedCustomerId: null,
          customerViewMode: 'modal',
          selectedCustomerTab: 'notes',
          chatDrawerOpen: false,
        };
      }),
    setChatDrawerOpen: (open) => set({ chatDrawerOpen: open }),
    setGeneralChatOpen: (open) =>
      set((s) => ({
        generalChatOpen: open,
        chatDrawerOpen: open ? false : s.chatDrawerOpen,
        notificationsDrawerOpen: open ? false : s.notificationsDrawerOpen,
        quickSearchOpen: open ? false : s.quickSearchOpen,
      })),
    setNewCustomerModalOpen: (open) =>
      set((s) => ({ newCustomerModalOpen: open ? canWrite(s.user) : false })),
    setNotificationsDrawerOpen: (open) => set({ notificationsDrawerOpen: open }),
    setQuickSearchOpen: (open) => set({ quickSearchOpen: open }),
    setInboundInboxOpen: () => set({ inboundInboxOpen: false }),

    flushPendingQueue: async () => {
      const apiUrl = getConfiguredApiUrl();
      const token = getStoredToken();
      if (!apiUrl || !token) {
        resetAsyncRuntimeState();
        set({ pendingSyncCount: 0 });
        return;
      }
      if (isFlushingQueue) return;

      const flushEpoch = sessionEpoch;
      let queue = readMutationQueue(apiUrl, token);
      set({ pendingSyncCount: syncCount(queue.length) });
      if (queue.length === 0) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        set({ isOnline: false });
        return;
      }

      isFlushingQueue = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      let hadServerRejection = false;

      try {
        while (true) {
          if (sessionEpoch !== flushEpoch || getStoredToken() !== token) return;
          queue = readMutationQueue(apiUrl, token);
          set({ pendingSyncCount: syncCount(queue.length) });
          if (queue.length === 0) break;

          const head = queue[0];
          try {
            const res = await crmApi.executeRemoteAction<unknown>(head.action, head.payload);
            if (sessionEpoch !== flushEpoch || getStoredToken() !== token) return;
            let remaining = readMutationQueue(apiUrl, token).filter((m) => m.id !== head.id);

            if (head.tempId && res && typeof res === 'object') {
              const realId = (res as { id?: string }).id;
              if (typeof realId === 'string' && realId && realId !== head.tempId) {
                reconcileTempEntity(head.entityKind, head.tempId, res);
                resolveTempIdWaiters(head.tempId, realId);
                remaining = remapTempIdInQueue(remaining, head.tempId, realId);
              }
            }

            writeMutationQueue(remaining);
            set({
              pendingSyncCount: syncCount(remaining.length),
              lastSyncedAt: new Date().toISOString(),
            });
          } catch (err) {
            if (sessionEpoch !== flushEpoch) return;
            if (!getStoredToken()) {
              // Session expired (401)
              resetAsyncRuntimeState('Сесията изтече.');
              clearMutationQueue();
              clearCachedSnapshot();
              set({ user: null, pendingSyncCount: 0, initialized: true });
              return;
            }

            if (isLikelyNetworkError(err)) {
              const updated = readMutationQueue(apiUrl, token).map((m) =>
                m.id === head.id
                  ? {
                      ...m,
                      attempts: m.attempts + 1,
                      lastError: err instanceof Error ? err.message : 'Грешка във връзката',
                    }
                  : m,
              );
              writeMutationQueue(updated);
              set({ pendingSyncCount: syncCount(updated.length) });
              const delayMs = Math.min(30000, 3000 * Math.pow(2, Math.min(head.attempts, 3)));
              retryTimer = setTimeout(() => {
                void get().flushPendingQueue();
              }, delayMs);
              return;
            }

            // Permanent validation / permission error from server: drop item and reconcile truth
            const errMessage =
              err instanceof Error ? err.message : 'Сървърът отхвърли промяната.';
            if (head.tempId) {
              rejectTempIdWaiters(head.tempId, errMessage);
            }
            const remaining = readMutationQueue(apiUrl, token).filter((m) => m.id !== head.id);
            writeMutationQueue(remaining);
            set({ pendingSyncCount: syncCount(remaining.length) });
            hadServerRejection = true;
            get().pushToast(
              'error',
              err instanceof Error
                ? `Промяната е отхвърлена: ${err.message}`
                : 'Сървърът отхвърли промяната, данните се обновяват.',
            );
          }
        }
      } finally {
        if (sessionEpoch === flushEpoch) {
          isFlushingQueue = false;
        }
      }

      if (sessionEpoch !== flushEpoch || getStoredToken() !== token) return;
      if (hadServerRejection) {
        await get().hydrate(true, true);
      } else {
        // Refresh version vector quietly after background writes settle
        await get().hydrate(true, false);
      }
    },

    hydrate: async (silent = false, forceFull = false) => {
      const token = getStoredToken();
      const apiUrl = getConfiguredApiUrl();

      if (!token) {
        resetAsyncRuntimeState();
        set({
          initialized: true,
          user: null,
          loading: false,
          syncing: false,
          syncMeta: null,
          pendingSyncCount: 0,
        });
        return;
      }

      // Instant startup hydration from session-scoped local snapshot (< 50 ms)
      if (apiUrl) {
        if (get().initialized && get().user && !forceFull) {
          silent = true;
        } else if (!get().initialized) {
          const cached = readCachedSnapshot(apiUrl, token);
          const queued = readMutationQueue(apiUrl, token);
          if (cached) {
            set({
              ...cached.payload,
              customerEmails: cached.payload.customerEmails ?? [],
              customerTags:
                cached.payload.customerTags && cached.payload.customerTags.length > 0
                  ? cached.payload.customerTags
                  : DEFAULT_CUSTOMER_TAGS,
              syncMeta: cached.syncMeta,
              pendingSyncCount: syncCount(queued.length),
              initialized: true,
              loading: false,
              syncing: true,
            });
            silent = true;
          }
        }
      }

      // If there are pending offline mutations in remote mode, flush them before polling to avoid overwriting optimistic state
      if (apiUrl && !forceFull) {
        const queued = readMutationQueue(apiUrl, token);
        if (queued.length > 0 && !isFlushingQueue) {
          set({ pendingSyncCount: syncCount(queued.length) });
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            void get().flushPendingQueue();
          }
          return;
        }
      }

      const hydrateEpoch = sessionEpoch;
      set(silent ? { syncing: true } : { loading: true });
      try {
        const currentMeta = forceFull ? null : get().syncMeta;
        const data = await crmApi.bootstrap(currentMeta);
        if (sessionEpoch !== hydrateEpoch || getStoredToken() !== token) return;

        const nextMeta: SyncMetadata | null =
          typeof data.version === 'number' && data.domainVersions && data.roleKey
            ? {
                version: data.version,
                domainVersions: data.domainVersions,
                roleKey: data.roleKey,
              }
            : get().syncMeta;

        if (data.unchanged) {
          set({
            user: data.user,
            syncMeta: nextMeta,
            initialized: true,
            loading: false,
            syncing: false,
            lastSyncedAt: new Date().toISOString(),
          });
          return;
        }

        if (data.partial) {
          set((s) => {
            const nextCustomers = data.customers ?? s.customers;
            const validCustomerIds = new Set(nextCustomers.map((c) => c.id));
            const pruned = data.customers
              ? pruneMissingCustomerTabs(s.workspaceTabs, s.activeWorkspaceTabId, validCustomerIds)
              : null;
            if (pruned?.changed) {
              savePersistedWorkspaceState(
                (data.user ?? s.user)?.id,
                pruned.tabs,
                pruned.activeTabId,
              );
            }
            const workspacePatch =
              pruned && pruned.changed
                ? isDesktopWorkspaceViewport()
                  ? syncFromWorkspaceTab(pruned.tabs, pruned.activeTabId, s.activeTab)
                  : {
                      workspaceTabs: pruned.tabs,
                      activeWorkspaceTabId: pruned.activeTabId,
                      selectedCustomerId:
                        s.selectedCustomerId && validCustomerIds.has(s.selectedCustomerId)
                          ? s.selectedCustomerId
                          : null,
                      customerViewMode:
                        s.selectedCustomerId && validCustomerIds.has(s.selectedCustomerId)
                          ? s.customerViewMode
                          : ('modal' as const),
                    }
                : {};
            return {
              ...workspacePatch,
              user: data.user ?? s.user,
              users: data.users ?? s.users,
              customers: nextCustomers,
              customerTags:
                data.customerTags && data.customerTags.length > 0
                  ? data.customerTags
                  : s.customerTags,
              quoteTemplates: data.quoteTemplates ?? s.quoteTemplates,
              customerProjects: data.customerProjects ?? s.customerProjects,
              inboundEmails: data.inboundEmails ?? s.inboundEmails,
              customerEmails: data.customerEmails ?? s.customerEmails,
              workspaceItems: data.workspaceItems ?? s.workspaceItems,
              itemComments: data.itemComments ?? s.itemComments,
              pricingItems: data.pricingItems ?? s.pricingItems,
              logisticsPayments: data.logisticsPayments ?? s.logisticsPayments,
              customerMessages: data.customerMessages ?? s.customerMessages,
              tasks: data.tasks ?? s.tasks,
              calendarEvents: data.calendarEvents ?? s.calendarEvents,
              managementJournal: data.managementJournal ?? s.managementJournal,
              notifications: data.notifications ?? s.notifications,
              activityLogs: data.activityLogs ?? s.activityLogs,
              backupStatus: data.backupStatus ?? s.backupStatus,
              vapidPublicKey: data.vapidPublicKey ?? s.vapidPublicKey,
              syncMeta: nextMeta,
              initialized: true,
              loading: false,
              syncing: false,
              lastSyncedAt: new Date().toISOString(),
            };
          });
        } else {
          const prevState = get();
          const nextCustomers = data.customers ?? [];
          const validCustomerIds = new Set(nextCustomers.map((c) => c.id));
          const userChanged = prevState.user?.id !== data.user.id;
          const loadedWorkspace = loadPersistedWorkspaceState(data.user.id, validCustomerIds);
          const nextTabsState = userChanged
            ? loadedWorkspace
            : pruneMissingCustomerTabs(
                prevState.workspaceTabs,
                prevState.activeWorkspaceTabId,
                validCustomerIds,
              );
          savePersistedWorkspaceState(data.user.id, nextTabsState.tabs, nextTabsState.activeTabId);
          const syncedWorkspace = isDesktopWorkspaceViewport()
            ? syncFromWorkspaceTab(
                nextTabsState.tabs,
                nextTabsState.activeTabId,
                userChanged ? 'dashboard' : prevState.activeTab,
              )
            : {
                workspaceTabs: nextTabsState.tabs,
                activeWorkspaceTabId: nextTabsState.activeTabId,
                activeTab: userChanged ? ('dashboard' as ActiveTab) : prevState.activeTab,
                selectedCustomerId:
                  !userChanged &&
                  prevState.selectedCustomerId &&
                  validCustomerIds.has(prevState.selectedCustomerId)
                    ? prevState.selectedCustomerId
                    : null,
                customerViewMode:
                  !userChanged &&
                  prevState.selectedCustomerId &&
                  validCustomerIds.has(prevState.selectedCustomerId)
                    ? prevState.customerViewMode
                    : ('modal' as const),
                selectedCustomerTab: userChanged
                  ? ('notes' as CustomerDetailTab)
                  : prevState.selectedCustomerTab,
              };
          set({
            ...syncedWorkspace,
            user: data.user,
            users: data.users ?? [],
            customers: nextCustomers,
            customerTags:
              data.customerTags && data.customerTags.length > 0
                ? data.customerTags
                : DEFAULT_CUSTOMER_TAGS,
            quoteTemplates: data.quoteTemplates ?? [],
            customerProjects: data.customerProjects ?? [],
            inboundEmails: data.inboundEmails ?? [],
            customerEmails: data.customerEmails ?? [],
            workspaceItems: data.workspaceItems ?? [],
            itemComments: data.itemComments ?? [],
            pricingItems: data.pricingItems ?? [],
            logisticsPayments: data.logisticsPayments ?? [],
            customerMessages: data.customerMessages ?? [],
            tasks: data.tasks ?? [],
            calendarEvents: data.calendarEvents ?? [],
            managementJournal: data.managementJournal ?? [],
            notifications: data.notifications ?? [],
            activityLogs: data.activityLogs ?? [],
            backupStatus: data.backupStatus ?? EMPTY_BACKUP_STATUS,
            vapidPublicKey: data.vapidPublicKey ?? '',
            syncMeta: nextMeta,
            initialized: true,
            loading: false,
            syncing: false,
            lastSyncedAt: new Date().toISOString(),
          });
        }

        persistStateSnapshot(get());
      } catch (err) {
        if (!getStoredToken()) {
          resetAsyncRuntimeState('Сесията изтече.');
          set({
            initialized: true,
            user: null,
            loading: false,
            syncing: false,
            syncMeta: null,
            pendingSyncCount: 0,
          });
          return;
        }
        set({ initialized: true, loading: false, syncing: false });
        if (!silent) {
          get().pushToast('error', err instanceof Error ? err.message : 'Данните не можаха да бъдат заредени.');
        }
      }
    },

    setupLocalAdmin: async (input) => {
      resetAsyncRuntimeState();
      set({ loading: true });
      try {
        await crmApi.setupLocalSuperAdmin(input);
        await get().hydrate(false, true);
        get().pushToast('success', 'Вашият акаунт на Супер Администратор е създаден. Добре дошли!');
      } catch (err) {
        set({ loading: false });
        throw err;
      }
    },

    login: async (username, password) => {
      resetAsyncRuntimeState();
      set({ loading: true });
      try {
        await crmApi.login(username, password);
        await get().hydrate(false, true);
        get().pushToast('success', 'Влязохте успешно във F CRM.');
      } catch (err) {
        set({ loading: false });
        throw err;
      }
    },

    logout: async () => {
      resetAsyncRuntimeState();
      await crmApi.logout();
      resetAsyncRuntimeState();
      clearCachedSnapshot();
      clearMutationQueue();
      set({
        user: null,
        users: [],
        customers: [],
        customerTags: DEFAULT_CUSTOMER_TAGS,
        quoteTemplates: [],
        customerProjects: [],
        inboundEmails: [],
        customerEmails: [],
        workspaceItems: [],
        itemComments: [],
        pricingItems: [],
        logisticsPayments: [],
        customerMessages: [],
        tasks: [],
        calendarEvents: [],
        managementJournal: [],
        notifications: [],
        activityLogs: [],
        syncMeta: null,
        pendingSyncCount: 0,
        workspaceTabs: [makeSectionTab('dashboard')],
        activeWorkspaceTabId: DASHBOARD_TAB_ID,
        selectedCustomerId: null,
        customerViewMode: 'modal',
        chatDrawerOpen: false,
        generalChatOpen: false,
        quickSearchOpen: false,
        inboundInboxOpen: false,
        activeTab: 'dashboard',
      });
    },

    changePassword: async (currentPassword, newPassword) => {
      await crmApi.changePassword(currentPassword, newPassword);
      get().pushToast('success', 'Паролата ви е обновена. Сесиите на другите устройства са затворени.');
    },

    createUser: async (input) => {
      const created = await crmApi.createUser(input);
      set((s) => ({ users: [...s.users.filter((u) => u.id !== created.id), created] }));
      persistStateSnapshot(get());
      get().pushToast('success', `${input.fullName} е добавен като член на екипа.`);
      return created;
    },

    updateUser: async (input) => {
      const updated = await crmApi.updateUser(input);
      set((s) => ({
        users: s.users.map((u) => (u.id === updated.id ? updated : u)),
        user: s.user?.id === updated.id ? updated : s.user,
      }));
      persistStateSnapshot(get());
      get().pushToast('success', 'Данните на потребителя са обновени.');
    },

    updateOwnProfile: async (input) => {
      const updated = await crmApi.updateOwnProfile(input);
      set((s) => ({
        users: s.users.map((u) => (u.id === updated.id ? updated : u)),
        user: s.user?.id === updated.id ? updated : s.user,
      }));
      persistStateSnapshot(get());
      get().pushToast('success', 'Данните на акаунта ви са обновени.');
      return updated;
    },

    resetUserPassword: async (id, newPassword) => {
      await crmApi.resetUserPassword(id, newPassword);
      get().pushToast('success', 'Паролата на потребителя е нулирана.');
    },

    createCustomer: async (input) => {
      if (getConfiguredApiUrl()) {
        const actor = get().user;
        const now = new Date().toISOString();
        const tempId = secureUid('tmp_cus');
        const optimistic: Customer = {
          ...input,
          cardColor: input.cardColor ?? 'default',
          pinned: Boolean(input.pinned),
          pinnedAt: input.pinned ? now : '',
          id: tempId,
          driveFolderId: '',
          driveFolderUrl: '',
          createdBy: actor?.id ?? '',
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({
          customers: [optimistic, ...s.customers.filter((c) => c.id !== tempId)],
        }));
        get().pushToast('success', `${optimistic.companyName} е добавен — запазва се във фонов режим.`);
        enqueueRemoteMutation(
          'createCustomer',
          input as unknown as Record<string, unknown>,
          { tempId, entityKind: 'customer' },
        );
        return optimistic;
      }

      const created = await crmApi.createCustomer(input);
      set((s) => ({
        customers: [created, ...s.customers.filter((c) => c.id !== created.id)],
      }));
      persistStateSnapshot(get());
      get().pushToast('success', `${created.companyName} е добавен и екипът е уведомен.`);
      return created;
    },

    updateCustomer: async (id, input) => {
      const now = new Date().toISOString();
      set((s) => ({
        customers: s.customers.map((c) => (c.id === id ? { ...c, ...input, updatedAt: now } : c)),
      }));
      get().pushToast('success', 'Профилът на клиента е обновен.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('updateCustomer', { id, ...input });
      } else {
        await crmApi.updateCustomer(id, input);
        await get().hydrate(true);
      }
    },

    updateCustomerStage: async (id, stage, rejectionReason = '', opts) => {
      triggerHaptic('success');
      const prevCustomer = get().customers.find((c) => c.id === id);
      const prevStage = prevCustomer?.stage;
      const prevReason = prevCustomer?.rejectionReason ?? '';
      const prevIncludesInstallation = prevCustomer?.includesInstallation ?? false;
      const companyName = prevCustomer?.companyName ?? 'Клиент';
      const now = new Date().toISOString();
      const stageLabel = getStageDef(stage).label;
      const autoEnabledInstallation =
        typeof opts?.restoreIncludesInstallation !== 'boolean' &&
        stage === 'in_installation' &&
        Boolean(prevCustomer) &&
        !prevIncludesInstallation;
      const nextIncludesInstallation =
        typeof opts?.restoreIncludesInstallation === 'boolean'
          ? opts.restoreIncludesInstallation
          : stage === 'in_installation'
            ? true
            : prevIncludesInstallation;
      const shouldSyncInstallation =
        Boolean(prevCustomer) && prevIncludesInstallation !== nextIncludesInstallation;

      set((s) => ({
        customers: s.customers.map((c) =>
          c.id === id
            ? {
                ...c,
                stage,
                rejectionReason,
                includesInstallation:
                  typeof opts?.restoreIncludesInstallation === 'boolean'
                    ? opts.restoreIncludesInstallation
                    : stage === 'in_installation'
                      ? true
                      : c.includesInstallation,
                updatedAt: now,
              }
            : c,
        ),
      }));

      if (!opts?.skipUndo && prevStage && (prevStage !== stage || prevReason !== rejectionReason)) {
        get().pushToast('success', `${companyName} → ${stageLabel}`, {
          actionLabel: 'Отмени',
          durationMs: 5500,
          onAction: () => {
            void get().updateCustomerStage(id, prevStage, prevReason, {
              skipUndo: true,
              ...(autoEnabledInstallation
                ? { restoreIncludesInstallation: prevIncludesInstallation }
                : {}),
            });
          },
        });
      } else if (opts?.skipUndo) {
        get().pushToast('info', `Етапът на ${companyName} беше възстановен (${stageLabel}).`);
      } else {
        get().pushToast('success', `${companyName} → ${stageLabel}`);
      }

      if (
        opts?.suggestFollowUpToast &&
        !opts?.skipUndo &&
        stage === 'quote_sent' &&
        prevStage !== 'quote_sent'
      ) {
        const assignee = prevCustomer?.assignedTo || get().user?.id || '';
        get().pushToast('info', `${companyName}: да се добави ли проследяване на офертата след 3 дни?`, {
          actionLabel: '+ Добави проследяване',
          durationMs: 7000,
          onAction: () => {
            void get().saveTask({
              customerId: id,
              title: `Проследяване на оферта — ${companyName}`,
              notes: 'Проверка за обратна връзка от клиента на 3-тия ден след изпращането на офертата.',
              dueAt: buildFollowUpDueDate(new Date(), 3),
              assignedTo: assignee,
              notifyUsers: assignee ? [assignee] : [],
            });
          },
        });
      }

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('updateCustomerStage', { id, stage, rejectionReason });
        if (shouldSyncInstallation && prevCustomer) {
          enqueueRemoteMutation('updateCustomer', {
            id,
            companyName: prevCustomer.companyName,
            contactName: prevCustomer.contactName,
            phone: prevCustomer.phone,
            email: prevCustomer.email,
            country: prevCustomer.country,
            city: prevCustomer.city,
            address: prevCustomer.address,
            productGroup: prevCustomer.productGroup,
            includesInstallation: nextIncludesInstallation,
            assignedTo: prevCustomer.assignedTo,
          });
        }
      } else {
        if (shouldSyncInstallation) {
          await crmApi.updateCustomer(id, { includesInstallation: nextIncludesInstallation });
        }
        await crmApi.updateCustomerStage(id, stage, rejectionReason);
        await get().hydrate(true);
      }
    },

    updateCustomerTags: async (id, tags) => {
      const cleanTags = [...new Set(tags.map((t) => t.trim()).filter(Boolean))].slice(0, 12);
      const now = new Date().toISOString();
      set((s) => ({
        customers: s.customers.map((c) =>
          c.id === id ? { ...c, tags: cleanTags, updatedAt: now } : c,
        ),
      }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('updateCustomerTags', { id, tags: cleanTags });
      } else {
        await crmApi.updateCustomerTags(id, cleanTags);
        await get().hydrate(true);
      }
    },

    updateCustomerCardColor: async (id, cardColor) => {
      triggerHaptic('light');
      const now = new Date().toISOString();
      set((s) => ({
        customers: s.customers.map((c) =>
          c.id === id ? { ...c, cardColor, updatedAt: now } : c,
        ),
      }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('updateCustomerCardStyle', { id, cardColor });
      } else {
        await crmApi.updateCustomerCardStyle(id, { cardColor });
        await get().hydrate(true);
      }
    },

    toggleCustomerPin: async (id, pinned) => {
      triggerHaptic('light');
      const target = get().customers.find((c) => c.id === id);
      if (!target) return;
      const nextPinned = typeof pinned === 'boolean' ? pinned : !target.pinned;
      const now = new Date().toISOString();
      set((s) => ({
        customers: s.customers.map((c) =>
          c.id === id
            ? {
                ...c,
                pinned: nextPinned,
                pinnedAt: nextPinned ? now : '',
                updatedAt: now,
              }
            : c,
        ),
      }));
      get().pushToast(
        'success',
        nextPinned
          ? `${target.companyName} е закачен най-отгоре.`
          : `Закачването на ${target.companyName} е премахнато.`,
      );

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('updateCustomerCardStyle', { id, pinned: nextPinned });
      } else {
        await crmApi.updateCustomerCardStyle(id, { pinned: nextPinned });
        await get().hydrate(true);
      }
    },

    createCustomerTag: async (label, color) => {
      const cleanLabel = label.trim().slice(0, 32);
      if (!cleanLabel) return null;
      const existing = get().customerTags.find(
        (t) => t.label.toLocaleLowerCase('bg-BG') === cleanLabel.toLocaleLowerCase('bg-BG'),
      );
      if (existing) return existing;
      if (get().customerTags.length >= 40) {
        get().pushToast('error', 'Могат да бъдат дефинирани най-много 40 различни етикета.');
        return null;
      }
      const created: CustomerTag = {
        id: secureUid('tag'),
        label: cleanLabel,
        color,
      };
      const nextCatalog = [...get().customerTags, created];
      set({ customerTags: nextCatalog });
      get().pushToast('success', `Етикетът „${created.label}“ е добавен.`);

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('saveCustomerTagCatalog', { tags: nextCatalog });
      } else {
        await crmApi.saveCustomerTagCatalog(nextCatalog);
        await get().hydrate(true);
      }
      return created;
    },

    deleteCustomerTag: async (tagId) => {
      const current = get().customerTags;
      if (current.length <= 1) {
        get().pushToast('info', 'Поне 1 етикет трябва да остане в списъка.');
        return;
      }
      const nextCatalog = current.filter((t) => t.id !== tagId);
      set((s) => ({
        customerTags: nextCatalog,
        customers: s.customers.map((c) =>
          (c.tags ?? []).includes(tagId)
            ? { ...c, tags: (c.tags ?? []).filter((id) => id !== tagId) }
            : c,
        ),
      }));
      get().pushToast('info', 'Етикетът е изтрит.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('saveCustomerTagCatalog', { tags: nextCatalog });
      } else {
        await crmApi.saveCustomerTagCatalog(nextCatalog);
        await get().hydrate(true);
      }
    },

    deleteCustomer: async (id) => {
      const removedWorkspaceIds = get()
        .workspaceItems.filter((w) => w.customerId === id)
        .map((w) => w.id);
      for (const wid of removedWorkspaceIds) {
        void deleteLocalFileBlob(wid);
      }
      set((s) => {
        const nextTabs = closeWorkspaceTabInList(
          s.workspaceTabs,
          s.activeWorkspaceTabId,
          `customer:${id}`,
        );
        const tabRemoved = nextTabs.tabs.length !== s.workspaceTabs.length;
        if (tabRemoved) {
          savePersistedWorkspaceState(s.user?.id, nextTabs.tabs, nextTabs.activeTabId);
        }
        const syncedDelete =
          tabRemoved && s.selectedCustomerId === id && s.customerViewMode === 'page'
            ? syncFromWorkspaceTab(nextTabs.tabs, nextTabs.activeTabId, s.activeTab)
            : {
                workspaceTabs: nextTabs.tabs,
                activeWorkspaceTabId: nextTabs.activeTabId,
                selectedCustomerId: s.selectedCustomerId === id ? null : s.selectedCustomerId,
                customerViewMode: s.selectedCustomerId === id ? ('modal' as const) : s.customerViewMode,
              };
        return {
          ...syncedDelete,
          customers: s.customers.filter((c) => c.id !== id),
          customerProjects: s.customerProjects.filter((p) => p.customerId !== id),
          inboundEmails: s.inboundEmails.map((e) =>
            e.matchedCustomerId === id ? { ...e, matchedCustomerId: '' } : e,
          ),
          customerEmails: s.customerEmails.filter((em) => em.customerId !== id),
          workspaceItems: s.workspaceItems.filter((w) => w.customerId !== id),
          itemComments: s.itemComments.filter((c) => c.customerId !== id),
          pricingItems: s.pricingItems.filter((p) => p.customerId !== id),
          logisticsPayments: s.logisticsPayments.filter((l) => l.customerId !== id),
          customerMessages: s.customerMessages.filter((m) => m.customerId !== id),
          tasks: s.tasks.filter((t) => t.customerId !== id),
          calendarEvents: s.calendarEvents.filter((e) => e.customerId !== id),
          activityLogs: s.activityLogs.filter((a) => a.customerId !== id),
          notifications: s.notifications.filter((n) => !isCustomerNotificationLink(n.linkPath, id)),
        };
      });
      get().pushToast('info', 'Клиентът и свързаните с него записи са изтрити.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deleteCustomer', { id });
      } else {
        await crmApi.deleteCustomer(id);
        await get().hydrate(true);
      }
    },

    saveWorkspaceItem: async (input) => {
      const actor = get().user;
      const now = new Date().toISOString();
      const existing = input.id ? get().workspaceItems.find((w) => w.id === input.id) : undefined;
      const tempId = existing?.id ?? secureUid('tmp_wrk');
      const optimistic: WorkspaceItem = {
        ...input,
        id: tempId,
        createdBy: existing?.createdBy ?? actor?.id ?? '',
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      set((s) => ({
        workspaceItems: [optimistic, ...s.workspaceItems.filter((w) => w.id !== tempId)],
      }));
      get().pushToast('success', 'Картата в работното пространство е запазена.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'saveWorkspaceItem',
          { ...input, id: existing ? existing.id : undefined } as unknown as Record<string, unknown>,
          existing ? undefined : { tempId, entityKind: 'workspaceItem' },
        );
      } else {
        await crmApi.saveWorkspaceItem(input);
        await get().hydrate(true);
      }
    },

    uploadWorkspaceFile: async (input) => {
      if (getConfiguredApiUrl() && input.awaitRemote) {
        const realCustomerId = await resolveCustomerIdForUpload(input.customerId);
        const created = await crmApi.uploadWorkspaceFile({
          ...input,
          customerId: realCustomerId,
        });
        set((s) => ({
          workspaceItems: [
            {
              ...created,
              previewDataUrl: created.previewDataUrl ?? input.previewDataUrl,
            },
            ...s.workspaceItems.filter((w) => w.id !== created.id),
          ],
        }));
        persistStateSnapshot(get());
        return created;
      }

      if (getConfiguredApiUrl()) {
        const actor = get().user;
        const uploadEpoch = sessionEpoch;
        const uploadToken = getStoredToken();
        const uploadUserId = actor?.id ?? '';
        const isSameSession = () =>
          sessionEpoch === uploadEpoch &&
          Boolean(uploadToken) &&
          getStoredToken() === uploadToken &&
          (get().user?.id ?? '') === uploadUserId;

        const now = new Date().toISOString();
        const tempId = secureUid('tmp_wrk');
        const optimistic: WorkspaceItem = {
          id: tempId,
          customerId: input.customerId,
          bucket: input.bucket,
          title: input.title,
          content: input.content,
          color: input.color,
          pinned: input.pinned,
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSize: input.fileSize,
          driveFileId: '',
          driveUrl: '',
          previewDataUrl: input.previewDataUrl,
          versionLabel: input.versionLabel ?? '',
          createdBy: uploadUserId,
          createdAt: now,
          updatedAt: now,
        };
        pendingUploadTempIds.add(tempId);
        set((s) => ({
          workspaceItems: [optimistic, ...s.workspaceItems.filter((w) => w.id !== tempId)],
        }));
        get().pushToast('success', `${input.fileName} е добавен — качва се във фонов режим.`);

        bgUploadCount += 1;
        const apiUrlAtStart = getConfiguredApiUrl();
        const startQueueLen =
          apiUrlAtStart && uploadToken ? readMutationQueue(apiUrlAtStart, uploadToken).length : 0;
        set({ pendingSyncCount: syncCount(startQueueLen) });

        void (async () => {
          try {
            const realCustomerId = await resolveCustomerIdForUpload(input.customerId);
            if (!isSameSession()) return;
            const created = await crmApi.uploadWorkspaceFile({
              ...input,
              customerId: realCustomerId,
            });
            if (!isSameSession()) return;
            pendingUploadTempIds.delete(tempId);
            set((s) => ({
              workspaceItems: s.workspaceItems.map((w) =>
                w.id === tempId
                  ? {
                      ...created,
                      previewDataUrl: created.previewDataUrl ?? w.previewDataUrl,
                    }
                  : w,
              ),
              itemComments: s.itemComments.map((c) =>
                c.itemId === tempId ? { ...c, itemId: created.id } : c,
              ),
            }));
            persistStateSnapshot(get());
          } catch (err) {
            pendingUploadTempIds.delete(tempId);
            if (!isSameSession()) return;
            set((s) => ({
              workspaceItems: s.workspaceItems.filter((w) => w.id !== tempId),
            }));
            persistStateSnapshot(get());
            get().pushToast(
              'error',
              err instanceof Error
                ? `${input.fileName} не можа да се качи: ${err.message}`
                : `${input.fileName} не можа да се качи във фонов режим.`,
            );
          } finally {
            pendingUploadTempIds.delete(tempId);
            if (sessionEpoch === uploadEpoch) {
              bgUploadCount = Math.max(0, bgUploadCount - 1);
              const apiUrl = getConfiguredApiUrl();
              const token = getStoredToken();
              const remaining = apiUrl && token ? readMutationQueue(apiUrl, token).length : 0;
              set({ pendingSyncCount: syncCount(remaining) });
            }
          }
        })();
        return optimistic;
      }

      const created = await crmApi.uploadWorkspaceFile(input);
      set((s) => ({
        workspaceItems: [created, ...s.workspaceItems.filter((w) => w.id !== created.id)],
      }));
      persistStateSnapshot(get());
      get().pushToast('success', `${input.fileName} е добавен в работното пространство.`);
      return created;
    },

    deleteWorkspaceItem: async (id) => {
      set((s) => ({
        workspaceItems: s.workspaceItems.filter((w) => w.id !== id),
        itemComments: s.itemComments.filter((c) => c.itemId !== id),
      }));
      get().pushToast('info', 'Картата е премахната.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deleteWorkspaceItem', { id });
      } else {
        await crmApi.deleteWorkspaceItem(id);
        await get().hydrate(true);
      }
    },

    addItemComment: async (itemId, customerId, body) => {
      const actor = get().user;
      const tempId = secureUid('tmp_cmt');
      const optimistic: ItemComment = {
        id: tempId,
        itemId,
        customerId,
        authorId: actor?.id ?? '',
        body: body.trim(),
        createdAt: new Date().toISOString(),
      };
      set((s) => ({ itemComments: [...s.itemComments, optimistic] }));
      get().pushToast('success', 'Коментарът е добавен.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'addItemComment',
          { itemId, customerId, body },
          { tempId, entityKind: 'itemComment' },
        );
      } else {
        await crmApi.addItemComment(itemId, customerId, body);
        await get().hydrate(true);
      }
    },

    deleteItemComment: async (id) => {
      set((s) => ({ itemComments: s.itemComments.filter((c) => c.id !== id) }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deleteItemComment', { id });
      } else {
        await crmApi.deleteItemComment(id);
        await get().hydrate(true);
      }
    },

    savePricingItem: async (input) => {
      const now = new Date().toISOString();
      const existing = input.id ? get().pricingItems.find((p) => p.id === input.id) : undefined;
      const tempId = existing?.id ?? secureUid('tmp_prc');
      const optimistic: PricingItem = {
        ...input,
        id: tempId,
        updatedAt: now,
      };
      set((s) => ({
        pricingItems: [...s.pricingItems.filter((p) => p.id !== tempId), optimistic],
      }));
      get().pushToast('success', 'Ценовата позиция е запазена.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'savePricingItem',
          { ...input, id: existing ? existing.id : undefined } as unknown as Record<string, unknown>,
          existing ? undefined : { tempId, entityKind: 'pricingItem' },
        );
      } else {
        await crmApi.savePricingItem(input);
        await get().hydrate(true);
      }
    },

    deletePricingItem: async (id) => {
      set((s) => ({ pricingItems: s.pricingItems.filter((p) => p.id !== id) }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deletePricingItem', { id });
      } else {
        await crmApi.deletePricingItem(id);
        await get().hydrate(true);
      }
    },

    saveLogisticsPayment: async (input) => {
      const now = new Date().toISOString();
      const record: LogisticsPayment = {
        ...input,
        id: input.id || `log_${input.customerId}`,
        updatedAt: now,
      };
      set((s) => ({
        logisticsPayments: [
          ...s.logisticsPayments.filter((l) => l.customerId !== input.customerId),
          record,
        ],
      }));
      get().pushToast('success', 'Планът за логистика и плащане е обновен.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'saveLogisticsPayment',
          input as unknown as Record<string, unknown>,
        );
      } else {
        await crmApi.saveLogisticsPayment(input);
        await get().hydrate(true);
      }
    },

    sendCustomerMessage: async (customerId, body, mentions) => {
      const actor = get().user;
      const tempId = secureUid('tmp_msg');
      const optimistic: CustomerMessage = {
        id: tempId,
        customerId,
        authorId: actor?.id ?? '',
        body: body.trim(),
        mentions,
        readBy: actor ? [actor.id] : [],
        reactions: {},
        pinned: false,
        pinnedAt: '',
        pinnedBy: '',
        createdAt: new Date().toISOString(),
      };
      set((s) => ({ customerMessages: [...s.customerMessages, optimistic] }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'sendCustomerMessage',
          { customerId, body, mentions },
          { tempId, entityKind: 'customerMessage' },
        );
      } else {
        await crmApi.sendCustomerMessage(customerId, body, mentions);
        await get().hydrate(true);
      }
    },

    toggleCustomerMessagePin: async (messageId, pinned) => {
      triggerHaptic('light');
      const actorId = get().user?.id ?? '';
      const target = get().customerMessages.find((m) => m.id === messageId);
      if (!target) return;
      const nextPinned = typeof pinned === 'boolean' ? pinned : !target.pinned;
      const now = new Date().toISOString();
      set((s) => ({
        customerMessages: s.customerMessages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                pinned: nextPinned,
                pinnedAt: nextPinned ? now : '',
                pinnedBy: nextPinned ? actorId : '',
              }
            : m,
        ),
      }));
      get().pushToast(
        'info',
        nextPinned ? 'Съобщението е закачено най-отгоре в чата.' : 'Закачването на съобщението е премахнато.',
      );

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('toggleCustomerMessagePin', {
          id: messageId,
          pinned: nextPinned,
        });
      } else {
        await crmApi.toggleCustomerMessagePin(messageId, nextPinned);
        await get().hydrate(true);
      }
    },

    toggleCustomerMessageReaction: async (messageId, emoji) => {
      triggerHaptic('light');
      const actorId = get().user?.id;
      if (!actorId) return;
      const target = get().customerMessages.find((m) => m.id === messageId);
      if (!target) return;
      const existingUsers = target.reactions?.[emoji] ?? [];
      const active = !existingUsers.includes(actorId);
      const nextReactions: Record<string, string[]> = { ...(target.reactions ?? {}) };
      if (active) {
        nextReactions[emoji] = [...existingUsers, actorId];
      } else {
        const filteredUsers = existingUsers.filter((uid) => uid !== actorId);
        if (filteredUsers.length > 0) {
          nextReactions[emoji] = filteredUsers;
        } else {
          delete nextReactions[emoji];
        }
      }

      set((s) => ({
        customerMessages: s.customerMessages.map((m) =>
          m.id === messageId ? { ...m, reactions: nextReactions } : m,
        ),
      }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('toggleCustomerMessageReaction', {
          id: messageId,
          emoji,
          active,
        });
      } else {
        await crmApi.toggleCustomerMessageReaction(messageId, emoji, active);
        await get().hydrate(true);
      }
    },

    markCustomerMessagesRead: async (customerId) => {
      const actorId = get().user?.id;
      if (!actorId) return;
      const hasUnread = get().customerMessages.some(
        (m) => m.customerId === customerId && !m.readBy.includes(actorId),
      );
      if (!hasUnread) return;

      set((s) => ({
        customerMessages: s.customerMessages.map((m) =>
          m.customerId === customerId && !m.readBy.includes(actorId)
            ? { ...m, readBy: [...m.readBy, actorId] }
            : m,
        ),
      }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('markCustomerMessagesRead', { customerId });
      } else {
        await crmApi.markCustomerMessagesRead(customerId);
        await get().hydrate(true);
      }
    },

    saveTask: async (input) => {
      const actorId = get().user?.id ?? '';
      const now = new Date().toISOString();
      const existing = input.id ? get().tasks.find((t) => t.id === input.id) : undefined;
      const tempId = existing?.id ?? secureUid('tmp_tsk');
      const assignedTo = input.assignedTo || actorId;
      const optimistic: CustomerTask = {
        id: tempId,
        customerId: input.customerId || '',
        title: input.title.trim(),
        notes: input.notes,
        dueAt: input.dueAt,
        assignedTo,
        notifyUsers: input.notifyUsers.length > 0 ? input.notifyUsers : [assignedTo],
        completed: input.completed ?? existing?.completed ?? false,
        completedAt: existing?.completedAt ?? '',
        createdBy: existing?.createdBy ?? actorId,
        createdAt: existing?.createdAt ?? now,
      };
      set((s) => ({ tasks: [optimistic, ...s.tasks.filter((t) => t.id !== tempId)] }));

      const assignedOther = Boolean(input.assignedTo && actorId && input.assignedTo !== actorId);
      get().pushToast(
        'success',
        assignedOther ? 'Задачата е възложена и членът на екипа е уведомен.' : 'Задачата е запазена.',
      );

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'saveTask',
          { ...input, id: existing ? existing.id : undefined } as unknown as Record<string, unknown>,
          existing ? undefined : { tempId, entityKind: 'task' },
        );
      } else {
        await crmApi.saveTask(input);
        await get().hydrate(true);
      }
    },

    toggleTask: async (id, completed) => {
      triggerHaptic(completed ? 'success' : 'light');
      const completedAt = completed ? new Date().toISOString() : '';
      set((s) => ({
        tasks: s.tasks.map((t) => (t.id === id ? { ...t, completed, completedAt } : t)),
      }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('toggleTask', { id, completed });
      } else {
        await crmApi.toggleTask(id, completed);
        await get().hydrate(true);
      }
    },

    deleteTask: async (id) => {
      set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deleteTask', { id });
      } else {
        await crmApi.deleteTask(id);
        await get().hydrate(true);
      }
    },

    saveCalendarEvent: async (input) => {
      const actorId = get().user?.id ?? '';
      const now = new Date().toISOString();
      const existing = input.id ? get().calendarEvents.find((e) => e.id === input.id) : undefined;
      const tempId = existing?.id ?? secureUid('tmp_cal');
      const optimistic: CalendarEvent = {
        ...input,
        id: tempId,
        createdBy: existing?.createdBy ?? actorId,
        createdAt: existing?.createdAt ?? now,
      };
      set((s) => ({
        calendarEvents: [optimistic, ...s.calendarEvents.filter((e) => e.id !== tempId)],
      }));
      get().pushToast('success', 'Събитието в календара е запазено и избраните хора са уведомени.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'saveCalendarEvent',
          { ...input, id: existing ? existing.id : undefined } as unknown as Record<string, unknown>,
          existing ? undefined : { tempId, entityKind: 'calendarEvent' },
        );
      } else {
        await crmApi.saveCalendarEvent(input);
        await get().hydrate(true);
      }
    },

    deleteCalendarEvent: async (id) => {
      set((s) => ({ calendarEvents: s.calendarEvents.filter((e) => e.id !== id) }));
      get().pushToast('info', 'Събитието в календара е изтрито.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deleteCalendarEvent', { id });
      } else {
        await crmApi.deleteCalendarEvent(id);
        await get().hydrate(true);
      }
    },

    saveJournalEntry: async (input) => {
      const actorId = get().user?.id ?? '';
      const now = new Date().toISOString();
      const existing = input.id
        ? get().managementJournal.find((j) => j.id === input.id)
        : undefined;
      const tempId = existing?.id ?? secureUid('tmp_jrn');
      const optimistic: ManagementJournalEntry = {
        ...input,
        id: tempId,
        createdBy: existing?.createdBy ?? actorId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      set((s) => ({
        managementJournal: [optimistic, ...s.managementJournal.filter((j) => j.id !== tempId)],
      }));
      get().pushToast('success', 'Записът в дневника на управлението е запазен.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation(
          'saveJournalEntry',
          { ...input, id: existing ? existing.id : undefined } as unknown as Record<string, unknown>,
          existing ? undefined : { tempId, entityKind: 'journalEntry' },
        );
      } else {
        await crmApi.saveJournalEntry(input);
        await get().hydrate(true);
      }
    },

    deleteJournalEntry: async (id) => {
      set((s) => ({ managementJournal: s.managementJournal.filter((j) => j.id !== id) }));
      get().pushToast('info', 'Записът в дневника е изтрит.');

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('deleteJournalEntry', { id });
      } else {
        await crmApi.deleteJournalEntry(id);
        await get().hydrate(true);
      }
    },

    markNotificationsRead: async (ids) => {
      const actorId = get().user?.id;
      if (!actorId) return;
      set((s) => ({
        notifications: s.notifications.map((n) => {
          if (n.recipientUserId !== actorId) return n;
          if (!ids || ids.includes(n.id)) return { ...n, read: true };
          return n;
        }),
      }));

      if (getConfiguredApiUrl()) {
        enqueueRemoteMutation('markNotificationsRead', { ids });
      } else {
        await crmApi.markNotificationsRead(ids);
        await get().hydrate(true);
      }
    },

    importCustomersBatch: async (customers) => {
      const res = await crmApi.importCustomersBatch(customers);
      await get().hydrate(true, true);
      get().pushToast('success', `Импортирани са ${res.addedCount} нови клиенти.`);
      return res;
    },

    triggerBackupNow: async () => {
      const status = await crmApi.triggerBackupNow();
      set({ backupStatus: status });
      persistStateSnapshot(get());
      get().pushToast('success', 'Архивирането завърши успешно.');
      return status;
    },

    sendCustomerEmail: async (input) => {
      const result = await crmApi.sendCustomerEmail(input);
      set((s) => {
        const nextActivityLogs = result.activityLog
          ? [result.activityLog, ...s.activityLogs.filter((a) => a.id !== result.activityLog!.id)]
          : s.activityLogs;
        const saved = result.savedItems ?? [];
        const savedIds = new Set(saved.map((item) => item.id));
        const nextWorkspaceItems =
          saved.length > 0
            ? [...saved, ...s.workspaceItems.filter((w) => !savedIds.has(w.id))]
            : s.workspaceItems;
        const nextCustomerEmails = result.emailRecord
          ? [
              result.emailRecord,
              ...s.customerEmails.filter((em) => em.id !== result.emailRecord!.id),
            ]
          : s.customerEmails;
        const nextCustomers = result.sentAt
          ? s.customers.map((c) =>
              c.id === input.customerId ? { ...c, updatedAt: result.sentAt } : c,
            )
          : s.customers;
        return {
          customers: nextCustomers,
          customerEmails: nextCustomerEmails,
          activityLogs: nextActivityLogs,
          workspaceItems: nextWorkspaceItems,
        };
      });
      persistStateSnapshot(get());
      triggerHaptic('success');
      const attText =
        result.attachmentNames.length > 0
          ? ` (${result.attachmentNames.length} прикачени файла)`
          : '';
      get().pushToast('success', `Имейлът е изпратен: ${result.to}${attText}`);
      return result;
    },

    saveQuoteTemplate: async (input) => {
      const saved = await crmApi.saveQuoteTemplate(input);
      set((s) => ({
        quoteTemplates: [saved, ...s.quoteTemplates.filter((t) => t.id !== saved.id)],
      }));
      persistStateSnapshot(get());
      get().pushToast('success', `Шаблонът за оферта е запазен: ${saved.name}`);
      return saved;
    },

    deleteQuoteTemplate: async (id) => {
      await crmApi.deleteQuoteTemplate(id);
      set((s) => ({
        quoteTemplates: s.quoteTemplates.filter((t) => t.id !== id),
      }));
      persistStateSnapshot(get());
      get().pushToast('info', 'Шаблонът за оферта е изтрит.');
    },

    saveCustomerProject: async (input) => {
      const saved = await crmApi.saveCustomerProject(input);
      const actorId = get().user?.id ?? '';
      const isEdit = Boolean(input.id);
      set((s) => ({
        customerProjects: [saved, ...s.customerProjects.filter((p) => p.id !== saved.id)],
        activityLogs: [
          {
            id: secureUid('act'),
            customerId: saved.customerId,
            actorId,
            action: isEdit ? 'project_updated' : 'project_created',
            detail: `${isEdit ? 'Проектът е обновен' : 'Добавен е нов проект/поръчка'}: ${saved.projectName} (${[saved.city, saved.country].filter(Boolean).join(', ')})`,
            createdAt: saved.updatedAt,
          },
          ...s.activityLogs,
        ],
      }));
      persistStateSnapshot(get());
      triggerHaptic('success');
      get().pushToast(
        'success',
        isEdit ? `Проектът е обновен: ${saved.projectName}` : `Добавен е нов проект: ${saved.projectName}`,
      );
      return saved;
    },

    deleteCustomerProject: async (id) => {
      const existing = get().customerProjects.find((p) => p.id === id);
      const actorId = get().user?.id ?? '';
      await crmApi.deleteCustomerProject(id);
      const now = new Date().toISOString();
      set((s) => ({
        customerProjects: s.customerProjects.filter((p) => p.id !== id),
        activityLogs: existing
          ? [
              {
                id: secureUid('act'),
                customerId: existing.customerId,
                actorId,
                action: 'project_deleted',
                detail: `Записът за проект е изтрит: ${existing.projectName}`,
                createdAt: now,
              },
              ...s.activityLogs,
            ]
          : s.activityLogs,
      }));
      persistStateSnapshot(get());
      get().pushToast('info', 'Записът за проект е изтрит.');
    },

    syncInboundEmailsNow: async () => {
      set({ inboundSyncing: true });
      try {
        const res = await crmApi.syncInboundEmailsNow();
        if (res.inboundEmails || res.customerEmails) {
          set((s) => ({
            inboundEmails: res.inboundEmails ?? s.inboundEmails,
            customerEmails: res.customerEmails ?? s.customerEmails,
          }));
        }
        const outboundCount = res.outboundCount ?? 0;
        if (res.matchedCount > 0 || outboundCount > 0 || res.candidateCount > 0) {
          await get().hydrate(true, false);
        } else {
          persistStateSnapshot(get());
        }
        triggerHaptic('light');
        if (!res.gmailAvailable && res.warning) {
          get().pushToast('info', res.warning);
        } else if (res.matchedCount > 0 || outboundCount > 0 || res.candidateCount > 0) {
          const parts: string[] = [];
          if (res.matchedCount > 0) {
            parts.push(`${res.matchedCount} входящи имейла са добавени към клиентската кутия`);
          }
          if (outboundCount > 0) {
            parts.push(`${outboundCount} изпратени имейла от Gmail са добавени`);
          }
          if (res.attachmentsSaved > 0) {
            parts.push(`${res.attachmentsSaved} прикачени файла са запазени в Drive`);
          }
          if (res.candidateCount > 0) {
            parts.push(`${res.candidateCount} нови имейла попаднаха в кутията за кандидати`);
          }
          get().pushToast('success', parts.join(' · '));
        } else {
          get().pushToast('info', 'Няма намерени нови входящи или изпратени клиентски имейли.');
        }
        return res;
      } finally {
        set({ inboundSyncing: false });
      }
    },

    approveInboundEmail: async (input) => {
      const res = await crmApi.approveInboundEmail(input);
      set((s) => {
        const savedIds = new Set(res.savedItems.map((w) => w.id));
        const nextCustomers = res.customer
          ? [res.customer, ...s.customers.filter((c) => c.id !== res.customer!.id)]
          : s.customers;
        const nextInbound = s.inboundEmails.map((item) =>
          item.id === res.inboundEmail.id ? res.inboundEmail : item,
        );
        const nextCustomerEmails = res.emailRecord
          ? [res.emailRecord, ...s.customerEmails.filter((em) => em.id !== res.emailRecord!.id)]
          : s.customerEmails;
        const nextActivityLogs = res.activityLog
          ? [res.activityLog, ...s.activityLogs.filter((a) => a.id !== res.activityLog!.id)]
          : s.activityLogs;
        return {
          customers: nextCustomers,
          inboundEmails: nextInbound,
          customerEmails: nextCustomerEmails,
          workspaceItems: [...res.savedItems, ...s.workspaceItems.filter((w) => !savedIds.has(w.id))],
          activityLogs: nextActivityLogs,
        };
      });
      persistStateSnapshot(get());
      triggerHaptic('success');
      const attCount = res.savedItems.filter((w) => w.bucket === 'client_file').length;
      get().pushToast(
        'success',
        `${res.customer?.companyName ?? input.companyName} е добавен като клиент${
          attCount > 0 ? ` (${attCount} прикачени файла са запазени в „Файлове на клиента“)` : ''
        }`,
      );
      return res;
    },

    linkInboundEmail: async (id, customerId) => {
      const res = await crmApi.linkInboundEmail(id, customerId);
      set((s) => {
        const savedIds = new Set(res.savedItems.map((w) => w.id));
        const now = res.inboundEmail.processedAt || new Date().toISOString();
        const nextCustomerEmails = res.emailRecord
          ? [res.emailRecord, ...s.customerEmails.filter((em) => em.id !== res.emailRecord!.id)]
          : s.customerEmails;
        return {
          customers: s.customers.map((c) =>
            c.id === customerId ? { ...c, updatedAt: now } : c,
          ),
          inboundEmails: s.inboundEmails.map((item) =>
            item.id === res.inboundEmail.id ? res.inboundEmail : item,
          ),
          customerEmails: nextCustomerEmails,
          workspaceItems: [...res.savedItems, ...s.workspaceItems.filter((w) => !savedIds.has(w.id))],
          activityLogs: res.activityLog
            ? [res.activityLog, ...s.activityLogs.filter((a) => a.id !== res.activityLog!.id)]
            : s.activityLogs,
        };
      });
      persistStateSnapshot(get());
      triggerHaptic('success');
      const attCount = res.savedItems.filter((w) => w.bucket === 'client_file').length;
      get().pushToast(
        'success',
        `Имейлът е прехвърлен в кутията „Имейли“ на клиента${
          attCount > 0 ? ` (${attCount} прикачени файла са запазени)` : ''
        }.`,
      );
      return res;
    },

    dismissInboundEmail: async (id) => {
      const res = await crmApi.dismissInboundEmail(id);
      set((s) => ({
        inboundEmails: s.inboundEmails.map((item) =>
          item.id === res.inboundEmail.id ? res.inboundEmail : item,
        ),
      }));
      persistStateSnapshot(get());
      get().pushToast('info', 'Кандидат имейлът е архивиран.');
    },

    markEmailNotSpam: async (kind, id) => {
      const res = await crmApi.markEmailNotSpam(kind, id);
      if (res.inboundEmail) {
        const updated = res.inboundEmail;
        set((s) => ({
          inboundEmails: s.inboundEmails.map((item) => (item.id === updated.id ? updated : item)),
        }));
      }
      if (res.customerEmail) {
        const updated = res.customerEmail;
        set((s) => ({
          customerEmails: s.customerEmails.map((em) => (em.id === updated.id ? updated : em)),
        }));
      }
      persistStateSnapshot(get());
      get().pushToast(
        'success',
        res.movedInGmail
          ? 'Маркировката за спам е премахната и имейлът е преместен във входящата кутия на Gmail.'
          : 'Маркировката за спам е премахната.',
      );
    },
  };
});
