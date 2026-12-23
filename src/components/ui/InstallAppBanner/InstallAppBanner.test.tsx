import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InstallAppBanner } from './InstallAppBanner';

describe('InstallAppBanner', () => {
  it('renders nothing when not visible (e.g. already installed or dismissed)', () => {
    const { container } = render(
      <InstallAppBanner
        visible={false}
        canNativeInstall={true}
        isIos={false}
        onInstall={vi.fn().mockResolvedValue(true)}
        onDismiss={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('triggers native install prompt on Android/Chrome when canNativeInstall is true', async () => {
    const onInstall = vi.fn().mockResolvedValue(true);
    render(
      <InstallAppBanner
        visible={true}
        canNativeInstall={true}
        isIos={false}
        onInstall={onInstall}
        onDismiss={vi.fn()}
      />,
    );

    const btn = screen.getByRole('button', { name: 'Изтегли приложението F CRM' });
    fireEvent.click(btn);
    await waitFor(() => expect(onInstall).toHaveBeenCalledTimes(1));
  });

  it('opens iOS 2-step guide modal when native prompt is unavailable on iPhone', () => {
    const onInstall = vi.fn().mockResolvedValue(false);
    render(
      <InstallAppBanner
        visible={true}
        canNativeInstall={false}
        isIos={true}
        onInstall={onInstall}
        onDismiss={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Изтегли приложението F CRM' }));
    expect(onInstall).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/iPhone \/ Safari/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Разбрах, затвори ръководството за инсталиране' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('calls onDismiss when close button is clicked', () => {
    const onDismiss = vi.fn();
    render(
      <InstallAppBanner
        visible={true}
        canNativeInstall={true}
        isIos={false}
        onInstall={vi.fn().mockResolvedValue(false)}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Затвори лентата за изтегляне на приложението' }),
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
