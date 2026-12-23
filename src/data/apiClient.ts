import type {
  ActivityLog,
  AppNotification,
  ApproveInboundEmailInput,
  BackupStatus,
  CalendarEvent,
  Customer,
  CustomerCardColor,
  CustomerEmailRecord,
  CustomerMessage,
  CustomerProject,
  CustomerStage,
  CustomerTag,
  CustomerTask,
  DeltaBootstrapResponse,
  EmailSenderInfo,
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
  TestPushResult,
  UserProfile,
  UserRole,
  WorkspaceItem,
} from '@/types/crm';
import { canSeeCalendarEvent, canViewCosts } from '@/domain/permissions';
import { GENERAL_CHAT_ID, getStageDef } from '@/domain/constants';
import {
  base64ToArrayBuffer,
  clearAllLocalFileBlobs,
  deleteLocalFileBlob,
  getLocalFileBlob,
  saveLocalFileBlob,
} from './fileStore';
import { clearSwMeta, writeSwMeta } from './idbMeta';
import { clearCachedSnapshot, clearMutationQueue, secureUid } from './syncCache';

const LS_API_URL = 'fcrm_api_url';
const LS_TOKEN = 'fcrm_session_token';
const LS_LOCAL_DB = 'fcrm_local_db_v1';

export function isCustomerNotificationLink(linkPath: string, customerId: string): boolean {
  const cid = customerId.trim();
  if (!cid) return false;
  const prefix = `/customer/${cid}`;
  return linkPath === prefix || linkPath.startsWith(`${prefix}?`) || linkPath.startsWith(`${prefix}/`);
}

interface LocalUserRecord extends UserProfile {
  passwordHash: string;
  salt: string;
}

interface LocalDbState {
  users: LocalUserRecord[];
  customers: Customer[];
  customerTags?: CustomerTag[];
  quoteTemplates?: QuoteTemplate[];
  customerProjects?: CustomerProject[];
  inboundEmails?: InboundEmailItem[];
  customerEmails?: CustomerEmailRecord[];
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
}

function emptyLocalDb(): LocalDbState {
  return {
    users: [],
    customers: [],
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
    backupStatus: {
      lastBackupAt: '',
      lastBackupUrl: '',
      backupCount: 0,
      autoSchedule: 'Google Drive не е свързан (Локален режим)',
    },
  };
}

function readLocalDb(): LocalDbState {
  try {
    const raw = localStorage.getItem(LS_LOCAL_DB);
    if (!raw) return emptyLocalDb();
    return { ...emptyLocalDb(), ...(JSON.parse(raw) as Partial<LocalDbState>) };
  } catch {
    return emptyLocalDb();
  }
}

function writeLocalDb(db: LocalDbState): void {
  localStorage.setItem(LS_LOCAL_DB, JSON.stringify(db));
}

function uid(prefix: string): string {
  return secureUid(prefix);
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function stripUserSecrets(u: LocalUserRecord): UserProfile {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone ? u.phone.trim() : '',
    role: u.role,
    canViewCosts: u.role === 'SUPER_ADMIN' || u.role === 'ADMIN' || u.canViewCosts,
    active: u.active,
    createdAt: u.createdAt,
  };
}

export function getConfiguredApiUrl(): string {
  const saved =
    typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
      ? localStorage.getItem(LS_API_URL)
      : '';
  const envUrl = (import.meta.env.VITE_GAS_API_URL as string | undefined) ?? '';
  return (saved || envUrl || '').trim();
}

export function setConfiguredApiUrl(url: string): void {
  const trimmed = url.trim();
  const prev = getConfiguredApiUrl();
  if (trimmed) {
    localStorage.setItem(LS_API_URL, trimmed);
    void writeSwMeta('apiUrl', trimmed);
  } else {
    localStorage.removeItem(LS_API_URL);
    void clearSwMeta('apiUrl');
  }
  if (prev !== trimmed) {
    clearCachedSnapshot();
    clearMutationQueue();
    void clearAllLocalFileBlobs();
  }
}

export function getStoredToken(): string {
  return typeof localStorage !== 'undefined' ? localStorage.getItem(LS_TOKEN) ?? '' : '';
}

export function setStoredToken(token: string): void {
  const prev = getStoredToken();
  if (token) {
    if (prev && prev !== token) {
      clearCachedSnapshot();
      clearMutationQueue();
      void clearAllLocalFileBlobs();
    }
    localStorage.setItem(LS_TOKEN, token);
    void writeSwMeta('sessionToken', token);
  } else {
    localStorage.removeItem(LS_TOKEN);
    void clearSwMeta('sessionToken');
    clearCachedSnapshot();
    clearMutationQueue();
    void clearAllLocalFileBlobs();
  }
}

export function syncSwAuthMeta(): void {
  const apiUrl = getConfiguredApiUrl();
  const token = getStoredToken();
  if (apiUrl) {
    void writeSwMeta('apiUrl', apiUrl);
  }
  if (token) {
    void writeSwMeta('sessionToken', token);
  }
}

export function isLocalFirstRunRequired(): boolean {
  if (getConfiguredApiUrl()) return false;
  return readLocalDb().users.length === 0;
}

async function postGas<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const apiUrl = getConfiguredApiUrl();
  if (!apiUrl) throw new Error('Връзката с Google Apps Script не е конфигурирана.');
  const token = getStoredToken();
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, token, payload }),
  });
  if (!res.ok) {
    throw new Error(`Сървърна грешка (${res.status})`);
  }
  const json = (await res.json()) as { ok: boolean; data?: T; error?: string; code?: string };
  if (!json.ok) {
    if (json.code === 'UNAUTHORIZED') {
      setStoredToken('');
    }
    throw new Error(json.error || 'Операцията не беше успешна.');
  }
  return json.data as T;
}

function getLocalActor(db: LocalDbState): LocalUserRecord {
  const token = getStoredToken();
  const userId = token.startsWith('local:') ? token.slice(6) : '';
  const actor = db.users.find((u) => u.id === userId && u.active);
  if (!actor) throw new Error('Сесията изтече, моля влезте отново.');
  return actor;
}

function pushLocalNotif(
  db: LocalDbState,
  excludeUserId: string | null,
  targetUserIds: string[] | null,
  n: Omit<AppNotification, 'id' | 'recipientUserId' | 'read' | 'createdAt'>,
): void {
  const now = new Date().toISOString();
  for (const u of db.users) {
    if (!u.active) continue;
    if (excludeUserId && u.id === excludeUserId) continue;
    if (targetUserIds && !targetUserIds.includes(u.id)) continue;
    db.notifications.push({
      id: uid('ntf'),
      recipientUserId: u.id,
      read: false,
      createdAt: now,
      ...n,
    });
  }
}

