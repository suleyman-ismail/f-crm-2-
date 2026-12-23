import { describe, expect, it } from 'vitest';
import { findStaleQuoteCustomers, STALE_QUOTE_DAYS } from '../staleQuotes';
import type { ActivityLog, Customer, CustomerMessage, WorkspaceItem } from '@/types/crm';

function makeCustomer(overrides: Partial<Customer>): Customer {
  return {
    id: 'cus_1',
    companyName: 'Test Co',
    contactName: 'Ali',
    phone: '+905551112233',
    email: 'ali@test.com',
    country: 'Almanya',
    city: 'Berlin',
    address: '',
    productGroup: 'flatpack_container',
    stage: 'quote_sent',
    rejectionReason: '',
    includesInstallation: false,
    assignedTo: 'usr_1',
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'usr_1',
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}

describe('findStaleQuoteCustomers (3-day rule)', () => {
  const now = new Date('2026-12-22T12:00:00.000Z');

  it('uses 3 days as default threshold and returns only quote_sent customers silent >= 3 days', () => {
    expect(STALE_QUOTE_DAYS).toBe(3);

    const customers: Customer[] = [
      makeCustomer({ id: 'c_old_5d', companyName: 'Old 5d', updatedAt: '2026-12-17T10:00:00.000Z' }),
      makeCustomer({ id: 'c_exact_3d', companyName: 'Exact 3d', updatedAt: '2026-12-19T11:00:00.000Z' }),
      makeCustomer({ id: 'c_fresh_2d', companyName: 'Fresh 2d', updatedAt: '2026-12-20T11:00:00.000Z' }),
      makeCustomer({ id: 'c_other_stage', companyName: 'New Lead', stage: 'new_lead', updatedAt: '2026-12-01T10:00:00.000Z' }),
    ];

    const res = findStaleQuoteCustomers({
      customers,
      activityLogs: [],
      customerMessages: [],
      workspaceItems: [],
      now,
    });

    expect(res.map((r) => r.customer.id)).toEqual(['c_old_5d', 'c_exact_3d']);
    expect(res[0].daysSilent).toBe(5);
    expect(res[1].daysSilent).toBe(3);
  });

  it('resets silence timer when recent activity, message, or workspace item exists', () => {
    const customers: Customer[] = [
      makeCustomer({ id: 'c_log', updatedAt: '2026-12-10T10:00:00.000Z' }),
      makeCustomer({ id: 'c_msg', updatedAt: '2026-12-10T10:00:00.000Z' }),
      makeCustomer({ id: 'c_doc', updatedAt: '2026-12-10T10:00:00.000Z' }),
      makeCustomer({ id: 'c_silent', updatedAt: '2026-12-10T10:00:00.000Z' }),
    ];

    const activityLogs: ActivityLog[] = [
      { id: 'a1', customerId: 'c_log', actorId: 'usr_1', action: 'E-posta', detail: 'Sent', createdAt: '2026-12-21T10:00:00.000Z' },
    ];
    const customerMessages: CustomerMessage[] = [
      { id: 'm1', customerId: 'c_msg', authorId: 'usr_1', body: 'Arandı', mentions: [], readBy: [], createdAt: '2026-12-21T10:00:00.000Z' },
    ];
    const workspaceItems: WorkspaceItem[] = [
      {
        id: 'w1',
        customerId: 'c_doc',
        bucket: 'note',
        title: 'Not',
        content: 'Güncel',
        color: 'white',
        pinned: false,
        fileName: '',
        mimeType: '',
        fileSize: 0,
        driveFileId: '',
        driveUrl: '',
        versionLabel: '',
        createdBy: 'usr_1',
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      },
    ];

    const res = findStaleQuoteCustomers({
      customers,
      activityLogs,
      customerMessages,
      workspaceItems,
      now,
    });

    expect(res.map((r) => r.customer.id)).toEqual(['c_silent']);
    expect(res[0].daysSilent).toBe(12);
  });
});
