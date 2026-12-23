import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  crmApi,
  setConfiguredApiUrl,
  setStoredToken,
} from '@/data/apiClient';
import {
  clearCachedSnapshot,
  clearMutationQueue,
  readCachedSnapshot,
  readMutationQueue,
} from '@/data/syncCache';
import { APP_VERSION, CHANGELOG_RELEASES } from '@/domain/constants';
import { resetAsyncRuntimeState, useCrmStore } from '@/store/useCrmStore';
import type { Customer, UserProfile, WorkspaceItem } from '@/types/crm';

const API_URL = 'https://script.google.com/macros/s/test-deploy/exec';

const USER_A: UserProfile = {
  id: 'usr_a',
  username: 'alice',
  fullName: 'Alice Admin',
  email: 'alice@kadnargroup.com',
  role: 'SUPER_ADMIN',
  canViewCosts: true,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const USER_B: UserProfile = {
  id: 'usr_b',
  username: 'bob',
  fullName: 'Bob Sales',
  email: 'bob@kadnargroup.com',
  role: 'SALES',
  canViewCosts: false,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const BASE_CUSTOMER: Customer = {
  id: 'cus_1',
  companyName: 'Rhein Prefab GmbH',
  contactName: 'Markus',
  phone: '+491701112233',
  email: 'markus@rhein.de',
  country: 'Almanya',
  city: 'Köln',
  address: '',
  productGroup: 'light_steel',
  stage: 'quote_sent',
  rejectionReason: '',
  includesInstallation: false,
  assignedTo: 'usr_a',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_a',
  createdAt: '2026-12-20T00:00:00Z',
  updatedAt: '2026-12-20T00:00:00Z',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 16; i += 1) {
    await Promise.resolve();
  }
}

describe('useCrmStore v1.3.3 safety & sync invariants', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    clearCachedSnapshot();
    clearMutationQueue();
    resetAsyncRuntimeState();
    setConfiguredApiUrl(API_URL);
    setStoredToken('tok_user_a');
    useCrmStore.setState({
      initialized: true,
      loading: false,
      syncing: false,
      pendingSyncCount: 0,
      toasts: [],
      user: USER_A,
      users: [USER_A, USER_B],
      customers: [BASE_CUSTOMER],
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
    });
  });

  afterEach(() => {
    resetAsyncRuntimeState();
    localStorage.clear();
  });

  it('P1: isolates background file upload after logout and login as another user', async () => {
    const uploadDef = deferred<WorkspaceItem>();
    vi.spyOn(crmApi, 'uploadWorkspaceFile').mockReturnValue(uploadDef.promise);
    vi.spyOn(crmApi, 'logout').mockImplementation(async () => {
      setStoredToken('');
    });

    await useCrmStore.getState().uploadWorkspaceFile({
      customerId: 'cus_1',
      bucket: 'client_file',
      title: 'Gizli Proje Planı',
      content: '',
      color: 'white',
      pinned: false,
      fileName: 'gizli-proje.pdf',
      mimeType: 'application/pdf',
      fileSize: 1200,
      base64Data: 'JVBERi0xLjQ=',
    });

    // Optimistic card is visible in live memory, NOT persisted as a ghost card in snapshot
    expect(useCrmStore.getState().workspaceItems).toHaveLength(1);
    expect(useCrmStore.getState().pendingSyncCount).toBe(1);
    const snapMidUpload = readCachedSnapshot(API_URL, 'tok_user_a');
    expect(snapMidUpload?.payload.workspaceItems ?? []).toHaveLength(0);

    // User A logs out, then User B signs in
    await useCrmStore.getState().logout();
    setStoredToken('tok_user_b');
    useCrmStore.setState({
      user: USER_B,
      customers: [],
      workspaceItems: [],
      toasts: [],
      pendingSyncCount: 0,
    });

    // User A's in-flight upload finishes late
    uploadDef.resolve({
      id: 'wrk_real_a',
      customerId: 'cus_1',
      bucket: 'client_file',
      title: 'Gizli Proje Planı',
      content: '',
      color: 'white',
      pinned: false,
      fileName: 'gizli-proje.pdf',
      mimeType: 'application/pdf',
      fileSize: 1200,
      driveFileId: 'drv_a',
      driveUrl: 'https://drive.google.com/file/d/drv_a/view',
      versionLabel: '',
      createdBy: 'usr_a',
      createdAt: '2026-12-21T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    });
    await flushMicrotasks();

    // User B's state, toasts, pendingSyncCount, and cached snapshot must remain completely clean
    expect(useCrmStore.getState().workspaceItems).toHaveLength(0);
    expect(useCrmStore.getState().pendingSyncCount).toBe(0);
    expect(useCrmStore.getState().toasts).toHaveLength(0);
    expect(readCachedSnapshot(API_URL, 'tok_user_b')).toBeNull();
  });

  it('P2-a: rejects waiting file uploads immediately when createCustomer fails on server', async () => {
    const createDef = deferred<unknown>();
    vi.spyOn(crmApi, 'executeRemoteAction').mockImplementation(() => createDef.promise);
    vi.spyOn(crmApi, 'bootstrap').mockResolvedValue({
      user: USER_A,
      users: [USER_A],
      customers: [BASE_CUSTOMER],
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
      backupStatus: { lastBackupAt: '', lastBackupUrl: '', backupCount: 0, autoSchedule: '' },
      vapidPublicKey: '',
    });
    const uploadSpy = vi.spyOn(crmApi, 'uploadWorkspaceFile');

    const tempCustomer = await useCrmStore.getState().createCustomer({
      companyName: 'Reddedilecek Firma',
      contactName: 'Test',
      phone: '+49123456',
      email: '',
      country: 'Almanya',
      city: 'Berlin',
      address: '',
      productGroup: 'light_steel',
      stage: 'new_lead',
      rejectionReason: '',
      includesInstallation: false,
      assignedTo: 'usr_a',
    });

    await useCrmStore.getState().uploadWorkspaceFile({
      customerId: tempCustomer.id,
      bucket: 'client_file',
      title: 'Bekleyen Çizim',
      content: '',
      color: 'white',
      pinned: false,
      fileName: 'cizim.dwg',
      mimeType: 'application/acad',
      fileSize: 512,
      base64Data: 'QUJD',
    });

    expect(useCrmStore.getState().workspaceItems).toHaveLength(1);
    expect(useCrmStore.getState().pendingSyncCount).toBe(2);

    // Server permanently rejects createCustomer
    createDef.reject(new Error('Yetkisiz işlem'));
    await flushMicrotasks();

    // Waiting upload must fail immediately without calling uploadWorkspaceFile with tmp_cus_...
    expect(uploadSpy).not.toHaveBeenCalled();
    expect(useCrmStore.getState().workspaceItems).toHaveLength(0);
    expect(useCrmStore.getState().pendingSyncCount).toBe(0);
  });

  it('P2-b: flushPendingQueue preserves bgUploadCount in pendingSyncCount', async () => {
    const uploadDef = deferred<WorkspaceItem>();
    const actionDef = deferred<unknown>();
    vi.spyOn(crmApi, 'uploadWorkspaceFile').mockReturnValue(uploadDef.promise);
    vi.spyOn(crmApi, 'executeRemoteAction').mockReturnValue(actionDef.promise);
    vi.spyOn(crmApi, 'bootstrap').mockResolvedValue({
      user: USER_A,
      unchanged: true,
    });

    await useCrmStore.getState().uploadWorkspaceFile({
      customerId: 'cus_1',
      bucket: 'our_doc',
      title: 'Teklif PDF',
      content: '',
      color: 'white',
      pinned: false,
      fileName: 'teklif.pdf',
      mimeType: 'application/pdf',
      fileSize: 800,
      base64Data: 'JVBERi0=',
    });
    expect(useCrmStore.getState().pendingSyncCount).toBe(1);

    await useCrmStore.getState().updateCustomer('cus_1', { city: 'Münih' });
    expect(useCrmStore.getState().pendingSyncCount).toBe(2);

    // Complete queued mutation while upload is still in flight
    actionDef.resolve({});
    await flushMicrotasks();
    expect(useCrmStore.getState().pendingSyncCount).toBe(1);

    // Now finish upload
    uploadDef.resolve({
      id: 'wrk_real_2',
      customerId: 'cus_1',
      bucket: 'our_doc',
      title: 'Teklif PDF',
      content: '',
      color: 'white',
      pinned: false,
      fileName: 'teklif.pdf',
      mimeType: 'application/pdf',
      fileSize: 800,
      driveFileId: 'drv_2',
      driveUrl: 'https://drive.google.com/file/d/drv_2/view',
      versionLabel: '',
      createdBy: 'usr_a',
      createdAt: '2026-12-21T10:00:00Z',
      updatedAt: '2026-12-21T10:00:00Z',
    });
    await flushMicrotasks();
    expect(useCrmStore.getState().pendingSyncCount).toBe(0);
    const snapAfter = readCachedSnapshot(API_URL, 'tok_user_a');
    expect(snapAfter?.payload.workspaceItems.some((w) => w.id === 'wrk_real_2')).toBe(true);
  });

  it('P3-b: undoing in_installation also restores includesInstallation back to false', async () => {
    const execDef = deferred<unknown>();
    vi.spyOn(crmApi, 'executeRemoteAction').mockReturnValue(execDef.promise);

    await useCrmStore.getState().updateCustomerStage('cus_1', 'in_installation', '');
    expect(useCrmStore.getState().customers[0].stage).toBe('in_installation');
    expect(useCrmStore.getState().customers[0].includesInstallation).toBe(true);

    const undoToast = useCrmStore
      .getState()
      .toasts.find((t) => t.actionLabel === 'Отмени' && typeof t.onAction === 'function');
    expect(undoToast).toBeDefined();

    undoToast?.onAction?.();
    await flushMicrotasks();

    expect(useCrmStore.getState().customers[0].stage).toBe('quote_sent');
    expect(useCrmStore.getState().customers[0].includesInstallation).toBe(false);

    const queued = readMutationQueue(API_URL, 'tok_user_a');
    const lastUpdate = [...queued].reverse().find((m) => m.action === 'updateCustomer');
    expect(lastUpdate?.payload.includesInstallation).toBe(false);
  });

  it('v1.3.4: deleteCustomer optimistically removes all related child records', async () => {
    vi.spyOn(crmApi, 'executeRemoteAction').mockReturnValue(deferred<unknown>().promise);
    useCrmStore.setState({
      workspaceItems: [
        {
          id: 'wrk_1',
          customerId: 'cus_1',
          bucket: 'note',
          title: 'Not',
          content: 'Test',
          color: 'white',
          pinned: false,
          fileName: '',
          mimeType: '',
          fileSize: 0,
          driveFileId: '',
          driveUrl: '',
          versionLabel: '',
          createdBy: 'usr_a',
          createdAt: '2026-12-21T00:00:00Z',
          updatedAt: '2026-12-21T00:00:00Z',
        },
        {
          id: 'wrk_other',
          customerId: 'cus_other',
          bucket: 'note',
          title: 'Diğer',
          content: '',
          color: 'white',
          pinned: false,
          fileName: '',
          mimeType: '',
          fileSize: 0,
          driveFileId: '',
          driveUrl: '',
          versionLabel: '',
          createdBy: 'usr_a',
          createdAt: '2026-12-21T00:00:00Z',
          updatedAt: '2026-12-21T00:00:00Z',
        },
      ],
      tasks: [
        {
          id: 'tsk_1',
          customerId: 'cus_1',
          title: 'Silinecek görev',
          notes: '',
          dueAt: '2026-12-22T10:00',
          assignedTo: 'usr_a',
          notifyUsers: [],
          completed: false,
          completedAt: '',
          createdBy: 'usr_a',
          createdAt: '2026-12-21T00:00:00Z',
        },
      ],
      customerMessages: [
        {
          id: 'msg_1',
          customerId: 'cus_1',
          authorId: 'usr_a',
          body: 'Merhaba',
          mentions: [],
          readBy: ['usr_a'],
          createdAt: '2026-12-21T00:00:00Z',
        },
      ],
      notifications: [
        {
          id: 'ntf_cus1_root',
          recipientUserId: 'usr_a',
          type: 'stage_change',
          title: 'Aşama',
          body: 'Detay',
          linkPath: '/customer/cus_1',
          read: false,
          createdAt: '2026-12-21T00:00:00Z',
        },
        {
          id: 'ntf_cus1_chat',
          recipientUserId: 'usr_a',
          type: 'chat_message',
          title: 'Mesaj',
          body: 'Detay',
          linkPath: '/customer/cus_1?chat=1',
          read: false,
          createdAt: '2026-12-21T00:00:00Z',
        },
        {
          id: 'ntf_cus10_prefix',
          recipientUserId: 'usr_a',
          type: 'stage_change',
          title: 'Başka Müşteri',
          body: 'Detay',
          linkPath: '/customer/cus_10',
          read: false,
          createdAt: '2026-12-21T00:00:00Z',
        },
        {
          id: 'ntf_tasks',
          recipientUserId: 'usr_a',
          type: 'task_assigned',
          title: 'Genel Görev',
          body: 'Detay',
          linkPath: '/tasks',
          read: false,
          createdAt: '2026-12-21T00:00:00Z',
        },
      ],
    });

    await useCrmStore.getState().deleteCustomer('cus_1');
    expect(useCrmStore.getState().customers).toHaveLength(0);
    expect(useCrmStore.getState().workspaceItems.map((w) => w.id)).toEqual(['wrk_other']);
    expect(useCrmStore.getState().tasks).toHaveLength(0);
    expect(useCrmStore.getState().customerMessages).toHaveLength(0);
    expect(useCrmStore.getState().notifications.map((n) => n.id)).toEqual([
      'ntf_cus10_prefix',
      'ntf_tasks',
    ]);
  });

  it('P2-c & P3-a: version metadata, changelog entries and sw.js HTML network-first stay in sync', () => {
    const rootDir = path.resolve(__dirname, '../../..');
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
      version: string;
    };
    const versionJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'public/version.json'), 'utf8'),
    ) as { version: string };
    const swSrc = fs.readFileSync(path.join(rootDir, 'public/sw.js'), 'utf8');

    expect(APP_VERSION).toBe('1.2.0');
    expect(pkg.version).toBe(APP_VERSION);
    expect(versionJson.version).toBe(APP_VERSION);
    expect(swSrc).toContain(`const CACHE_NAME = 'f-crm-v${APP_VERSION}'`);
    expect(swSrc).toContain("event.request.mode === 'navigate'");
    expect(swSrc).toContain("cache: 'no-cache'");
    expect(swSrc).toContain("cache: 'no-store'");

    const versions = CHANGELOG_RELEASES.map((r) => r.version);
    expect(versions).toContain('1.1.0');
    expect(versions).toContain('1.0.0');
  });

  it('opens customer in preview modal without changing activeTab and expands cleanly to full page', () => {
    useCrmStore.setState({ activeTab: 'dashboard', selectedCustomerId: null, customerViewMode: 'modal' });

    useCrmStore.getState().openCustomer('cus_preview_1');
    expect(useCrmStore.getState().selectedCustomerId).toBe('cus_preview_1');
    expect(useCrmStore.getState().customerViewMode).toBe('modal');
    expect(useCrmStore.getState().activeTab).toBe('dashboard');

    useCrmStore.getState().expandCustomerToPage();
    expect(useCrmStore.getState().selectedCustomerId).toBe('cus_preview_1');
    expect(useCrmStore.getState().customerViewMode).toBe('page');
    expect(useCrmStore.getState().activeTab).toBe('customers');

    useCrmStore.getState().closeCustomer();
    expect(useCrmStore.getState().selectedCustomerId).toBeNull();
    expect(useCrmStore.getState().customerViewMode).toBe('modal');
  });

  it('preserves optimistic message pin/reactions and customer pin/cardColor when temp IDs reconcile', async () => {
    const msgDef = deferred<unknown>();
    vi.spyOn(crmApi, 'executeRemoteAction').mockImplementation((action, payload) => {
      if (action === 'sendCustomerMessage') return msgDef.promise;
      return Promise.resolve({ ok: true, ...payload });
    });
    vi.spyOn(crmApi, 'bootstrap').mockResolvedValue({
      user: USER_A,
      unchanged: true,
    });

    await useCrmStore.getState().sendCustomerMessage('cus_1', 'Önemli sevkiyat notu', []);
    const tempMsg = useCrmStore.getState().customerMessages[0];
    expect(tempMsg.id).toMatch(/^tmp_msg_/);

    // Optimistically pin and react while sendCustomerMessage is still in flight
    await useCrmStore.getState().toggleCustomerMessagePin(tempMsg.id, true);
    await useCrmStore.getState().toggleCustomerMessageReaction(tempMsg.id, '✅');

    // Queued follow-up mutations currently reference tempMsg.id
    const queueBefore = readMutationQueue(API_URL, 'tok_user_a');
    expect(queueBefore).toHaveLength(3);

    // Resolve server message creation (which originally returned pinned: false, reactions: {})
    msgDef.resolve({
      id: 'msg_server_99',
      customerId: 'cus_1',
      authorId: 'usr_a',
      body: 'Önemli sevkiyat notu',
      mentions: [],
      readBy: ['usr_a'],
      reactions: {},
      pinned: false,
      createdAt: '2026-12-22T12:10:00Z',
    });

    await flushMicrotasks();

    const reconciledMsg = useCrmStore.getState().customerMessages[0];
    expect(reconciledMsg.id).toBe('msg_server_99');
    expect(reconciledMsg.pinned).toBe(true);
    expect(reconciledMsg.reactions?.['✅']).toEqual(['usr_a']);

    // Customer card color & pin also update optimistically
    await useCrmStore.getState().updateCustomerCardColor('cus_1', 'sky');
    await useCrmStore.getState().toggleCustomerPin('cus_1', true);
    const updatedCus = useCrmStore.getState().customers.find((c) => c.id === 'cus_1')!;
    expect(updatedCus.cardColor).toBe('sky');
    expect(updatedCus.pinned).toBe(true);
  });
});
