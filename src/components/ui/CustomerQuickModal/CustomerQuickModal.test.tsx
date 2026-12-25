import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomerQuickModal } from './CustomerQuickModal';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer } from '@/types/crm';

const SAMPLE_CUSTOMER: Customer = {
  id: 'cus_quick_1',
  companyName: 'WMG Construction',
  contactName: 'Ahmet Yılmaz',
  phone: '+49 170 1234567',
  email: 'ahmet@wmg.de',
  country: 'Almanya',
  city: 'Berlin',
  address: 'Alexanderplatz 1',
  productGroup: 'flatpack_container',
  stage: 'quote_sent',
  includesInstallation: false,
  rejectionReason: '',
  tags: [],
  assignedTo: 'usr_1',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

describe('CustomerQuickModal', () => {
  beforeEach(() => {
    useCrmStore.setState({
      user: {
        id: 'usr_1',
        username: 'suleyman',
        fullName: 'Süleyman İsmail',
        email: 'suleyman@kadnargroup.com',
        role: 'SUPER_ADMIN',
        canViewCosts: true,
        active: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      users: [],
      customers: [SAMPLE_CUSTOMER],
      workspaceItems: [],
      itemComments: [],
      pricingItems: [],
      logisticsPayments: [],
      customerMessages: [],
      tasks: [],
      chatDrawerOpen: false,
    });
  });

  it('renders nothing when closed or customer is null', () => {
    const { container } = render(
      <CustomerQuickModal
        customer={SAMPLE_CUSTOMER}
        open={false}
        onClose={vi.fn()}
        onExpandToPage={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders full customer workspace inside the balloon and triggers expand/close callbacks', () => {
    const onClose = vi.fn();
    const onExpandToPage = vi.fn();

    render(
      <CustomerQuickModal
        customer={SAMPLE_CUSTOMER}
        open
        onClose={onClose}
        onExpandToPage={onExpandToPage}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Обобщение' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Бележки' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Файлове/Оферти' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Задачи' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Проекти' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Имейли' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Други раздели за клиента' }));
    expect(screen.getByRole('menuitem', { name: 'Оферти' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Проекти' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Цени и PDF' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Логистика' })).toBeInTheDocument();
    expect(screen.queryByText('Обратно към списъка с клиенти')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Закачи отгоре' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отвори клиента на цял екран' }));
    expect(onExpandToPage).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Затвори прегледа на клиента' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape key when no nested dialog is open, and ignores Escape when nested dialog exists', () => {
    const onClose = vi.fn();

    render(
      <CustomerQuickModal
        customer={SAMPLE_CUSTOMER}
        open
        onClose={onClose}
        onExpandToPage={vi.fn()}
      />,
    );

    // Open edit modal (a nested role="dialog"): first Escape closes only the inner edit modal
    fireEvent.click(screen.getByRole('button', { name: 'Редактирай' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    // Second Escape closes the customer balloon itself
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes nested CustomerChatDrawer on first Escape and balloon on second Escape', () => {
    const onClose = vi.fn();

    render(
      <CustomerQuickModal
        customer={SAMPLE_CUSTOMER}
        open
        onClose={onClose}
        onExpandToPage={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /отвори екипния чат/i }));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes balloon when swiped down past threshold on mobile grab area', () => {
    const onClose = vi.fn();

    render(
      <CustomerQuickModal
        customer={SAMPLE_CUSTOMER}
        open
        onClose={onClose}
        onExpandToPage={vi.fn()}
      />,
    );

    const dragArea = screen.getByTestId('customer-quick-drag-area');
    fireEvent.touchStart(dragArea, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(dragArea, { touches: [{ clientY: 240 }] });
    fireEvent.touchEnd(dragArea, { touches: [] });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders mobile thumb-friendly WhatsApp, Call, Email and Chat actions in balloon footer', () => {
    render(
      <CustomerQuickModal
        customer={SAMPLE_CUSTOMER}
        open
        onClose={vi.fn()}
        onExpandToPage={vi.fn()}
      />,
    );

    const toolbar = screen.getByRole('toolbar', { name: 'Бързи действия за клиента' });
    expect(toolbar).toBeInTheDocument();

    const waLink = within(toolbar).getByRole('link', { name: 'Пиши на клиента в WhatsApp' });
    expect(waLink.getAttribute('href')).toContain('https://wa.me/');

    const callLink = within(toolbar).getByRole('link', {
      name: 'Обади се на клиента по телефона',
    });
    expect(callLink.getAttribute('href')).toBe(
      `tel:${SAMPLE_CUSTOMER.phone.replace(/[^\d+*#]/g, '')}`,
    );

    const emailLink = within(toolbar).getByRole('link', { name: 'Изпрати имейл до клиента' });
    expect(emailLink.getAttribute('href')).toBe(`mailto:${SAMPLE_CUSTOMER.email}`);

    const chatBtn = within(toolbar).getByRole('button', { name: /Чат с клиента/i });
    expect(chatBtn).toBeInTheDocument();
    expect(toolbar.querySelector('[aria-haspopup="menu"]')).toBeNull();

    fireEvent.click(chatBtn);
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
  });
});
