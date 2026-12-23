import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminSettingsView } from '@/features/settings/AdminSettingsView';
import { useCrmStore } from '@/store/useCrmStore';

describe('AdminSettingsView (compact layout)', () => {
  beforeEach(() => {
    useCrmStore.setState({
      user: {
        id: 'u_admin',
        username: 'suleyman',
        fullName: 'Süleyman İsmail',
        email: 'export@kadnargroup.com',
        role: 'SUPER_ADMIN',
        canViewCosts: true,
        active: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      users: [
        {
          id: 'u_admin',
          username: 'suleyman',
          fullName: 'Süleyman İsmail',
          email: 'export@kadnargroup.com',
          role: 'SUPER_ADMIN',
          canViewCosts: true,
          active: true,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'u_sales',
          username: 'busra',
          fullName: 'Büşra Kaya',
          email: 'busra@kadnargroup.com',
          role: 'SALES',
          canViewCosts: false,
          active: true,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      backupStatus: {
        lastBackupAt: '',
        lastBackupUrl: '',
        backupCount: 0,
        autoSchedule: 'Her gece 03:00',
      },
    });
  });

  const renderView = () =>
    render(
      <AdminSettingsView
        pushState="granted"
        canInstallPwa={false}
        onEnablePush={vi.fn().mockResolvedValue({ ok: true, message: 'ok' })}
        onSendTestPush={vi.fn().mockResolvedValue({ ok: true, message: 'ok' })}
        onInstallPwa={vi.fn().mockResolvedValue(true)}
        onOpenExcelImport={vi.fn()}
      />,
    );

  it('keeps password form, new user form, API URL, and old changelog collapsed by default', () => {
    renderView();

    // Account tab: password form starts collapsed
    const accountTab = screen.getByRole('tab', { name: 'Профил' });
    expect(accountTab).toHaveAttribute('aria-controls', 'settings-panel-account');
    expect(screen.queryByPlaceholderText('Текуща парола *')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Смени паролата ми/ }));
    expect(screen.getByPlaceholderText('Текуща парола *')).toBeInTheDocument();

    // Team tab: add-user form and row secondary actions start collapsed
    fireEvent.click(screen.getByRole('tab', { name: 'Екип' }));
    expect(screen.queryByLabelText('Име и фамилия на новия потребител')).not.toBeInTheDocument();
    expect(screen.queryByText('Нулирай парола')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Нов член/ }));
    expect(screen.getByLabelText('Име и фамилия на новия потребител')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Още действия за Büşra Kaya' }));
    expect(screen.getByText('Нулирай парола')).toBeInTheDocument();

    // System tab: Excel import visible for writable users, API URL starts collapsed for admins
    fireEvent.click(screen.getByRole('tab', { name: 'Система' }));
    expect(screen.getByRole('button', { name: 'Импортирай клиенти от Excel или CSV файл' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Apps Script Web App URL')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Разширени: API връзка/ }));
    expect(screen.getByLabelText('Apps Script Web App URL')).toBeInTheDocument();
  });

  it('shows a clear empty state for non-admin users when no other active teammate exists and hides API connection', () => {
    useCrmStore.setState({
      user: {
        id: 'u_solo',
        username: 'solo',
        fullName: 'Solo Üye',
        email: 'solo@kadnargroup.com',
        role: 'SALES',
        canViewCosts: false,
        active: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      users: [
        {
          id: 'u_solo',
          username: 'solo',
          fullName: 'Solo Üye',
          email: 'solo@kadnargroup.com',
          role: 'SALES',
          canViewCosts: false,
          active: true,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    });

    renderView();
    fireEvent.click(screen.getByRole('tab', { name: 'Екип' }));
    expect(screen.getByText('Все още няма други активни членове на екипа.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Система' }));
    expect(screen.getByRole('button', { name: 'Импортирай клиенти от Excel или CSV файл' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Разширени: API връзка/ })).not.toBeInTheDocument();
  });

  it('hides Excel import and API connection on System tab for read-only viewers', () => {
    useCrmStore.setState({
      user: {
        id: 'u_viewer',
        username: 'viewer',
        fullName: 'Наблюдател',
        email: 'viewer@flexi-home.eu',
        role: 'VIEWER',
        canViewCosts: false,
        active: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    });

    renderView();
    fireEvent.click(screen.getByRole('tab', { name: 'Система' }));
    expect(screen.queryByRole('button', { name: 'Импортирай клиенти от Excel или CSV файл' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Разширени: API връзка/ })).not.toBeInTheDocument();
  });
});
