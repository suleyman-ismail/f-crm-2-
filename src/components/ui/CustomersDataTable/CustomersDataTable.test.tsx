import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Customer } from '@/types/crm';
import { CustomersDataTable } from './CustomersDataTable';

const MOCK_CUSTOMERS: Customer[] = [
  {
    id: 'c1',
    companyName: 'София Билд ООД',
    contactName: 'Иван Петров',
    phone: '+359888111222',
    email: 'ivan@sofiabuild.bg',
    country: 'България',
    city: 'София',
    address: '',
    productGroup: 'prefab_materials',
    stage: 'new_lead',
    includesInstallation: false,
    assignedTo: 'u1',
    rejectionReason: '',
    cardColor: 'default',
    pinned: false,
    tags: [],
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'u1',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
  },
  {
    id: 'c2',
    companyName: 'Алфа Строй ЕООД',
    contactName: 'Георги Димитров',
    phone: '+359888333444',
    email: 'georgi@alfastroy.bg',
    country: 'България',
    city: 'Пловдив',
    address: '',
    productGroup: 'prefab_materials',
    stage: 'passive',
    includesInstallation: false,
    assignedTo: 'u1',
    rejectionReason: '',
    cardColor: 'default',
    pinned: false,
    tags: [],
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'u1',
    createdAt: '2026-12-21T10:00:00Z',
    updatedAt: '2026-12-21T10:00:00Z',
  },
];

describe('CustomersDataTable', () => {
  it('renders rows, supports sorting, column visibility, and opening via click/Enter', () => {
    const onOpenCustomer = vi.fn();
    render(<CustomersDataTable customers={MOCK_CUSTOMERS} onOpenCustomer={onOpenCustomer} />);

    expect(screen.getByText('София Билд ООД')).toBeInTheDocument();
    expect(screen.getByText('Алфа Строй ЕООД')).toBeInTheDocument();

    // Sort by company name
    fireEvent.click(screen.getByRole('button', { name: 'Фирма' }));
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Алфа Строй ЕООД');

    // Toggle column visibility menu
    fireEvent.click(screen.getByRole('button', { name: 'Избери колони' }));
    fireEvent.click(screen.getByLabelText('Контакт'));
    expect(screen.queryByText('Иван Петров')).not.toBeInTheDocument();

    // Keyboard open
    fireEvent.keyDown(rows[1], { key: 'Enter' });
    expect(onOpenCustomer).toHaveBeenCalledWith('c2');

    // Click open
    fireEvent.click(rows[1]);
    expect(onOpenCustomer).toHaveBeenCalledTimes(2);
  });
});
