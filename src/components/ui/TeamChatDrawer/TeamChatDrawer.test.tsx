import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TeamChatDrawer } from '@/components/ui/TeamChatDrawer/TeamChatDrawer';
import { setConfiguredApiUrl, setStoredToken } from '@/data/apiClient';
import { GENERAL_CHAT_ID } from '@/domain/constants';
import { PushControlsContext } from '@/hooks/PushControlsContext';
import { resetAsyncRuntimeState, useCrmStore } from '@/store/useCrmStore';
import type { CustomerMessage, UserProfile } from '@/types/crm';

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
  username: 'busra',
  fullName: 'Büşra Kaya',
  email: 'sales@kadnargroup.com',
  role: 'SALES',
  canViewCosts: false,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const SEED_MESSAGES: CustomerMessage[] = [
  {
    id: 'msg_gen_1',
    customerId: GENERAL_CHAT_ID,
    authorId: 'usr_b',
    body: 'Yarın 09:30 üretim toplantısı var',
    mentions: [],
    readBy: ['usr_b'],
    reactions: {},
    pinned: false,
    pinnedAt: '',
    pinnedBy: '',
    createdAt: '2026-12-22T08:30:00Z',
  },
  {
    id: 'msg_cus_only',
    customerId: 'cus_other_99',
    authorId: 'usr_b',
    body: 'Bu mesaj müşteri kartına özeldir',
    mentions: [],
    readBy: ['usr_b'],
    reactions: {},
    pinned: false,
    pinnedAt: '',
    pinnedBy: '',
    createdAt: '2026-12-22T08:35:00Z',
  },
];

describe('TeamChatDrawer (Общ екипен чат)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetAsyncRuntimeState();
    setConfiguredApiUrl('https://script.google.com/macros/s/test-deploy/exec');
    setStoredToken('tok_team');
    Element.prototype.scrollIntoView = vi.fn();
    useCrmStore.setState({
      user: USER_A,
      users: [USER_A, USER_B],
      customerMessages: SEED_MESSAGES.map((m) => ({ ...m, readBy: [...m.readBy] })),
      generalChatOpen: true,
      toasts: [],
    });
  });

  it('isolates general team messages from customer-specific messages and shows push strip', () => {
    render(
      <PushControlsContext.Provider
        value={{
          pushState: 'default',
          isIos: false,
          onEnablePush: vi.fn().mockResolvedValue({ ok: true, message: 'Включено' }),
          onSendTestPush: vi.fn().mockResolvedValue({ ok: true, message: 'Тест' }),
        }}
      >
        <TeamChatDrawer />
      </PushControlsContext.Provider>,
    );

    expect(screen.getByRole('dialog', { name: 'Общ екипен чат' })).toBeInTheDocument();
    expect(screen.getByText('Yarın 09:30 üretim toplantısı var')).toBeInTheDocument();
    expect(screen.queryByText('Bu mesaj müşteri kartına özeldir')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Включи известията на телефона' })).toBeInTheDocument();
  });

  it('inserts @mention + emoji and sends a general team message under GENERAL_CHAT_ID', async () => {
    const sendSpy = vi.fn().mockResolvedValue(undefined);
    useCrmStore.setState({ sendCustomerMessage: sendSpy });

    render(<TeamChatDrawer />);

    fireEvent.click(screen.getByRole('button', { name: '@busra' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добави емоджи към общо съобщение' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добави 🚀 към общото съобщение' }));

    const input = screen.getByLabelText('Съобщение в общия екипен чат') as HTMLInputElement;
    expect(input.value).toBe('@busra 🚀');
    expect(screen.getByText('Известие само за: @busra')).toBeInTheDocument();

    // Escape closes emoji popover first without closing drawer
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Общ екипен чат' })).toBeInTheDocument();

    fireEvent.submit(input.closest('form')!);
    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(GENERAL_CHAT_ID, '@busra 🚀', ['usr_b']);
    });
  });
});