export const crmApi = {
  async ping(): Promise<void> {
    const apiUrl = getConfiguredApiUrl();
    if (!apiUrl) return;
    try {
      await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'ping', payload: {} }),
      });
    } catch {
      // Silent best-effort container pre-warm
    }
  },

  async executeRemoteAction<T = unknown>(
    action: string,
    payload: Record<string, unknown>,
  ): Promise<T> {
    return postGas<T>(action, payload);
  },

  async checkConnection(url: string): Promise<{ version: string; initialized: boolean; vapidPublicKey: string }> {
    const res = await fetch(url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'health', payload: {} }),
    });
    const json = (await res.json()) as {
      ok: boolean;
      data?: { version: string; initialized: boolean; vapidPublicKey: string };
      error?: string;
    };
    if (!json.ok || !json.data) throw new Error(json.error || 'Връзката не можа да бъде потвърдена.');
    return json.data;
  },

  async setupLocalSuperAdmin(input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
  }): Promise<{ token: string; user: UserProfile }> {
    const db = readLocalDb();
    if (db.users.length > 0) {
      throw new Error('Първият администраторски акаунт вече е създаден.');
    }
    const salt = uid('slt');
    const passwordHash = await sha256Hex(`${salt}:kcrm:${input.password}`);
    const user: LocalUserRecord = {
      id: uid('usr'),
      username: input.username.trim().toLowerCase(),
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      role: 'SUPER_ADMIN',
      canViewCosts: true,
      active: true,
      createdAt: new Date().toISOString(),
      salt,
      passwordHash,
    };
    db.users.push(user);
    writeLocalDb(db);
    const token = `local:${user.id}`;
    setStoredToken(token);
    return { token, user: stripUserSecrets(user) };
  },

  async login(username: string, password: string): Promise<{ token: string; user: UserProfile }> {
    if (getConfiguredApiUrl()) {
      const data = await postGas<{ token: string; user: UserProfile }>('login', {
        username,
        password,
        deviceLabel: navigator.userAgent.slice(0, 60),
      });
      setStoredToken(data.token);
      void writeSwMeta('apiUrl', getConfiguredApiUrl());
      return data;
    }

    const db = readLocalDb();
    const u = db.users.find((x) => x.username.toLowerCase() === username.trim().toLowerCase());
    if (!u || !u.active) throw new Error('Грешно потребителско име или парола.');
    const hash = await sha256Hex(`${u.salt}:kcrm:${password}`);
    if (hash !== u.passwordHash) throw new Error('Грешно потребителско име или парола.');
    const token = `local:${u.id}`;
    setStoredToken(token);
    return { token, user: stripUserSecrets(u) };
  },

  async logout(): Promise<void> {
    if (getConfiguredApiUrl() && getStoredToken()) {
      try {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
          const sub = await reg?.pushManager?.getSubscription().catch(() => null);
          if (sub?.endpoint) {
            await postGas('removePushSubscription', { endpoint: sub.endpoint }).catch(() => undefined);
          }
        }
        await postGas('logout', {});
      } catch {
        // Always clear local session even on network failure
      }
    }
    setStoredToken('');
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('changePassword', { currentPassword, newPassword });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const currentHash = await sha256Hex(`${actor.salt}:kcrm:${currentPassword}`);
    if (currentHash !== actor.passwordHash) {
      throw new Error('Текущата парола е грешна.');
    }
    if (newPassword.length < 6) {
      throw new Error('Новата парола трябва да е поне 6 символа.');
    }
    const idx = db.users.findIndex((u) => u.id === actor.id);
    if (idx === -1) throw new Error('Потребителят не е намерен.');
    const salt = uid('slt');
    db.users[idx].salt = salt;
    db.users[idx].passwordHash = await sha256Hex(`${salt}:kcrm:${newPassword}`);
    writeLocalDb(db);
  },

  async bootstrap(syncMeta?: SyncMetadata | null): Promise<DeltaBootstrapResponse> {
    syncSwAuthMeta();
    if (getConfiguredApiUrl()) {
      return postGas<DeltaBootstrapResponse>(
        'bootstrap',
        syncMeta
          ? {
              clientVersion: syncMeta.version,
              clientDomains: syncMeta.domainVersions,
              clientRoleKey: syncMeta.roleKey,
            }
          : {},
      );
    }

    const db = readLocalDb();
    const actor = stripUserSecrets(getLocalActor(db));
    const allowCosts = canViewCosts(actor);

    const pricingItems: PricingItem[] = db.pricingItems.map((p) => {
      if (allowCosts) return p;
      const stripped: PricingItem = {
        id: p.id,
        customerId: p.customerId,
        itemName: p.itemName,
        unit: p.unit,
        quantity: p.quantity,
        sellPrice: p.sellPrice,
        sellCurrency: p.sellCurrency,
        fxUsdToEur: p.fxUsdToEur,
        fxTryToEur: p.fxTryToEur,
        notes: p.notes,
        updatedAt: p.updatedAt,
      };
      return stripped;
    });

    return {
      user: actor,
      users: db.users.map(stripUserSecrets),
      customers: db.customers,
      customerTags: db.customerTags,
      quoteTemplates: db.quoteTemplates ?? [],
      customerProjects: db.customerProjects ?? [],
      inboundEmails: db.inboundEmails ?? [],
      customerEmails: db.customerEmails ?? [],
      workspaceItems: db.workspaceItems,
      itemComments: db.itemComments,
      pricingItems,
      logisticsPayments: db.logisticsPayments.map((lp) => ({
        ...lp,
        logisticsOwner: lp.logisticsOwner ?? 'customer',
      })),
      customerMessages: db.customerMessages,
      tasks: db.tasks,
      calendarEvents: db.calendarEvents.filter((ev) => canSeeCalendarEvent(actor, ev)),
      managementJournal: db.managementJournal,
      notifications: db.notifications.filter((n) => n.recipientUserId === actor.id),
      activityLogs: db.activityLogs,
      backupStatus: db.backupStatus,
      vapidPublicKey: (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '',
    };
  },

  async createUser(input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
    phone?: string;
    role: UserRole;
    canViewCosts: boolean;
  }): Promise<UserProfile> {
    if (getConfiguredApiUrl()) {
      return postGas<UserProfile>('createUser', input);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new Error('За това действие са необходими администраторски права.');
    }
    if (input.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new Error('Само Супер Администратор може да назначи друг Супер Администратор.');
    }
    const uname = input.username.trim().toLowerCase();
    if (db.users.some((u) => u.username.toLowerCase() === uname)) {
      throw new Error('Това потребителско име вече е регистрирано.');
    }
    const salt = uid('slt');
    const passwordHash = await sha256Hex(`${salt}:kcrm:${input.password}`);
    const user: LocalUserRecord = {
      id: uid('usr'),
      username: uname,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      phone: (input.phone ?? '').trim(),
      role: input.role,
      canViewCosts: input.role === 'SUPER_ADMIN' || input.role === 'ADMIN' ? true : input.canViewCosts,
      active: true,
      createdAt: new Date().toISOString(),
      salt,
      passwordHash,
    };
    db.users.push(user);
    writeLocalDb(db);
    return stripUserSecrets(user);
  },

  async updateUser(input: {
    id: string;
    username?: string;
    fullName?: string;
    email?: string;
    phone?: string;
    role?: UserRole;
    canViewCosts?: boolean;
    active?: boolean;
  }): Promise<UserProfile> {
    if (getConfiguredApiUrl()) {
      return postGas<UserProfile>('updateUser', input);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new Error('Необходими са администраторски права.');
    }
    const idx = db.users.findIndex((u) => u.id === input.id);
    if (idx === -1) throw new Error('Потребителят не е намерен.');
    const prev = db.users[idx];
    if (prev.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new Error('Акаунтът на Супер Администратор не може да бъде променян.');
    }
    const nextRole = input.role ?? prev.role;
    if (nextRole === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new Error('Само Супер Администратор може да даде права на Супер Администратор на друг потребител.');
    }
    const nextActive = input.active ?? prev.active;
    if (prev.role === 'SUPER_ADMIN' && (nextRole !== 'SUPER_ADMIN' || !nextActive)) {
      const others = db.users.filter(
        (u) => u.id !== prev.id && u.role === 'SUPER_ADMIN' && u.active,
      );
      if (others.length === 0) {
        throw new Error('Последният активен акаунт на Супер Администратор в системата не може да бъде понижен или деактивиран.');
      }
    }
    const nextUsername = (input.username ?? prev.username).trim().toLowerCase();
    if (nextUsername.length < 3 || nextUsername.length > 40 || !/^[a-z0-9._-]+$/.test(nextUsername)) {
      throw new Error(
        'Потребителското име трябва да е 3–40 символа и да съдържа само букви, цифри, точка, долна черта или тире.',
      );
    }
    if (db.users.some((u) => u.id !== prev.id && u.username.toLowerCase() === nextUsername)) {
      throw new Error('Това потребителско име се използва от друг член на екипа.');
    }
    const nextFullName = (input.fullName ?? prev.fullName).trim();
    if (nextFullName.length < 2 || nextFullName.length > 100) {
      throw new Error('Името и фамилията трябва да са между 2 и 100 символа.');
    }
    const nextEmail = (input.email ?? prev.email).trim();
    if (nextEmail.length > 120 || (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail))) {
      throw new Error('Въведете валиден имейл адрес.');
    }
    const nextPhone = (input.phone ?? prev.phone ?? '').trim();
    if (nextPhone) {
      const digits = nextPhone.replace(/[^\d]/g, '');
      if (nextPhone.length > 40 || digits.length < 7 || digits.length > 20) {
        throw new Error('Въведете валиден телефон / WhatsApp номер (с код на държава).');
      }
    }
    const updated: LocalUserRecord = {
      ...prev,
      username: nextUsername,
      fullName: nextFullName,
      email: nextEmail,
      phone: nextPhone,
      role: nextRole,
      canViewCosts:
        nextRole === 'SUPER_ADMIN' || nextRole === 'ADMIN'
          ? true
          : (input.canViewCosts ?? prev.canViewCosts),
      active: nextActive,
    };
    db.users[idx] = updated;
    writeLocalDb(db);
    return stripUserSecrets(updated);
  },

  async updateOwnProfile(input: {
    fullName: string;
    username: string;
    email: string;
    phone?: string;
  }): Promise<UserProfile> {
    const normalized = {
      fullName: input.fullName.trim(),
      username: input.username.trim().toLowerCase(),
      email: input.email.trim(),
      phone: (input.phone ?? '').trim(),
    };
    if (getConfiguredApiUrl()) {
      return postGas<UserProfile>('updateOwnProfile', normalized);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (normalized.fullName.length < 2 || normalized.fullName.length > 100) {
      throw new Error('Името и фамилията трябва да са между 2 и 100 символа.');
    }
    if (
      normalized.username.length < 3 ||
      normalized.username.length > 40 ||
      !/^[a-z0-9._-]+$/.test(normalized.username)
    ) {
      throw new Error(
        'Потребителското име трябва да е 3–40 символа и да съдържа само букви, цифри, точка, долна черта или тире.',
      );
    }
    if (
      db.users.some(
        (u) => u.id !== actor.id && u.username.toLowerCase() === normalized.username,
      )
    ) {
      throw new Error('Това потребителско име се използва от друг член на екипа.');
    }
    if (
      normalized.email.length > 120 ||
      (normalized.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email))
    ) {
      throw new Error('Въведете валиден имейл адрес.');
    }
    if (normalized.phone) {
      const digits = normalized.phone.replace(/[^\d]/g, '');
      if (normalized.phone.length > 40 || digits.length < 7 || digits.length > 20) {
        throw new Error('Въведете валиден телефон / WhatsApp номер (с код на държава).');
      }
    }
    const idx = db.users.findIndex((u) => u.id === actor.id);
    if (idx === -1) throw new Error('Потребителският акаунт не е намерен.');
    const updated: LocalUserRecord = {
      ...db.users[idx],
      fullName: normalized.fullName,
      username: normalized.username,
      email: normalized.email,
      phone: normalized.phone,
    };
    db.users[idx] = updated;
    writeLocalDb(db);
    return stripUserSecrets(updated);
  },

  async resetUserPassword(id: string, newPassword: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('resetUserPassword', { id, newPassword });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new Error('Необходими са администраторски права.');
    }
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) throw new Error('Потребителят не е намерен.');
    if (db.users[idx].role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw new Error('Паролата на Супер Администратор може да бъде нулирана само от Супер Администратор.');
    }
    const salt = uid('slt');
    db.users[idx].salt = salt;
    db.users[idx].passwordHash = await sha256Hex(`${salt}:kcrm:${newPassword}`);
    writeLocalDb(db);
  },

  async createCustomer(
    input: Omit<Customer, 'id' | 'driveFolderId' | 'driveFolderUrl' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  ): Promise<Customer> {
    if (getConfiguredApiUrl()) {
      return postGas<Customer>('createCustomer', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    const customer: Customer = {
      ...input,
      cardColor: input.cardColor ?? 'default',
      pinned: Boolean(input.pinned),
      pinnedAt: input.pinned ? now : '',
      id: uid('cus'),
      assignedTo: input.assignedTo || actor.id,
      driveFolderId: '',
      driveFolderUrl: '',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };
    db.customers.unshift(customer);
    db.activityLogs.unshift({
      id: uid('act'),
      customerId: customer.id,
      actorId: actor.id,
      action: 'Нов клиент',
      detail: `${actor.fullName} създаде клиента (${customer.country})`,
      createdAt: now,
    });
    pushLocalNotif(db, actor.id, null, {
      type: 'new_customer',
      title: `Нов клиент: ${customer.companyName}`,
      body: `${actor.fullName} (${customer.country}) добави нов клиент.`,
      linkPath: `/customer/${customer.id}`,
    });
    writeLocalDb(db);
    return customer;
  },

  async updateCustomer(id: string, input: Partial<Customer>): Promise<Customer> {
    if (getConfiguredApiUrl()) {
      return postGas<Customer>('updateCustomer', { id, ...input });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Клиентът не е намерен.');
    const now = new Date().toISOString();
    const next = { ...db.customers[idx], ...input, updatedAt: now };
    db.customers[idx] = next;
    db.activityLogs.unshift({
      id: uid('act'),
      customerId: id,
      actorId: actor.id,
      action: 'Профилът е обновен',
      detail: `${actor.fullName} обнови данните на клиента`,
      createdAt: now,
    });
    writeLocalDb(db);
    return next;
  },

  async updateCustomerStage(id: string, stage: CustomerStage, rejectionReason = ''): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('updateCustomerStage', { id, stage, rejectionReason });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Клиентът не е намерен.');
    const now = new Date().toISOString();
    const stageLabel = getStageDef(stage).label;
    const cleanReason = rejectionReason.trim().slice(0, 300);
    db.customers[idx] = { ...db.customers[idx], stage, rejectionReason: cleanReason, updatedAt: now };
    const detailText = cleanReason
      ? `${actor.fullName} обнови етапа: ${stageLabel} (${cleanReason})`
      : `${actor.fullName} обнови етапа: ${stageLabel}`;
    db.activityLogs.unshift({
      id: uid('act'),
      customerId: id,
      actorId: actor.id,
      action: 'Статусът е променен',
      detail: detailText,
      createdAt: now,
    });
    pushLocalNotif(db, actor.id, null, {
      type: 'stage_change',
      title: `${db.customers[idx].companyName} — ${stageLabel}`,
      body: detailText,
      linkPath: `/customer/${id}`,
    });
    writeLocalDb(db);
  },

  async updateCustomerTags(id: string, tags: string[]): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('updateCustomerTags', { id, tags });
      return;
    }
    const db = readLocalDb();
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Клиентът не е намерен.');
    db.customers[idx] = {
      ...db.customers[idx],
      tags: [...new Set(tags.map((t) => t.trim()).filter(Boolean))].slice(0, 12),
      updatedAt: new Date().toISOString(),
    };
    writeLocalDb(db);
  },

  async updateCustomerCardStyle(
    id: string,
    input: { cardColor?: CustomerCardColor; pinned?: boolean },
  ): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('updateCustomerCardStyle', { id, ...input });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да променя изгледа на картата.');
    }
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Клиентът не е намерен.');
    const now = new Date().toISOString();
    const prev = db.customers[idx];
    const nextPinned = typeof input.pinned === 'boolean' ? input.pinned : Boolean(prev.pinned);
    db.customers[idx] = {
      ...prev,
      ...(input.cardColor ? { cardColor: input.cardColor } : {}),
      ...(typeof input.pinned === 'boolean'
        ? {
            pinned: nextPinned,
            pinnedAt: nextPinned ? (prev.pinned && prev.pinnedAt ? prev.pinnedAt : now) : '',
          }
        : {}),
      updatedAt: now,
    };
    writeLocalDb(db);
  },

  async saveCustomerTagCatalog(tags: CustomerTag[]): Promise<CustomerTag[]> {
    if (getConfiguredApiUrl()) {
      const res = await postGas<{ tags: CustomerTag[] }>('saveCustomerTagCatalog', { tags });
      return res.tags;
    }
    const db = readLocalDb();
    const validIds = new Set(tags.map((t) => t.id));
    db.customerTags = tags;
    db.customers = db.customers.map((c) => {
      const currentTags = c.tags ?? [];
      const cleaned = currentTags.filter((id) => validIds.has(id));
      return cleaned.length === currentTags.length ? c : { ...c, tags: cleaned };
    });
    writeLocalDb(db);
    return tags;
  },

  async deleteCustomer(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteCustomer', { id });
      return;
    }
    const db = readLocalDb();
    const removedItems = db.workspaceItems.filter((w) => w.customerId === id);
    for (const item of removedItems) {
      void deleteLocalFileBlob(item.id);
    }
    db.customers = db.customers.filter((c) => c.id !== id);
    db.customerProjects = (db.customerProjects ?? []).filter((p) => p.customerId !== id);
    db.inboundEmails = (db.inboundEmails ?? []).map((e) =>
      e.matchedCustomerId === id ? { ...e, matchedCustomerId: '' } : e,
    );
    db.customerEmails = (db.customerEmails ?? []).filter((e) => e.customerId !== id);
    db.workspaceItems = db.workspaceItems.filter((w) => w.customerId !== id);
    db.itemComments = db.itemComments.filter((c) => c.customerId !== id);
    db.pricingItems = db.pricingItems.filter((p) => p.customerId !== id);
    db.logisticsPayments = db.logisticsPayments.filter((l) => l.customerId !== id);
    db.customerMessages = db.customerMessages.filter((m) => m.customerId !== id);
    db.tasks = db.tasks.filter((t) => t.customerId !== id);
    db.calendarEvents = db.calendarEvents.filter((e) => e.customerId !== id);
    db.activityLogs = db.activityLogs.filter((a) => a.customerId !== id);
    db.notifications = db.notifications.filter((n) => !isCustomerNotificationLink(n.linkPath, id));
    writeLocalDb(db);
  },

  async saveWorkspaceItem(
    input: Omit<WorkspaceItem, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<WorkspaceItem> {
    if (getConfiguredApiUrl()) {
      return postGas<WorkspaceItem>('saveWorkspaceItem', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    const existing = input.id ? db.workspaceItems.find((w) => w.id === input.id) : undefined;
    const item: WorkspaceItem = {
      ...input,
      id: existing?.id ?? uid('wrk'),
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    db.workspaceItems = [item, ...db.workspaceItems.filter((w) => w.id !== item.id)];
    writeLocalDb(db);
    return item;
  },

  async uploadWorkspaceFile(input: {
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
  }): Promise<WorkspaceItem> {
    if (getConfiguredApiUrl()) {
      const tokenBefore = getStoredToken();
      const created = await postGas<WorkspaceItem>('uploadWorkspaceFile', input);
      if (input.base64Data && tokenBefore && getStoredToken() === tokenBefore) {
        await saveLocalFileBlob(
          created.id,
          base64ToArrayBuffer(input.base64Data),
          created.fileName,
          created.mimeType,
        );
      }
      return created;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    const id = uid('wrk');
    if (input.base64Data) {
      await saveLocalFileBlob(
        id,
        base64ToArrayBuffer(input.base64Data),
        input.fileName,
        input.mimeType,
      );
    }
    const item: WorkspaceItem = {
      id,
      customerId: input.customerId,
      bucket: input.bucket,
      title: input.title || input.fileName,
      content: input.content,
      color: input.color,
      pinned: input.pinned,
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSize: input.fileSize,
      driveFileId: '',
      driveUrl: '',
      previewDataUrl: input.fileSize <= 1_500_000 ? input.previewDataUrl : undefined,
      versionLabel: input.versionLabel ?? '',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    };
    db.workspaceItems.unshift(item);
    db.activityLogs.unshift({
      id: uid('act'),
      customerId: input.customerId,
      actorId: actor.id,
      action: 'Добавен документ',
      detail: `${actor.fullName} добави: ${input.fileName}`,
      createdAt: now,
    });
    writeLocalDb(db);
    return item;
  },

  async getWorkspaceFileBytes(
    item: WorkspaceItem,
  ): Promise<{ buffer: ArrayBuffer; fromCache: boolean } | null> {
    const cached = await getLocalFileBlob(item.id);
    if (cached) return { buffer: cached.buffer, fromCache: true };

    if (item.previewDataUrl) {
      try {
        return { buffer: base64ToArrayBuffer(item.previewDataUrl), fromCache: true };
      } catch {
        return null;
      }
    }

    if (getConfiguredApiUrl() && item.driveFileId) {
      const tokenBefore = getStoredToken();
      const res = await postGas<{ fileName: string; mimeType: string; base64Data: string }>(
        'downloadWorkspaceFile',
        { id: item.id },
      );
      if (res?.base64Data) {
        const buf = base64ToArrayBuffer(res.base64Data);
        if (tokenBefore && getStoredToken() === tokenBefore) {
          await saveLocalFileBlob(item.id, buf, res.fileName || item.fileName, res.mimeType || item.mimeType);
        }
        return { buffer: buf, fromCache: false };
      }
    }

    return null;
  },

  async deleteWorkspaceItem(id: string): Promise<void> {
    await deleteLocalFileBlob(id);
    if (getConfiguredApiUrl()) {
      await postGas('deleteWorkspaceItem', { id });
      return;
    }
    const db = readLocalDb();
    db.workspaceItems = db.workspaceItems.filter((w) => w.id !== id);
    db.itemComments = db.itemComments.filter((c) => c.itemId !== id);
    writeLocalDb(db);
  },

  async addItemComment(itemId: string, customerId: string, body: string): Promise<ItemComment> {
    if (getConfiguredApiUrl()) {
      return postGas<ItemComment>('addItemComment', { itemId, customerId, body });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const comment: ItemComment = {
      id: uid('cmt'),
      itemId,
      customerId,
      authorId: actor.id,
      body: body.trim(),
      createdAt: new Date().toISOString(),
    };
    db.itemComments.push(comment);
    const customer = db.customers.find((c) => c.id === customerId);
    const item = db.workspaceItems.find((w) => w.id === itemId);
    const tabQuery =
      item?.bucket === 'client_file'
        ? '?tab=client_files'
        : item?.bucket === 'our_doc'
          ? '?tab=our_docs'
          : '?tab=notes';
    const titlePrefix = customer ? `${customer.companyName} — ` : '';
    const itemHint = item?.title ? ` (${item.title.slice(0, 32)})` : '';
    pushLocalNotif(db, actor.id, null, {
      type: 'item_comment',
      title: `${titlePrefix}Коментар към документ / бележка`,
      body: `${actor.fullName}${itemHint}: ${comment.body.slice(0, 100)}`,
      linkPath: `/customer/${customerId}${tabQuery}`,
    });
    writeLocalDb(db);
    return comment;
  },

  async deleteItemComment(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteItemComment', { id });
      return;
    }
    const db = readLocalDb();
    db.itemComments = db.itemComments.filter((c) => c.id !== id);
    writeLocalDb(db);
  },

  async savePricingItem(input: Omit<PricingItem, 'id' | 'updatedAt'> & { id?: string }): Promise<PricingItem> {
    if (getConfiguredApiUrl()) {
      return postGas<PricingItem>('savePricingItem', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const actor = stripUserSecrets(getLocalActor(db));
    const allowCosts = canViewCosts(actor);
    const existing = input.id ? db.pricingItems.find((p) => p.id === input.id) : undefined;
    const fxUsd = Number(input.fxUsdToEur) > 0 ? Number(input.fxUsdToEur) : 0;
    const fxTry = Number(input.fxTryToEur) > 0 ? Number(input.fxTryToEur) : 0;
    const needsUsd =
      input.sellCurrency === 'USD' ||
      (allowCosts && (input.costPrice ?? 0) > 0 && input.costCurrency === 'USD');
    const needsTry =
      input.sellCurrency === 'TRY' ||
      (allowCosts && (input.costPrice ?? 0) > 0 && input.costCurrency === 'TRY');
    if (needsUsd && !(fxUsd > 0)) {
      throw new Error('За позиция в USD трябва да въведете актуалния курс „1 USD = EUR“.');
    }
    if (needsTry && !(fxTry > 0)) {
      throw new Error('За позиция в TRY трябва да въведете актуалния курс „1 TRY = EUR“.');
    }
    const item: PricingItem = {
      ...input,
      id: existing?.id ?? uid('prc'),
      supplierName: allowCosts ? input.supplierName : existing?.supplierName,
      costPrice: allowCosts ? input.costPrice : existing?.costPrice,
      costCurrency: allowCosts ? input.costCurrency : existing?.costCurrency,
      fxUsdToEur: fxUsd,
      fxTryToEur: fxTry,
      updatedAt: new Date().toISOString(),
    };
    db.pricingItems = [...db.pricingItems.filter((p) => p.id !== item.id), item];
    writeLocalDb(db);
    return allowCosts
      ? item
      : {
          ...item,
          supplierName: undefined,
          costPrice: undefined,
          costCurrency: undefined,
        };
  },

  async deletePricingItem(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deletePricingItem', { id });
      return;
    }
    const db = readLocalDb();
    const actor = stripUserSecrets(getLocalActor(db));
    if (!canViewCosts(actor)) {
      throw new Error('Само Администратор или потребители с права за себестойност могат да изтриват ценови позиции.');
    }
    db.pricingItems = db.pricingItems.filter((p) => p.id !== id);
    writeLocalDb(db);
  },

  async saveLogisticsPayment(
    input: Omit<LogisticsPayment, 'id' | 'updatedAt'> & { id?: string },
  ): Promise<LogisticsPayment> {
    if (getConfiguredApiUrl()) {
      return postGas<LogisticsPayment>('saveLogisticsPayment', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const record: LogisticsPayment = {
      ...input,
      id: input.id || `log_${input.customerId}`,
      updatedAt: new Date().toISOString(),
    };
    db.logisticsPayments = [
      ...db.logisticsPayments.filter((l) => l.customerId !== input.customerId),
      record,
    ];
    writeLocalDb(db);
    return record;
  },

  async sendCustomerMessage(customerId: string, body: string, mentions: string[]): Promise<CustomerMessage> {
    if (getConfiguredApiUrl()) {
      return postGas<CustomerMessage>('sendCustomerMessage', { customerId, body, mentions });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const hasExplicitMentions = mentions.some((id) => id.trim().length > 0);
    const activeIds = new Set(db.users.filter((u) => u.active).map((u) => u.id));
    const mentionIds = Array.from(
      new Set(
        mentions
          .map((id) => id.trim())
          .filter((id) => id && id !== actor.id && activeIds.has(id)),
      ),
    );
    const msg: CustomerMessage = {
      id: uid('msg'),
      customerId,
      authorId: actor.id,
      body: body.trim(),
      mentions: mentionIds,
      readBy: [actor.id],
      reactions: {},
      pinned: false,
      pinnedAt: '',
      pinnedBy: '',
      createdAt: new Date().toISOString(),
    };
    db.customerMessages.push(msg);
    const isGeneral = customerId === GENERAL_CHAT_ID;
    const customer = isGeneral ? undefined : db.customers.find((c) => c.id === customerId);
    pushLocalNotif(db, actor.id, hasExplicitMentions ? mentionIds : null, {
      type: 'chat_message',
      title: isGeneral
        ? (hasExplicitMentions ? 'Общ екипен чат — Бяхте споменати' : 'Общ екипен чат')
        : `${customer?.companyName ?? 'Клиент'}${hasExplicitMentions ? ' — Бяхте споменати' : ' — Екипно съобщение'}`,
      body: `${actor.fullName}: ${msg.body.slice(0, 120)}`,
      linkPath: isGeneral ? '/general-chat' : `/customer/${customerId}?chat=1`,
    });
    writeLocalDb(db);
    return msg;
  },

  async toggleCustomerMessagePin(id: string, pinned: boolean): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('toggleCustomerMessagePin', { id, pinned });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('С акаунт „Наблюдател“ не могат да се правят промени.');
    }
    const idx = db.customerMessages.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Съобщението не е намерено.');
    const now = new Date().toISOString();
    db.customerMessages[idx] = {
      ...db.customerMessages[idx],
      pinned,
      pinnedAt: pinned ? now : '',
      pinnedBy: pinned ? actor.id : '',
    };
    writeLocalDb(db);
  },

  async toggleCustomerMessageReaction(
    id: string,
    emoji: string,
    active: boolean,
  ): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('toggleCustomerMessageReaction', { id, emoji, active });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('С акаунт „Наблюдател“ не могат да се правят промени.');
    }
    const idx = db.customerMessages.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Съобщението не е намерено.');
    const prev = db.customerMessages[idx];
    const currentReactions: Record<string, string[]> = { ...(prev.reactions ?? {}) };
    const users = new Set(currentReactions[emoji] ?? []);
    if (active) {
      users.add(actor.id);
    } else {
      users.delete(actor.id);
    }
    if (users.size > 0) {
      currentReactions[emoji] = [...users];
    } else {
      delete currentReactions[emoji];
    }
    db.customerMessages[idx] = {
      ...prev,
      reactions: currentReactions,
    };
    writeLocalDb(db);
  },

  async markCustomerMessagesRead(customerId: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('markCustomerMessagesRead', { customerId });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    db.customerMessages = db.customerMessages.map((m) =>
      m.customerId === customerId && !m.readBy.includes(actor.id)
        ? { ...m, readBy: [...m.readBy, actor.id] }
        : m,
    );
    writeLocalDb(db);
  },

  async saveTask(
    input: Omit<CustomerTask, 'id' | 'completed' | 'completedAt' | 'createdBy' | 'createdAt'> & {
      id?: string;
      completed?: boolean;
    },
  ): Promise<CustomerTask> {
    if (getConfiguredApiUrl()) {
      return postGas<CustomerTask>('saveTask', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    const existing = input.id ? db.tasks.find((t) => t.id === input.id) : undefined;
    const requestedAssignee = input.assignedTo || actor.id;
    const validAssignee = db.users.some((u) => u.id === requestedAssignee && u.active)
      ? requestedAssignee
      : actor.id;
    const task: CustomerTask = {
      id: existing?.id ?? uid('tsk'),
      customerId: input.customerId || '',
      title: input.title.trim(),
      notes: input.notes,
      dueAt: input.dueAt,
      assignedTo: validAssignee,
      notifyUsers: input.notifyUsers.length > 0 ? input.notifyUsers : [validAssignee],
      completed: input.completed ?? existing?.completed ?? false,
      completedAt: existing?.completedAt ?? '',
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
    };
    db.tasks = [task, ...db.tasks.filter((t) => t.id !== task.id)];
    const reassignedOrNew = !existing || existing.assignedTo !== task.assignedTo;
    if (reassignedOrNew && task.assignedTo && task.assignedTo !== actor.id) {
      const customer = task.customerId
        ? db.customers.find((c) => c.id === task.customerId)
        : undefined;
      pushLocalNotif(db, actor.id, [task.assignedTo], {
        type: 'task_assigned',
        title: customer ? `Нова задача: ${customer.companyName}` : 'Възложена ви е нова задача',
        body: `${actor.fullName} ви възложи задача: ${task.title}${task.dueAt ? ` (${task.dueAt.replace('T', ' ')})` : ''}`,
        linkPath: task.customerId ? `/customer/${task.customerId}?tab=tasks` : '/tasks',
      });
    }
    writeLocalDb(db);
    return task;
  },

  async toggleTask(id: string, completed: boolean): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('toggleTask', { id, completed });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const existing = db.tasks.find((t) => t.id === id);
    db.tasks = db.tasks.map((t) =>
      t.id === id ? { ...t, completed, completedAt: completed ? new Date().toISOString() : '' } : t,
    );
    if (existing && completed && existing.createdBy && existing.createdBy !== actor.id) {
      pushLocalNotif(db, actor.id, [existing.createdBy], {
        type: 'task_assigned',
        title: 'Възложената от вас задача е завършена',
        body: `${actor.fullName} завърши задачата: ${existing.title}`,
        linkPath: existing.customerId ? `/customer/${existing.customerId}?tab=tasks` : '/tasks',
      });
    }
    writeLocalDb(db);
  },

  async deleteTask(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteTask', { id });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const existing = db.tasks.find((t) => t.id === id);
    if (!existing) return;
    const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
    if (!isAdmin && existing.createdBy !== actor.id && existing.assignedTo !== actor.id) {
      throw new Error('Тази задача може да бъде изтрита само от създателя, отговорника или Администратор.');
    }
    db.tasks = db.tasks.filter((t) => t.id !== id);
    writeLocalDb(db);
  },

  async saveCalendarEvent(
    input: Omit<CalendarEvent, 'id' | 'createdBy' | 'createdAt'> & { id?: string },
  ): Promise<CalendarEvent> {
    if (getConfiguredApiUrl()) {
      return postGas<CalendarEvent>('saveCalendarEvent', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    const existing = input.id ? db.calendarEvents.find((e) => e.id === input.id) : undefined;
    const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
    if (existing && !isAdmin && existing.createdBy !== actor.id) {
      throw new Error('Това събитие в календара може да бъде редактирано само от създателя или Администратор.');
    }
    const ev: CalendarEvent = {
      ...input,
      id: existing?.id ?? uid('cal'),
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
    };
    db.calendarEvents = [ev, ...db.calendarEvents.filter((e) => e.id !== ev.id)];
    const targets = ev.visibleTo.includes('ALL') ? null : ev.visibleTo;
    pushLocalNotif(db, actor.id, targets, {
      type: 'calendar_event',
      title: `Календар: ${ev.title}`,
      body: `${actor.fullName} добави ново събитие (${ev.startAt.replace('T', ' ')})`,
      linkPath: '/calendar',
    });
    writeLocalDb(db);
    return ev;
  },

  async deleteCalendarEvent(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteCalendarEvent', { id });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const existing = db.calendarEvents.find((e) => e.id === id);
    if (!existing) return;
    const isAdmin = actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN';
    if (!isAdmin && existing.createdBy !== actor.id) {
      throw new Error('Това събитие в календара може да бъде изтрито само от създателя или Администратор.');
    }
    db.calendarEvents = db.calendarEvents.filter((e) => e.id !== id);
    writeLocalDb(db);
  },

  async saveJournalEntry(
    input: Omit<ManagementJournalEntry, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
  ): Promise<ManagementJournalEntry> {
    if (getConfiguredApiUrl()) {
      return postGas<ManagementJournalEntry>('saveJournalEntry', input as unknown as Record<string, unknown>);
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    const existing = input.id ? db.managementJournal.find((j) => j.id === input.id) : undefined;
    const entry: ManagementJournalEntry = {
      ...input,
      id: existing?.id ?? uid('jrn'),
      createdBy: existing?.createdBy ?? actor.id,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    db.managementJournal = [entry, ...db.managementJournal.filter((j) => j.id !== entry.id)];
    writeLocalDb(db);
    return entry;
  },

  async deleteJournalEntry(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteJournalEntry', { id });
      return;
    }
    const db = readLocalDb();
    db.managementJournal = db.managementJournal.filter((j) => j.id !== id);
    writeLocalDb(db);
  },

  async markNotificationsRead(ids?: string[]): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('markNotificationsRead', { ids });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    db.notifications = db.notifications.map((n) => {
      if (n.recipientUserId !== actor.id) return n;
      if (!ids || ids.includes(n.id)) return { ...n, read: true };
      return n;
    });
    writeLocalDb(db);
  },

  async importCustomersBatch(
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
  ): Promise<{ addedCount: number; skippedCount: number }> {
    if (getConfiguredApiUrl()) {
      return postGas<{ addedCount: number; skippedCount: number }>('importCustomersBatch', {
        customers,
      });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    const now = new Date().toISOString();
    let addedCount = 0;
    for (const c of customers) {
      db.customers.unshift({
        id: uid('cus'),
        companyName: c.companyName,
        contactName: c.contactName,
        phone: c.phone,
        email: c.email,
        country: c.country,
        city: c.city,
        address: c.address,
        productGroup: c.productGroup,
        stage: 'new_lead',
        rejectionReason: '',
        includesInstallation: false,
        assignedTo: actor.id,
        driveFolderId: '',
        driveFolderUrl: '',
        createdBy: actor.id,
        createdAt: now,
        updatedAt: now,
      });
      addedCount++;
    }
    writeLocalDb(db);
    return { addedCount, skippedCount: 0 };
  },

  async savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('savePushSubscription', sub);
    }
  },

  async removePushSubscription(endpoint?: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('removePushSubscription', { endpoint: endpoint ?? '' });
    }
  },

  async sendTestPush(): Promise<TestPushResult> {
    if (getConfiguredApiUrl()) {
      return postGas<TestPushResult>('sendTestPush', {});
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    db.notifications.push({
      id: uid('ntf'),
      recipientUserId: actor.id,
      type: 'system',
      title: 'Тестово известие на F CRM',
      body: 'Телефонните известия са активни! Съобщенията от екипа ще пристигат веднага на този екран.',
      linkPath: '/general-chat',
      read: false,
      createdAt: new Date().toISOString(),
    });
    writeLocalDb(db);
    return {
      subscriptionCount: 1,
      sentCount: 1,
      failedCount: 0,
      encryptedCount: 0,
      statuses: [201],
    };
  },

  async triggerBackupNow(): Promise<BackupStatus> {
    if (getConfiguredApiUrl()) {
      return postGas<BackupStatus>('triggerBackupNow', {});
    }
    const db = readLocalDb();
    const now = new Date().toISOString();
    const status: BackupStatus = {
      lastBackupAt: now,
      lastBackupUrl: '',
      backupCount: db.backupStatus.backupCount + 1,
      autoSchedule: 'Локално JSON архивиране е изтеглено',
    };
    db.backupStatus = status;
    writeLocalDb(db);
    return status;
  },

  async getEmailSenderInfo(): Promise<EmailSenderInfo> {
    // Connected mail is disabled in F CRM
    const db = readLocalDb();
    const actor = getLocalActor(db);
    return {
      senders: actor.email ? [actor.email] : [],
      defaultFrom: '',
      accountEmail: '',
      remainingQuota: 0,
      gmailAvailable: false,
      gmailWarning: 'Във F CRM няма свързана пощенска кутия.',
      defaultSenderName: 'Flexi Home',
      actorEmail: actor.email || '',
    };
  },

  async sendCustomerEmail(input: SendCustomerEmailInput): Promise<SendCustomerEmailResult> {
    void input;
    throw new Error('Във F CRM няма свързана пощенска кутия.');
  },

  async saveQuoteTemplate(input: {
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
  }): Promise<QuoteTemplate> {
    if (getConfiguredApiUrl()) {
      return postGas<QuoteTemplate>(
        'saveQuoteTemplate',
        input as unknown as Record<string, unknown>,
      );
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да редактира шаблони.');
    }
    const now = new Date().toISOString();
    const list = db.quoteTemplates ?? [];
    const idx = input.id ? list.findIndex((t) => t.id === input.id) : -1;
    const prev = idx >= 0 ? list[idx] : null;
    const saved: QuoteTemplate = {
      id: prev?.id ?? uid('qtp'),
      name: input.name.trim(),
      productGroup: input.productGroup,
      modelName: input.modelName.trim(),
      language: input.language,
      headerTitle: input.headerTitle.trim(),
      introText: input.introText.trim(),
      technicalSpecs: input.technicalSpecs.trim(),
      paymentTerms: input.paymentTerms.trim(),
      deliveryTerms: input.deliveryTerms.trim(),
      validityDays: Math.min(365, Math.max(1, Math.round(input.validityDays) || 15)),
      footerNote: input.footerNote.trim(),
      letterheadDataUrl: input.letterheadDataUrl,
      letterheadFileName: input.letterheadDataUrl ? input.letterheadFileName : '',
      letterheadDriveFileId: input.letterheadDataUrl ? (prev?.letterheadDriveFileId ?? '') : '',
      letterheadUrl: input.letterheadDataUrl ? (prev?.letterheadUrl ?? '') : '',
      createdBy: prev?.createdBy ?? actor.id,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    };
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.unshift(saved);
    }
    db.quoteTemplates = list;
    writeLocalDb(db);
    return saved;
  },

  async deleteQuoteTemplate(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteQuoteTemplate', { id });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да изтрива шаблони.');
    }
    db.quoteTemplates = (db.quoteTemplates ?? []).filter((t) => t.id !== id);
    writeLocalDb(db);
  },

  async saveCustomerProject(input: {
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
  }): Promise<CustomerProject> {
    if (getConfiguredApiUrl()) {
      return postGas<CustomerProject>(
        'saveCustomerProject',
        input as unknown as Record<string, unknown>,
      );
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да добавя проекти.');
    }
    const now = new Date().toISOString();
    const list = db.customerProjects ?? [];
    const idx = input.id ? list.findIndex((p) => p.id === input.id) : -1;
    const prev = idx >= 0 ? list[idx] : null;
    const saved: CustomerProject = {
      id: prev?.id ?? uid('prj'),
      customerId: input.customerId,
      projectName: input.projectName.trim(),
      productGroup: input.productGroup,
      modelName: input.modelName.trim(),
      country: input.country.trim(),
      city: input.city.trim(),
      deliveryAddress: input.deliveryAddress.trim(),
      stage: input.stage,
      estimatedValueEur: Math.max(0, Number(input.estimatedValueEur) || 0),
      includesInstallation: Boolean(input.includesInstallation),
      notes: input.notes.trim(),
      createdBy: prev?.createdBy ?? actor.id,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    };
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.unshift(saved);
    }
    db.customerProjects = list;
    db.activityLogs.unshift({
      id: uid('act'),
      customerId: input.customerId,
      actorId: actor.id,
      action: prev ? 'project_updated' : 'project_created',
      detail: `${prev ? 'Проектът е обновен' : 'Добавен е нов проект/поръчка'}: ${saved.projectName} (${[saved.city, saved.country].filter(Boolean).join(', ')})`,
      createdAt: now,
    });
    writeLocalDb(db);
    return saved;
  },

  async deleteCustomerProject(id: string): Promise<void> {
    if (getConfiguredApiUrl()) {
      await postGas('deleteCustomerProject', { id });
      return;
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да изтрива проекти.');
    }
    db.customerProjects = (db.customerProjects ?? []).filter((p) => p.id !== id);
    writeLocalDb(db);
  },

  async syncInboundEmailsNow(): Promise<InboundEmailSyncResult> {
    return {
      scannedMessages: 0,
      matchedCount: 0,
      outboundCount: 0,
      candidateCount: 0,
      attachmentsSaved: 0,
      gmailAvailable: false,
      warning: 'Във F CRM няма свързана пощенска кутия.',
    };
    /* disabled */
    if (getConfiguredApiUrl()) {
      return postGas<InboundEmailSyncResult>('syncInboundEmailsNow', {});
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да стартира сканиране на имейли.');
    }
    const list = db.inboundEmails ?? [];
    return {
      scannedMessages: 0,
      matchedCount: 0,
      outboundCount: 0,
      candidateCount: list.filter((e) => e.status === 'pending').length,
      attachmentsSaved: 0,
      gmailAvailable: false,
      warning: 'В локален режим сканирането на Gmail е деактивирано.',
      inboundEmails: list,
      customerEmails: db.customerEmails ?? [],
    };
  },

  async approveInboundEmail(
    input: ApproveInboundEmailInput,
  ): Promise<InboundEmailResolutionResult> {
    if (getConfiguredApiUrl()) {
      return postGas<InboundEmailResolutionResult>(
        'approveInboundEmail',
        input as unknown as Record<string, unknown>,
      );
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да одобрява кандидат имейли.');
    }
    const list = db.inboundEmails ?? [];
    const idx = list.findIndex((item) => item.id === input.id);
    if (idx === -1) throw new Error('Записът за кандидат имейл не е намерен.');
    const target = list[idx];
    if (target.status !== 'pending') {
      throw new Error('Този кандидат имейл вече е обработен.');
    }
    const now = new Date().toISOString();
    const cleanEmail = target.fromEmail.trim().toLowerCase();
    let customer = cleanEmail
      ? db.customers.find((c) => c.email.trim().toLowerCase() === cleanEmail)
      : undefined;

    if (!customer) {
      customer = {
        id: uid('cus'),
        companyName: input.companyName.trim(),
        contactName: (input.contactName ?? target.fromName).trim(),
        phone: (input.phone ?? '').trim(),
        email: cleanEmail,
        country: input.country.trim() || 'Не е посочено',
        city: (input.city ?? '').trim(),
        address: '',
        productGroup: input.productGroup,
        stage: 'new_lead',
        rejectionReason: '',
        includesInstallation: false,
        tags: [],
        assignedTo: (input.assignedTo ?? actor.id).trim(),
        driveFolderId: '',
        driveFolderUrl: '',
        createdBy: actor.id,
        createdAt: now,
        updatedAt: now,
      };
      db.customers.unshift(customer);
    } else {
      customer.updatedAt = now;
    }

    const supportedAtts = (target.attachments ?? []).filter((a) => a.supported);
    const attItems: WorkspaceItem[] = supportedAtts.map((a) => ({
      id: uid('wrk'),
      customerId: customer!.id,
      bucket: 'client_file',
      title: a.fileName,
      content: `Прикачен файл от входящ имейл — Тема: ${target.subject}`,
      color: 'ice',
      pinned: false,
      fileName: a.fileName,
      mimeType: a.mimeType,
      fileSize: a.fileSize,
      driveFileId: '',
      driveUrl: '',
      versionLabel: '',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    }));

    const emailRecord: CustomerEmailRecord = {
      id: uid('eml'),
      customerId: customer.id,
      gmailMessageId: target.gmailMessageId,
      threadId: target.threadId,
      direction: 'inbound',
      source: 'candidate_approved',
      fromName: target.fromName,
      fromEmail: cleanEmail,
      toEmail: target.toEmail,
      ccEmail: '',
      subject: target.subject || '(Имейл без тема)',
      bodyText: target.snippet,
      attachments: (target.attachments ?? []).map((a, idx) => {
        const savedMatch = attItems[idx];
        return {
          fileName: a.fileName,
          mimeType: a.mimeType,
          fileSize: a.fileSize,
          ...(savedMatch ? { workspaceItemId: savedMatch.id } : {}),
          ...(!a.supported ? { skipped: true } : {}),
        };
      }),
      sentByUserId: '',
      occurredAt: target.receivedAt || now,
      createdAt: now,
    };

    const savedItems = [...attItems];
    db.workspaceItems = [...savedItems, ...db.workspaceItems];
    db.customerEmails = [emailRecord, ...(db.customerEmails ?? [])];

    const updatedInbound: InboundEmailItem = {
      ...target,
      status: 'approved',
      matchedCustomerId: customer.id,
      processedAt: now,
    };
    list[idx] = updatedInbound;
    db.inboundEmails = list;

    const activityLog: ActivityLog = {
      id: uid('act'),
      customerId: customer.id,
      actorId: actor.id,
      action: 'Добавен клиент от имейл',
      detail: `${actor.fullName} одобри кандидат имейла като клиент (${cleanEmail})`,
      createdAt: now,
    };
    db.activityLogs.unshift(activityLog);
    writeLocalDb(db);

    return {
      inboundEmail: updatedInbound,
      customer,
      savedItems,
      emailRecord,
      activityLog,
    };
  },

  async linkInboundEmail(
    id: string,
    customerId: string,
  ): Promise<InboundEmailResolutionResult> {
    if (getConfiguredApiUrl()) {
      return postGas<InboundEmailResolutionResult>('linkInboundEmail', { id, customerId });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да свързва кандидат имейли.');
    }
    const list = db.inboundEmails ?? [];
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) throw new Error('Записът за кандидат имейл не е намерен.');
    const target = list[idx];
    if (target.status !== 'pending') {
      throw new Error('Този кандидат имейл вече е обработен.');
    }
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) throw new Error('Избраният клиент не е намерен.');

    const now = new Date().toISOString();
    customer.updatedAt = now;

    const supportedAtts = (target.attachments ?? []).filter((a) => a.supported);
    const attItems: WorkspaceItem[] = supportedAtts.map((a) => ({
      id: uid('wrk'),
      customerId: customer.id,
      bucket: 'client_file',
      title: a.fileName,
      content: `Прикачен файл от входящ имейл — Тема: ${target.subject}`,
      color: 'ice',
      pinned: false,
      fileName: a.fileName,
      mimeType: a.mimeType,
      fileSize: a.fileSize,
      driveFileId: '',
      driveUrl: '',
      versionLabel: '',
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    }));

    const emailRecord: CustomerEmailRecord = {
      id: uid('eml'),
      customerId: customer.id,
      gmailMessageId: target.gmailMessageId,
      threadId: target.threadId,
      direction: 'inbound',
      source: 'candidate_linked',
      fromName: target.fromName,
      fromEmail: target.fromEmail,
      toEmail: target.toEmail,
      ccEmail: '',
      subject: target.subject || '(Имейл без тема)',
      bodyText: target.snippet,
      attachments: (target.attachments ?? []).map((a, idx) => {
        const savedMatch = attItems[idx];
        return {
          fileName: a.fileName,
          mimeType: a.mimeType,
          fileSize: a.fileSize,
          ...(savedMatch ? { workspaceItemId: savedMatch.id } : {}),
          ...(!a.supported ? { skipped: true } : {}),
        };
      }),
      sentByUserId: '',
      occurredAt: target.receivedAt || now,
      createdAt: now,
    };

    const savedItems = [...attItems];
    db.workspaceItems = [...savedItems, ...db.workspaceItems];
    db.customerEmails = [emailRecord, ...(db.customerEmails ?? [])];

    const updatedInbound: InboundEmailItem = {
      ...target,
      status: 'linked',
      matchedCustomerId: customer.id,
      processedAt: now,
    };
    list[idx] = updatedInbound;
    db.inboundEmails = list;

    const activityLog: ActivityLog = {
      id: uid('act'),
      customerId: customer.id,
      actorId: actor.id,
      action: 'Входящ имейл е свързан',
      detail: `${actor.fullName} свърза имейла ${target.fromEmail} към клиента`,
      createdAt: now,
    };
    db.activityLogs.unshift(activityLog);
    writeLocalDb(db);

    return {
      inboundEmail: updatedInbound,
      customer,
      savedItems,
      emailRecord,
      activityLog,
    };
  },

  async dismissInboundEmail(id: string): Promise<{ inboundEmail: InboundEmailItem }> {
    if (getConfiguredApiUrl()) {
      return postGas<{ inboundEmail: InboundEmailItem }>('dismissInboundEmail', { id });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да игнорира кандидат имейли.');
    }
    const list = db.inboundEmails ?? [];
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) throw new Error('Записът за кандидат имейл не е намерен.');
    const updated: InboundEmailItem = {
      ...list[idx],
      status: 'dismissed',
      processedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    db.inboundEmails = list;
    writeLocalDb(db);
    return { inboundEmail: updated };
  },

  async markEmailNotSpam(
    kind: 'candidate' | 'email',
    id: string,
  ): Promise<{ movedInGmail?: boolean; inboundEmail?: InboundEmailItem; customerEmail?: CustomerEmailRecord }> {
    if (getConfiguredApiUrl()) {
      return postGas('markEmailNotSpam', { kind, id });
    }
    const db = readLocalDb();
    const actor = getLocalActor(db);
    if (actor.role === 'VIEWER') {
      throw new Error('Ролята „Наблюдател“ не може да променя статуса на имейли.');
    }
    if (kind === 'candidate') {
      const list = db.inboundEmails ?? [];
      const idx = list.findIndex((item) => item.id === id);
      if (idx === -1) throw new Error('Записът за кандидат имейл не е намерен.');
      const updated: InboundEmailItem = { ...list[idx], isSpam: false };
      list[idx] = updated;
      db.inboundEmails = list;
      writeLocalDb(db);
      return { movedInGmail: false, inboundEmail: updated };
    }
    const emails = db.customerEmails ?? [];
    const idx = emails.findIndex((em) => em.id === id);
    if (idx === -1) throw new Error('Записът за имейл не е намерен.');
    const updated: CustomerEmailRecord = { ...emails[idx], isSpam: false };
    emails[idx] = updated;
    db.customerEmails = emails;
    writeLocalDb(db);
    return { movedInGmail: false, customerEmail: updated };
  },

  exportLocalSnapshotJson(): string {
    const db = readLocalDb();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        brand: 'Flexi Home — F CRM',
        users: db.users.map(stripUserSecrets),
        customers: db.customers,
        quoteTemplates: db.quoteTemplates ?? [],
        customerProjects: db.customerProjects ?? [],
        inboundEmails: db.inboundEmails ?? [],
        customerEmails: db.customerEmails ?? [],
        workspaceItems: db.workspaceItems,
        itemComments: db.itemComments,
        pricingItems: db.pricingItems,
        logisticsPayments: db.logisticsPayments,
        customerMessages: db.customerMessages,
        tasks: db.tasks,
        calendarEvents: db.calendarEvents,
        managementJournal: db.managementJournal,
      },
      null,
      2,
    );
  },
};
