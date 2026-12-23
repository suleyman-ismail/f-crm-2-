import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LossReasonModal } from './LossReasonModal';

describe('LossReasonModal', () => {
  it('defaults to lost_customer before quote_sent and lost_quote after quote_sent', () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <LossReasonModal
        open
        companyName="Nordic Prefab"
        currentStage="new_lead"
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('radio', { name: /Загубен клиент/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    rerender(
      <LossReasonModal
        open
        companyName="Nordic Prefab"
        currentStage="quote_sent"
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('radio', { name: /Загубена оферта/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('submits selected loss type with preset and custom note combined', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <LossReasonModal
        open
        companyName="EuroSteel"
        currentStage="quote_sent"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Цената е счетена за висока' }));
    fireEvent.change(screen.getByLabelText(/Допълнително пояснение/i), {
      target: { value: 'Конкурент даде с 5% по-ниска цена' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Запази като загубена оферта/i }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith(
        'lost_quote',
        'Цената е счетена за висока — Конкурент даде с 5% по-ниска цена',
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
