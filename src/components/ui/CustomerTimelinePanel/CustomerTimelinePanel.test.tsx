import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CustomerTimelinePanel } from './CustomerTimelinePanel';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer } from '@/types/crm';

const CUSTOMER: Customer = {
  id: 'cust-1',
  companyName: 'WMG Construction',
  contactName: 'Miroslav Georgiev',
  phone: '+359879930909',
  email: 'office@wmg-construction.com',
  country: 'Bulgaristan',
  city: 'Plovdiv',
  address: '',
  productGroup: 'light_steel',
  stage: 'quote_preparing',
  rejectionReason: '',
  includesInstallation: false,
  driveFolderId: '',
  driveFolderUrl: '',
  assignedTo: 'u1',
  createdBy: 'u1',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};

describe('CustomerTimelinePanel', () => {
  beforeEach(() => {
    useCrmStore.setState({
      users: [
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
      ],
      activityLogs: [
        {
          id: 'act-1',
          customerId: 'cust-1',
          actorId: 'u1',
          action: 'stage_change',
          detail: 'Yeni Müşteri → Teklif Hazırlanıyor',
          createdAt: '2026-12-20T09:00:00Z',
        },
      ],
      customerEmails: [
        {
          id: 'em-1',
          customerId: 'cust-1',
          direction: 'inbound',
          fromEmail: 'office@wmg-construction.com',
          fromName: 'Miroslav',
          toEmail: 'export@kadnargroup.com',
          ccEmail: '',
          subject: 'LGS teklif talebi',
          bodyText: 'Ek çizim gönderildi.',
          attachments: [{ fileName: 'plan.pdf', mimeType: 'application/pdf', fileSize: 1000 }],
          source: 'gmail_sync',
          gmailMessageId: 'gm-1',
          threadId: 'gt-1',
          sentByUserId: '',
          occurredAt: '2026-12-21T10:00:00Z',
          createdAt: '2026-12-21T10:00:00Z',
        },
      ],
      workspaceItems: [
        {
          id: 'note-1',
          customerId: 'cust-1',
          bucket: 'note',
          title: 'Görüşme özeti',
          content: 'Müşteri teslimatı hızlandırmak istiyor.',
          color: 'white',
          pinned: false,
          fileName: '',
          mimeType: '',
          fileSize: 0,
          driveFileId: '',
          driveUrl: '',
          versionLabel: '',
          createdBy: 'u1',
          createdAt: '2026-12-22T08:00:00Z',
          updatedAt: '2026-12-22T08:00:00Z',
        },
      ],
      tasks: [
        {
          id: 'task-1',
          customerId: 'cust-1',
          title: 'Teklif revizyonu gönder',
          notes: '',
          dueAt: '2026-12-24T12:00',
          assignedTo: 'u1',
          notifyUsers: ['u1'],
          completed: false,
          completedAt: '',
          createdBy: 'u1',
          createdAt: '2026-12-22T09:00:00Z',
        },
      ],
      customerProjects: [],
    });
  });

  it('shows read-only chronological entries, filters by type, and jumps to the source tab', () => {
    const onOpenTab = vi.fn();
    render(<CustomerTimelinePanel customer={CUSTOMER} onOpenTab={onOpenTab} />);

    expect(screen.getByText('Хронология на събитията')).toBeInTheDocument();
    expect(screen.getByText('LGS teklif talebi')).toBeInTheDocument();
    expect(screen.getByText('Görüşme özeti')).toBeInTheDocument();
    expect(screen.getByText('Teklif revizyonu gönder')).toBeInTheDocument();
    expect(screen.getByText('#1 Входящ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Имейл/ }));
    expect(screen.getByText('LGS teklif talebi')).toBeInTheDocument();
    expect(screen.queryByText('Görüşme özeti')).not.toBeInTheDocument();

    // Email entries in F CRM v1.1.0 currently route to 'timeline' (emails tab removed)
    fireEvent.click(screen.getByRole('button', { name: 'Отвори в раздел →' }));
    expect(onOpenTab).toHaveBeenCalledWith('timeline');

    fireEvent.click(screen.getByRole('tab', { name: /Бележка/ }));
    expect(screen.getByText('Görüşme özeti')).toBeInTheDocument();
    expect(screen.queryByText('LGS teklif talebi')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отвори в раздел →' }));
    expect(onOpenTab).toHaveBeenCalledWith('notes');
  });
});
