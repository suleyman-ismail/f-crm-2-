import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCrmStore } from '@/store/useCrmStore';
import { QuickSearchModal } from './QuickSearchModal';

describe('QuickSearchModal', () => {
  beforeEach(() => {
    useCrmStore.setState({
      quickSearchOpen: true,
      selectedCustomerId: null,
      activeTab: 'dashboard',
      users: [
        {
          id: 'u1',
          username: 'admin',
          fullName: 'Süleyman İsmail',
          email: 'export@kadnargroup.com',
          role: 'SUPER_ADMIN',
          canViewCosts: true,
          active: true,
          createdAt: '2026-12-21T00:00:00Z',
        },
      ],
      customers: [
        {
          id: 'cus_1',
          companyName: 'RheinBau GmbH',
          contactName: 'Markus Weber',
          phone: '+49170123456',
          email: 'm@rheinbau.de',
          country: 'Almanya',
          city: 'Köln',
          address: '',
          productGroup: 'prefab_materials',
          stage: 'quote_sent',
          rejectionReason: '',
          includesInstallation: false,
          assignedTo: 'u1',
          driveFolderId: '',
          driveFolderUrl: '',
          createdBy: 'u1',
          createdAt: '2026-12-21T00:00:00Z',
          updatedAt: '2026-12-21T00:00:00Z',
        },
      ],
      tasks: [
        {
          id: 'tsk_1',
          customerId: 'cus_1',
          title: 'DWG çizimini kontrol et',
          notes: 'Kat planı revizyonu',
          dueAt: '2026-12-22T10:00',
          assignedTo: 'u1',
          notifyUsers: ['u1'],
          completed: false,
          completedAt: '',
          createdBy: 'u1',
          createdAt: '2026-12-21T00:00:00Z',
        },
      ],
      workspaceItems: [],
      managementJournal: [],
    });
  });

  it('finds customers and tasks instantaneously and opens the selected record', () => {
    render(<QuickSearchModal />);
    const input = screen.getByLabelText('Търси клиент, задача, бележка или протокол');

    fireEvent.change(input, { target: { value: 'DWG' } });
    expect(screen.getByText('DWG çizimini kontrol et')).toBeTruthy();

    fireEvent.click(screen.getByText('DWG çizimini kontrol et'));
    expect(useCrmStore.getState().selectedCustomerId).toBe('cus_1');
    expect(useCrmStore.getState().selectedCustomerTab).toBe('tasks');
    expect(useCrmStore.getState().quickSearchOpen).toBe(false);
  });
});
