import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfiguredApiUrl, setStoredToken } from '@/data/apiClient';
import { CustomerChatWidget } from '@/features/customers/CustomerChatDrawer';
import { resetAsyncRuntimeState, useCrmStore } from '@/store/useCrmStore';
import type { Customer, CustomerMessage, UserProfile } from '@/types/crm';

const USER_A: UserProfile = {
  id: 'usr_a',
  username: 'suleyman',
  fullName: 'Süleyman İsmail',
  email: 'export@kadnargroup.com',
  role: 'SUPER_ADMIN',
  canViewCosts: true,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const USER_B: UserProfile = {
  id: 'usr_b',
  username: 'ethem',
  fullName: 'Ethem Narin',
  email: 'sales@kadnargroup.com',
  role: 'SALES',
  canViewCosts: false,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const CUSTOMER: Customer = {
  id: 'cus_chat_1',
  companyName: 'Nordic Modular AB',
  contactName: 'Erik',
  phone: '+46701112233',
  email: 'erik@nordic.se',
  country: 'İsveç',
  city: 'Stockholm',
  address: '',
  productGroup: 'flatpack_container',
  stage: 'quote_preparing',
  rejectionReason: '',
  includesInstallation: false,
  assignedTo: 'usr_a',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_a',
  createdAt: '2026-12-20T00:00:00Z',
  updatedAt: '2026-12-20T00:00:00Z',
};

const INITIAL_MESSAGES: CustomerMessage[] = [
  {
    id: 'msg_1',
    customerId: 'cus_chat_1',
    authorId: 'usr_b',
    body: '40HC konteyner navlun fiyatı netleşti: 2.450 EUR',
    mentions: [],
    readBy: ['usr_a', 'usr_b'],
    reactions: {},
    pinned: false,
    pinnedAt: '',
    pinnedBy: '',
    createdAt: '2026-12-22T09:00:00Z',
  },
  {
    id: 'msg_2',
    customerId: 'cus_chat_1',
    authorId: 'usr_a',
    body: 'Teklifi bugün öğleden önce gönderelim',
    mentions: [],
    readBy: ['usr_a', 'usr_b'],
    reactions: {},
    pinned: false,
    pinnedAt: '',
    pinnedBy: '',
    createdAt: '2026-12-22T09:05:00Z',
  },
];

describe('CustomerChatWidget emoji composer, reactions & message pinning', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetAsyncRuntimeState();
    setConfiguredApiUrl('https://script.google.com/macros/s/test-deploy/exec');
    setStoredToken('tok_chat');
    // Stub scrollIntoView in jsdom
    Element.prototype.scrollIntoView = vi.fn();
    useCrmStore.setState({
      user: USER_A,
      users: [USER_A, USER_B],
      customers: [CUSTOMER],
      customerMessages: INITIAL_MESSAGES.map((m) => ({ ...m, reactions: {} })),
      chatDrawerOpen: true,
      toasts: [],
    });
  });

  it('renders floating chat button only when not inside a modal', () => {
    const { rerender } = render(<CustomerChatWidget customer={CUSTOMER} />);
    expect(
      screen.getByRole('button', { name: 'Отвори екипния чат за Nordic Modular AB (0 непрочетени)' }),
    ).toBeInTheDocument();

    rerender(<CustomerChatWidget customer={CUSTOMER} inModal />);
    expect(
      screen.queryByRole('button', { name: 'Отвори екипния чат за Nordic Modular AB (0 непрочетени)' }),
    ).not.toBeInTheDocument();
  });

  it('inserts emoji from composer picker without closing drawer on Escape', async () => {
    render(<CustomerChatWidget customer={CUSTOMER} />);

    const emojiBtn = screen.getByRole('button', { name: 'Добави емоджи в съобщението' });
    fireEvent.click(emojiBtn);
    expect(
      screen.getByRole('dialog', { name: 'Избор на емоджи за съобщението' }),
    ).toBeInTheDocument();

    const input = screen.getByLabelText('Съобщение до екипа') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Harika haber ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добави 🚀 в съобщението' }));
    expect(input.value).toBe('Harika haber 🚀');

    // Escape closes the emoji picker first, keeping the chat drawer open
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Избор на емоджи за съобщението' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: 'Екипен чат за Nordic Modular AB' }),
    ).toBeInTheDocument();
  });

  it('adds and toggles emoji reactions on team chat messages', async () => {
    render(<CustomerChatWidget customer={CUSTOMER} />);

    const reactTriggers = screen.getAllByRole('button', { name: 'Добави реакция с емоджи' });
    fireEvent.click(reactTriggers[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Добави реакция 👍' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Реакция 👍 (1)' })).toBeInTheDocument();
    });

    // Clicking the active reaction pill removes the user's reaction
    fireEvent.click(screen.getByRole('button', { name: 'Реакция 👍 (1)' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Реакция 👍 (1)' })).not.toBeInTheDocument();
    });
  });

  it('pins and unpins messages in the sticky top Pinned Messages bar', async () => {
    render(<CustomerChatWidget customer={CUSTOMER} />);

    expect(screen.queryByLabelText('Закачени съобщения')).not.toBeInTheDocument();

    const pinButtons = screen.getAllByRole('button', { name: 'Закачи съобщението отгоре' });
    fireEvent.click(pinButtons[0]);

    await waitFor(() => {
      expect(screen.getByLabelText('Закачени съобщения')).toBeInTheDocument();
      expect(screen.getByText('Закачено съобщение')).toBeInTheDocument();
      expect(screen.getByText('Закачено')).toBeInTheDocument();
    });

    // Pinning a second message switches header to multi-pin mode with expand toggle
    const remainingPinBtn = screen.getByRole('button', { name: 'Закачи съобщението отгоре' });
    fireEvent.click(remainingPinBtn);

    await waitFor(() => {
      expect(screen.getByText('Закачени отгоре (2)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Покажи всички закачени съобщения' }));
    expect(
      screen.getByRole('button', { name: 'Откачи съобщението от Ethem Narin' }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Откачи съобщението от Ethem Narin' }),
    );
    await waitFor(() => {
      expect(screen.getByText('Закачено съобщение')).toBeInTheDocument();
    });
  });
});
