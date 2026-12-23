import { describe, expect, it } from 'vitest';
import { getVisibleStages } from '@/domain/constants';
import { parseImportRows } from '@/domain/excelImport';
import { computeNextQuoteVersion } from '@/domain/pdfQuote';
import { canSeeCalendarEvent, canViewCosts, canWrite } from '@/domain/permissions';
import type { CalendarEvent, Customer, UserProfile, WorkspaceItem } from '@/types/crm';

const superAdmin: UserProfile = {
  id: 'u1',
  username: 'admin',
  fullName: 'Yönetici',
  email: 'admin@kadnargroup.com',
  role: 'SUPER_ADMIN',
  canViewCosts: true,
  active: true,
  createdAt: '',
};

const salesNoCost: UserProfile = {
  id: 'u2',
  username: 'sales1',
  fullName: 'Satış 1',
  email: 'sales1@kadnargroup.com',
  role: 'SALES',
  canViewCosts: false,
  active: true,
  createdAt: '',
};

const viewer: UserProfile = {
  id: 'u3',
  username: 'viewer1',
  fullName: 'İzleyici',
  email: '',
  role: 'VIEWER',
  canViewCosts: false,
  active: true,
  createdAt: '',
};

describe('RBAC, Pipeline Stages, Calendar Visibility & Excel Dedup', () => {
  it('enforces cost visibility and write permissions strictly', () => {
    expect(canViewCosts(superAdmin)).toBe(true);
    expect(canViewCosts(salesNoCost)).toBe(false);
    expect(canWrite(salesNoCost)).toBe(true);
    expect(canWrite(viewer)).toBe(false);
  });

  it('shows Montajda stage only when includesInstallation is enabled', () => {
    const supplyOnly = getVisibleStages(false).map((s) => s.id);
    const withInstall = getVisibleStages(true).map((s) => s.id);
    expect(supplyOnly).not.toContain('in_installation');
    expect(withInstall).toContain('in_installation');
  });

  it('restricts targeted calendar events to chosen users only', () => {
    const privateEvent: CalendarEvent = {
      id: 'e1',
      title: 'Yönetim Görüşmesi',
      type: 'team_meeting',
      customerId: '',
      startAt: '2026-12-22T10:00',
      endAt: '',
      description: '',
      visibleTo: ['u3'],
      notifyEmail: false,
      createdBy: 'u3',
      createdAt: '',
    };
    expect(canSeeCalendarEvent(viewer, privateEvent)).toBe(true);
    expect(canSeeCalendarEvent(salesNoCost, privateEvent)).toBe(false);
    expect(canSeeCalendarEvent(superAdmin, privateEvent)).toBe(true);
  });

  it('deduplicates Excel/CSV rows against existing phones and emails', () => {
    const existing: Customer[] = [
      {
        id: 'c1',
        companyName: 'Existing GmbH',
        contactName: 'Max',
        phone: '+49 170 111 2222',
        email: 'max@existing.de',
        country: 'Almanya',
        city: 'Berlin',
        address: '',
        productGroup: 'prefab_materials',
        stage: 'new_lead',
        rejectionReason: '',
        includesInstallation: false,
        assignedTo: 'u1',
        driveFolderId: '',
        driveFolderUrl: '',
        createdBy: 'u1',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const parsed = parseImportRows(
      [
        { Company: 'Dup Phone Co', Phone: '+491701112222', Country: 'Germany' },
        { Firma: 'Yeni Müşteri Ltd', Telefon: '+359 88 999 0000', Ülke: 'Bulgaristan', Şehir: 'Sofya' },
      ],
      existing,
    );

    expect(parsed).toHaveLength(2);
    expect(parsed[0].isDuplicate).toBe(true);
    expect(parsed[1].isDuplicate).toBe(false);
    expect(parsed[1].companyName).toBe('Yeni Müşteri Ltd');
  });

  it('increments PDF quote revision labels cleanly (v1 -> v2 -> v3)', () => {
    const docs: WorkspaceItem[] = [
      {
        id: 'w1',
        customerId: 'c1',
        bucket: 'our_doc',
        title: 'Quote v1',
        content: '',
        color: 'amber',
        pinned: true,
        fileName: 'q1.pdf',
        mimeType: 'application/pdf',
        fileSize: 1000,
        driveFileId: '',
        driveUrl: '',
        versionLabel: 'v1',
        createdBy: 'u1',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'w2',
        customerId: 'c1',
        bucket: 'our_doc',
        title: 'Quote v2',
        content: '',
        color: 'amber',
        pinned: true,
        fileName: 'q2.pdf',
        mimeType: 'application/pdf',
        fileSize: 1000,
        driveFileId: '',
        driveUrl: '',
        versionLabel: 'v2',
        createdBy: 'u1',
        createdAt: '',
        updatedAt: '',
      },
    ];
    expect(computeNextQuoteVersion(docs, 'c1')).toBe('v3');
    expect(computeNextQuoteVersion(docs, 'c_new')).toBe('v1');
  });
});
