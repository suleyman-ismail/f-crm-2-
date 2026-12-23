import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PushPermissionStrip } from '@/components/ui/PushPermissionStrip/PushPermissionStrip';
import { PushControlsContext, type PushControlsValue } from '@/hooks/PushControlsContext';
import { useCrmStore } from '@/store/useCrmStore';

function renderWithPush(overrides: Partial<PushControlsValue>, compact = false) {
  const value: PushControlsValue = {
    pushState: 'default',
    isIos: false,
    onEnablePush: vi.fn().mockResolvedValue({ ok: true, message: 'Известията на телефона са включени!' }),
    onSendTestPush: vi.fn().mockResolvedValue({ ok: true, message: 'Тестовото известие е изпратено!' }),
    ...overrides,
  };
  return {
    value,
    ...render(
      <PushControlsContext.Provider value={value}>
        <PushPermissionStrip compact={compact} />
      </PushControlsContext.Provider>,
    ),
  };
}

describe('PushPermissionStrip', () => {
  beforeEach(() => {
    useCrmStore.setState({ toasts: [] });
  });

  it('shows 1-tap enable CTA when permission is default and triggers onEnablePush', async () => {
    const { value } = renderWithPush({ pushState: 'default' });

    const btn = screen.getByRole('button', { name: 'Включи известията на телефона' });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(value.onEnablePush).toHaveBeenCalledTimes(1);
    });
    expect(
      useCrmStore.getState().toasts.some((t) => t.message === 'Известията на телефона са включени!'),
    ).toBe(true);
  });

  it('shows active state with Test button when granted and invokes onSendTestPush', async () => {
    const { value } = renderWithPush({ pushState: 'granted' }, true);

    expect(screen.getByText('Известията на телефона са активни')).toBeInTheDocument();
    const testBtn = screen.getByRole('button', { name: 'Изпрати тестово известие на телефона' });
    fireEvent.click(testBtn);

    await waitFor(() => {
      expect(value.onSendTestPush).toHaveBeenCalledTimes(1);
    });
    expect(
      useCrmStore.getState().toasts.some((t) => t.message === 'Тестовото известие е изпратено!'),
    ).toBe(true);
  });

  it('shows iPhone Home Screen instructions when unsupported on iOS', () => {
    renderWithPush({ pushState: 'unsupported', isIos: true });
    expect(screen.getByText(/Добави към начален екран/i)).toBeInTheDocument();
  });

  it('shows browser settings guidance when permission is denied', () => {
    renderWithPush({ pushState: 'denied' });
    expect(screen.getByText(/Известията на телефона са блокирани/i)).toBeInTheDocument();
  });
});
