import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WhatsNewModal } from './WhatsNewModal';

const sampleRelease = {
  version: '1.1.0',
  releasedAt: '2026-12-23',
  title: 'F CRM v1.1.0',
  highlights: ['Повтарящото се известие е коригирано'],
};

describe('WhatsNewModal', () => {
  it('renders top update banner with accessible close button and triggers callbacks', () => {
    const onDismiss = vi.fn();
    const onDismissBanner = vi.fn();
    const onApplyUpdate = vi.fn();

    render(
      <WhatsNewModal
        release={sampleRelease}
        updateReady
        onDismiss={onDismiss}
        onDismissBanner={onDismissBanner}
        onApplyUpdate={onApplyUpdate}
      />,
    );

    expect(screen.getByText('Има нова актуализация за F CRM.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Затвори известието за актуализация' }));
    expect(onDismissBanner).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Обнови сега/i }));
    expect(onApplyUpdate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Чудесно, да започваме/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('hides banner and modal when updateReady is false and release is null', () => {
    const { container } = render(
      <WhatsNewModal
        release={null}
        updateReady={false}
        onDismiss={vi.fn()}
        onDismissBanner={vi.fn()}
        onApplyUpdate={vi.fn()}
      />,
    );

    expect(container.textContent).toBe('');
  });
});
