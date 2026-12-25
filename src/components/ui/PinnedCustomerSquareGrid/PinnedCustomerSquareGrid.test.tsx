import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CUSTOMER_TAGS } from '@/domain/constants';
import { CustomersListView } from '@/features/customers/CustomersListView';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer, UserProfile } from '@/types/crm';
import { PinnedCustomerSquareGrid } from './PinnedCustomerSquareGrid';

const ADMIN_USER: UserProfile = {
  id: 'usr_1',
  username: 'suleyman',
  fullName: 'Süleyman İsmail',
  email: 'export@kadnargroup.com',
  role: 'SUPER_ADMIN',
  canViewCosts: true,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const PINNED_CUSTOMER: Customer = {
  id: 'cus_pinned',
  companyName: 'Alpine Steel Structures GmbH',
  contactName: 'Hans Müller',
  phone: '+491701234567',
  email: 'hans@alpine.de',
  country: 'Almanya',
  city: 'Münih',
  address: '',
  productGroup: 'light_steel',
  stage: 'quote_sent',
  rejectionReason: '',
  includesInstallation: true,
  tags: ['tag_karkas', 'tag_urgent'],
  cardColor: 'emerald',
  pinned: true,
  pinnedAt: '2026-12-22T12:00:00Z',
  assignedTo: 'usr_1',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-21T00:00:00Z',
  updatedAt: '2026-12-22T12:00:00Z',
};

const REGULAR_CUSTOMER: Customer = {
  id: 'cus_regular',
  companyName: 'Balkan Modular EOOD',
  contactName: 'Ivan Petrov',
  phone: '+359888112233',
  email: 'ivan@balkan.bg',
  country: 'Bulgaristan',
  city: 'Sofya',
  address: '',
  productGroup: 'flatpack_container',
  stage: 'new_lead',
  rejectionReason: '',
  includesInstallation: false,
  tags: ['tag_press'],
  cardColor: 'amber',
  pinned: false,
  pinnedAt: '',
  assignedTo: 'usr_1',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-21T00:00:00Z',
  updatedAt: '2026-12-21T00:00:00Z',
};

describe('PinnedCustomerSquareGrid & CustomersListView pinned/colored cards', () => {
  beforeEach(() => {
    localStorage.clear();
    useCrmStore.setState({
      user: ADMIN_USER,
      users: [ADMIN_USER],
      customers: [PINNED_CUSTOMER, REGULAR_CUSTOMER],
      customerTags: DEFAULT_CUSTOMER_TAGS,
      customerMessages: [],
      tasks: [],
    });
  });

  it('renders pinned customers as compact colored square cards with full info and tags', () => {
    const onOpenCustomer = vi.fn();
    const onTogglePin = vi.fn();
    const onOpenCardMenu = vi.fn();

    render(
      <PinnedCustomerSquareGrid
        customers={[PINNED_CUSTOMER]}
        customerTags={DEFAULT_CUSTOMER_TAGS}
        users={[ADMIN_USER]}
        currentUserId={ADMIN_USER.id}
        customerMessages={[]}
        tasks={[]}
        writable
        onOpenCustomer={onOpenCustomer}
        onTogglePin={onTogglePin}
        onOpenCardMenu={onOpenCardMenu}
      />,
    );

    const card = screen.getByTestId('pinned-square-card-cus_pinned');
    expect(card.className).toContain('min-h-[192px]');
    expect(card.className).toContain('bg-white');
    expect(card.style.borderInlineStartColor).toBe('#10B981');

    expect(screen.getByText('Alpine Steel Structures GmbH')).toBeInTheDocument();
    expect(screen.getByText(/Hans Müller · Münih, Almanya/)).toBeInTheDocument();
    expect(screen.getByText('Каркас')).toBeInTheDocument();
    expect(screen.getByText('Каркас (стоманена)')).toBeInTheDocument();
    expect(screen.getByText('Спешна оферта')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Alpine Steel Structures GmbH'));
    expect(onOpenCustomer).toHaveBeenCalledWith('cus_pinned');

    fireEvent.click(
      screen.getByRole('button', { name: 'Откачи Alpine Steel Structures GmbH' }),
    );
    expect(onTogglePin).toHaveBeenCalledWith('cus_pinned');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Редактирай цвета на картата и етикетите на Alpine Steel Structures GmbH',
      }),
    );
    expect(onOpenCardMenu).toHaveBeenCalledTimes(1);
  });

  it('keeps pinned customers strictly in the top square grid in list mode without duplicating them as long rows', () => {
    render(<CustomersListView />);

    // Pinned customer appears once (inside the top square grid), not twice
    expect(screen.getByTestId('pinned-customers-square-grid')).toBeInTheDocument();
    expect(screen.getAllByText('Alpine Steel Structures GmbH')).toHaveLength(1);
    expect(screen.getByText('Други клиенти (1)')).toBeInTheDocument();
    expect(screen.getByText('Balkan Modular EOOD')).toBeInTheDocument();
  });

  it('separates passive and lost customers out of Активни tab and reactivates passive customers in one click', () => {
    const passiveCustomer: Customer = {
      ...REGULAR_CUSTOMER,
      id: 'cus_passive',
      companyName: 'Varna Wait EOOD',
      stage: 'passive',
      rejectionReason: 'Изчаква парцел',
      pinned: false,
    };
    const lostCustomer: Customer = {
      ...REGULAR_CUSTOMER,
      id: 'cus_lost',
      companyName: 'Burgas Lost EOOD',
      stage: 'lost_quote',
      rejectionReason: 'Висока цена',
      pinned: false,
    };
    const updateCustomerStage = vi.fn().mockResolvedValue(undefined);
    useCrmStore.setState({
      customers: [PINNED_CUSTOMER, REGULAR_CUSTOMER, passiveCustomer, lostCustomer],
      updateCustomerStage,
    });

    render(<CustomersListView />);

    // Default Активни tab hides passive and lost customers
    expect(screen.getByRole('tab', { name: /Активни.*2/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Varna Wait EOOD')).not.toBeInTheDocument();
    expect(screen.queryByText('Burgas Lost EOOD')).not.toBeInTheDocument();

    // Switch to Пасивни tab
    fireEvent.click(screen.getByRole('tab', { name: /Пасивни.*1/i }));
    expect(screen.getByText('Varna Wait EOOD')).toBeInTheDocument();
    expect(screen.getByText(/Изчаква парцел/i)).toBeInTheDocument();
    expect(screen.queryByText('Balkan Modular EOOD')).not.toBeInTheDocument();

    // One-click reactivate
    fireEvent.click(screen.getByRole('button', { name: 'Активирай Varna Wait EOOD' }));
    expect(updateCustomerStage).toHaveBeenCalledWith('cus_passive', 'new_lead', '', {
      suggestFollowUpToast: true,
    });
  });
});
