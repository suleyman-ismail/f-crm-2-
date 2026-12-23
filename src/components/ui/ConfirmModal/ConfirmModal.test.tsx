import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmModal } from './ConfirmModal';

describe('ConfirmModal', () => {
  it('renders dialog and invokes cancel or confirm callbacks', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmModal
        open
        title="Müşteri Kaydını Sil"
        description="Balkan Steel Ltd kaydını silmek istediğinize emin misiniz?"
        confirmLabel="Evet, Sil"
        cancelLabel="Vazgeç"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Müşteri Kaydını Sil' })).toBeInTheDocument();
    expect(screen.getByText(/Balkan Steel Ltd/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Evet, Sil' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('does not render when closed', () => {
    render(
      <ConfirmModal
        open={false}
        title="Sil"
        description="Test"
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
