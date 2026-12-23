import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PassiveCustomerModal } from './PassiveCustomerModal';

describe('PassiveCustomerModal', () => {
  it('combines selected preset and custom note and passes reminder date when chosen', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <PassiveCustomerModal
        open
        companyName="София Строй ООД"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Изчаква парцел / имот' }));
    fireEvent.change(screen.getByLabelText('Бележка (по избор)'), {
      target: { value: 'Очаква акт през април' },
    });
    fireEvent.click(screen.getByRole('button', { name: '+1 месец' }));

    const dateInput = screen.getByLabelText('Дата и час на напомнянето') as HTMLInputElement;
    expect(dateInput.value).toMatch(/^\d{4}-\d{2}-\d{2}T10:00$/);

    fireEvent.click(screen.getByRole('button', { name: 'Запази като пасивен' }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith(
        'Изчаква парцел / имот — Очаква акт през април',
        dateInput.value,
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('passes null reminder when no reminder date is selected and supports clearing', async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <PassiveCustomerModal
        open
        companyName="Варна Хаус"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '+3 месеца' }));
    expect((screen.getByLabelText('Дата и час на напомнянето') as HTMLInputElement).value).not.toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Изчисти датата за напомняне' }));
    expect((screen.getByLabelText('Дата и час на напомнянето') as HTMLInputElement).value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Запази като пасивен' }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith('', null);
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('calls onClose without confirming when cancelled', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <PassiveCustomerModal
        open
        companyName="Пловдив Дом"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Отказ' }));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
