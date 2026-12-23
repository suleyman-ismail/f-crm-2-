import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCachedSnapshot,
  clearMutationQueue,
  computeScopeKey,
  readCachedSnapshot,
  readMutationQueue,
  remapTempIdInQueue,
  secureUid,
  writeCachedSnapshot,
  writeMutationQueue,
  type QueuedMutation,
} from '@/data/syncCache';
import type { BootstrapPayload } from '@/types/crm';

function makeSamplePayload(): BootstrapPayload {
  return {
    user: {
      id: 'usr_1',
      username: 'admin',
      fullName: 'Süleyman',
      email: 'export@kadnargroup.com',
      role: 'SUPER_ADMIN',
      canViewCosts: true,
      active: true,
      createdAt: '2026-12-21T00:00:00Z',
    },
    users: [],
    customers: [],
    workspaceItems: [
      {
        id: 'wrk_1',
        customerId: 'cus_1',
        bucket: 'client_file',
        title: 'Foto',
        content: '',
        color: 'white',
        pinned: false,
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        fileSize: 500_000,
        driveFileId: 'drv_1',
        driveUrl: 'https://drive.google.com/file/d/drv_1/view',
        previewDataUrl: `data:image/jpeg;base64,${'A'.repeat(120_000)}`,
        versionLabel: '',
        createdBy: 'usr_1',
        createdAt: '2026-12-21T00:00:00Z',
        updatedAt: '2026-12-21T00:00:00Z',
      },
    ],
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
      autoSchedule: 'Her gece 03:00 (Google Drive)',
    },
    vapidPublicKey: '',
  };
}

describe('syncCache', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('scopes snapshot cache to (apiUrl, token) and strips oversized inline previews', () => {
    const apiUrl = 'https://script.google.com/macros/s/demo/exec';
    writeCachedSnapshot(apiUrl, 'token_user_a', makeSamplePayload(), {
      version: 5,
      domainVersions: { customers: 5 },
      roleKey: 'SUPER_ADMIN:1:usr_1',
    });

    const hitA = readCachedSnapshot(apiUrl, 'token_user_a');
    expect(hitA?.syncMeta?.version).toBe(5);
    expect(hitA?.payload.workspaceItems[0].previewDataUrl).toBeUndefined();

    // Different token must NEVER read User A's cached snapshot
    expect(readCachedSnapshot(apiUrl, 'token_user_b')).toBeNull();

    clearCachedSnapshot();
    expect(readCachedSnapshot(apiUrl, 'token_user_a')).toBeNull();
  });

  it('remaps temporary entity IDs across chained queued mutations and clears cleanly', () => {
    const apiUrl = 'https://script.google.com/macros/s/demo/exec';
    const token = 'token_user_a';
    const scopeKey = computeScopeKey(apiUrl, token);
    const queue: QueuedMutation[] = [
      {
        id: 'mut_1',
        scopeKey,
        action: 'toggleTask',
        payload: { id: 'tmp_tsk_abc', completed: true },
        createdAt: '2026-12-21T00:00:00Z',
        attempts: 0,
      },
      {
        id: 'mut_2',
        scopeKey,
        action: 'addItemComment',
        payload: { itemId: 'tmp_wrk_xyz', customerId: 'cus_1', body: 'Test' },
        createdAt: '2026-12-21T00:00:01Z',
        attempts: 0,
      },
    ];

    const remapped = remapTempIdInQueue(queue, 'tmp_tsk_abc', 'tsk_real_99');
    expect(remapped[0].payload.id).toBe('tsk_real_99');
    expect(remapped[1].payload.itemId).toBe('tmp_wrk_xyz');

    const withCustomer: QueuedMutation[] = [
      {
        id: 'mut_3',
        scopeKey,
        action: 'saveTask',
        payload: { customerId: 'tmp_cus_111', title: 'Ara' },
        createdAt: '2026-12-21T00:00:02Z',
        attempts: 0,
      },
    ];
    const remappedCus = remapTempIdInQueue(withCustomer, 'tmp_cus_111', 'cus_real_77');
    expect(remappedCus[0].payload.customerId).toBe('cus_real_77');

    writeMutationQueue(remapped);
    expect(readMutationQueue(apiUrl, token)).toHaveLength(2);
    expect(readMutationQueue(apiUrl, 'other_token')).toHaveLength(0);

    clearMutationQueue();
    expect(readMutationQueue(apiUrl, token)).toHaveLength(0);
  });

  it('generates distinct prefixed IDs using secureUid', () => {
    const a = secureUid('tst');
    const b = secureUid('tst');
    expect(a.startsWith('tst_')).toBe(true);
    expect(b.startsWith('tst_')).toBe(true);
    expect(a).not.toBe(b);
  });

  it('caps cached quote template letterhead images to protect localStorage quota', () => {
    const apiUrl = 'https://script.google.com/macros/s/demo/exec';
    const bigImg = `data:image/jpeg;base64,${'B'.repeat(40_000)}`;
    const payload = makeSamplePayload();
    payload.quoteTemplates = Array.from({ length: 12 }, (_, idx) => ({
      id: `qtp_${idx}`,
      name: `Şablon ${idx}`,
      productGroup: 'flatpack_container' as const,
      modelName: `Model ${idx}`,
      language: 'en' as const,
      headerTitle: 'PROFORMA',
      introText: '',
      technicalSpecs: '',
      paymentTerms: '',
      deliveryTerms: '',
      validityDays: 15,
      footerNote: '',
      letterheadDataUrl: bigImg,
      letterheadFileName: `antet_${idx}.jpg`,
      letterheadDriveFileId: '',
      letterheadUrl: '',
      createdBy: 'usr_1',
      createdAt: '2026-12-21T00:00:00Z',
      updatedAt: '2026-12-21T00:00:00Z',
    }));

    writeCachedSnapshot(apiUrl, 'token_tpl', payload, null);
    const cached = readCachedSnapshot(apiUrl, 'token_tpl');
    expect(cached?.payload.quoteTemplates).toHaveLength(12);
    const keptCount = (cached?.payload.quoteTemplates ?? []).filter(
      (t) => t.letterheadDataUrl.length > 0,
    ).length;
    const strippedCount = (cached?.payload.quoteTemplates ?? []).filter(
      (t) => t.letterheadDataUrl === '',
    ).length;
    expect(keptCount).toBeGreaterThan(0);
    expect(strippedCount).toBeGreaterThan(0);
  });
});
