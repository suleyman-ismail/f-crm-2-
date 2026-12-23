import { describe, expect, it } from 'vitest';
import {
  buildCustomerTimeline,
  countCustomerTimelineByKind,
  filterCustomerTimeline,
} from '@/domain/customerTimeline';
import type {
  ActivityLog,
  CustomerEmailRecord,
  CustomerProject,
  CustomerTask,
  UserProfile,
  WorkspaceItem,
} from '@/types/crm';

const USERS: UserProfile[] = [
  {
    id: 'u1',
    username: 'suleyman',
    fullName: 'Süleyman İsmail',
    email: 'suleyman@kadnargroup.com',
    role: 'SUPER_ADMIN',
    canViewCosts: true,
    active: true,
    createdAt: '2026-01-01T00:00:00Z',
  },
];

describe('customerTimeline', () => {
  it('strictly isolates entries by customerId and sorts newest-first with deterministic #N email badges', () => {
    const activityLogs: ActivityLog[] = [
      {
        id: 'act1',
        customerId: 'c1',
        actorId: 'u1',
        action: 'stage_change',
        detail: 'Yeni Müşteri → Teklif Hazırlanıyor',
        createdAt: '2026-12-20T10:00:00Z',
      },
      {
        id: 'act-other',
        customerId: 'c2',
        actorId: 'u1',
        action: 'stage_change',
        detail: 'Başka müşteri kaydı',
        createdAt: '2026-12-22T12:00:00Z',
      },
    ];

    const customerEmails: CustomerEmailRecord[] = [
      {
        id: 'em1',
        customerId: 'c1',
        direction: 'inbound',
        fromEmail: 'buyer@acme.com',
        fromName: 'Acme Buyer',
        toEmail: 'export@kadnargroup.com',
        ccEmail: '',
        subject: 'İlk talep',
        bodyText: 'LGS teklif ricası',
        attachments: [{ fileName: 'plan.dwg', mimeType: 'application/acad', fileSize: 1200 }],
        source: 'gmail_sync',
        gmailMessageId: 'g1',
        threadId: 't1',
        sentByUserId: '',
        occurredAt: '2026-12-19T09:00:00Z',
        createdAt: '2026-12-19T09:00:00Z',
      },
      {
        id: 'em2',
        customerId: 'c1',
        direction: 'outbound',
        fromEmail: 'export@kadnargroup.com',
        fromName: 'Süleyman İsmail',
        toEmail: 'buyer@acme.com',
        ccEmail: '',
        subject: 'Teklif gönderimi',
        bodyText: 'PDF ektedir',
        attachments: [],
        source: 'kcrm_send',
        gmailMessageId: 'g2',
        threadId: 't1',
        sentByUserId: 'u1',
        occurredAt: '2026-12-22T09:00:00Z',
        createdAt: '2026-12-22T09:00:00Z',
      },
      {
        id: 'em-other',
        customerId: 'c2',
        direction: 'inbound',
        fromEmail: 'other@example.com',
        fromName: 'Other',
        toEmail: 'export@kadnargroup.com',
        ccEmail: '',
        subject: 'Sızmamalı',
        bodyText: 'Gizli',
        attachments: [],
        source: 'gmail_sync',
        gmailMessageId: 'g3',
        threadId: 't3',
        sentByUserId: '',
        occurredAt: '2026-12-22T11:00:00Z',
        createdAt: '2026-12-22T11:00:00Z',
      },
    ];

    const workspaceItems: WorkspaceItem[] = [
      {
        id: 'w1',
        customerId: 'c1',
        bucket: 'note',
        title: 'Telefon görüşmesi',
        content: 'Teslimat Mart ayında istendi.',
        color: 'white',
        pinned: false,
        fileName: '',
        mimeType: '',
        fileSize: 0,
        driveFileId: '',
        driveUrl: '',
        versionLabel: '',
        createdBy: 'u1',
        createdAt: '2026-12-21T08:00:00Z',
        updatedAt: '2026-12-21T08:00:00Z',
      },
      {
        id: 'w2',
        customerId: 'c1',
        bucket: 'our_doc',
        title: 'Rev2 Teklif PDF',
        content: '',
        color: 'white',
        pinned: false,
        fileName: 'Acme-Teklif-Rev2.pdf',
        mimeType: 'application/pdf',
        fileSize: 2048,
        driveFileId: 'd1',
        driveUrl: 'https://drive.google.com/file/d/d1/view',
        versionLabel: 'v2',
        createdBy: 'u1',
        createdAt: '2026-12-21T15:00:00Z',
        updatedAt: '2026-12-21T15:00:00Z',
      },
    ];

    const tasks: CustomerTask[] = [
      {
        id: 't1',
        customerId: 'c1',
        title: '3. gün takip araması',
        notes: 'Fiyat geri dönüşü sorulacak',
        dueAt: '2026-12-25T10:00',
        assignedTo: 'u1',
        notifyUsers: ['u1'],
        completed: false,
        completedAt: '',
        createdBy: 'u1',
        createdAt: '2026-12-22T09:30:00Z',
      },
    ];

    const customerProjects: CustomerProject[] = [
      {
        id: 'p1',
        customerId: 'c1',
        projectName: 'Plovdiv Depo 400m²',
        productGroup: 'light_steel',
        modelName: 'LGS-400',
        country: 'Bulgaristan',
        city: 'Plovdiv',
        deliveryAddress: '',
        stage: 'quote_preparing',
        estimatedValueEur: 85000,
        includesInstallation: false,
        notes: 'Ana çelik karkas projesi',
        createdBy: 'u1',
        createdAt: '2026-12-18T10:00:00Z',
        updatedAt: '2026-12-18T10:00:00Z',
      },
    ];

    const entries = buildCustomerTimeline({
      customerId: 'c1',
      activityLogs,
      customerEmails,
      workspaceItems,
      tasks,
      customerProjects,
      users: USERS,
    });

    expect(entries).toHaveLength(7);
    expect(entries.every((e) => e.customerId === 'c1')).toBe(true);
    expect(entries.map((e) => e.id)).toEqual([
      'task:t1',
      'email:em2',
      'file:w2',
      'note:w1',
      'activity:act1',
      'email:em1',
      'project:p1',
    ]);

    const email2 = entries.find((e) => e.id === 'email:em2');
    const email1 = entries.find((e) => e.id === 'email:em1');
    expect(email2?.badge).toBe('#2 Изходящ');
    expect(email1?.badge).toBe('#1 Входящ');
    expect(email1?.meta).toBe('1 приложение');

    const counts = countCustomerTimelineByKind(entries);
    expect(counts).toEqual({
      all: 7,
      activity: 1,
      email: 2,
      note: 1,
      file: 1,
      task: 1,
      project: 1,
    });

    expect(filterCustomerTimeline(entries, 'email')).toHaveLength(2);
    expect(filterCustomerTimeline(entries, 'note').map((e) => e.targetTab)).toEqual(['notes']);
  });
});
