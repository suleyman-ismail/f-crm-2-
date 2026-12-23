import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCrmStore } from '@/store/useCrmStore';
import { TeamPhonePromptBanner } from './TeamPhonePromptBanner';

describe('TeamPhonePromptBanner', () => {
  beforeEach(() => {
    useCrmStore.setState({
      user: {
        id: 'usr_1',
        username: 'suleyman',
        fullName: 'Süleyman',
        email: 'info@kadnargroup.com',
        phone: '',
        role: 'SUPER_ADMIN',
        canViewCosts: true,
        active: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    });
  });

  it('prompts user when phone number is missing and saves valid number', async () => {
    const updateOwnProfile = vi.fn().mockResolvedValue({
      ...useCrmStore.getState().user!,
      phone: '+90 532 111 22 33',
    });
    useCrmStore.setState({ updateOwnProfile });

    render(<TeamPhonePromptBanner />);

    expect(screen.getByText('Запазете своя WhatsApp номер')).toBeInTheDocument();

    const input = screen.getByLabelText('Вашият WhatsApp телефонен номер');
    fireEvent.change(input, { target: { value: '+90 532 111 22 33' } });
    fireEvent.click(screen.getByLabelText('Запази моя WhatsApp номер'));

    await waitFor(() => {
      expect(updateOwnProfile).toHaveBeenCalledWith({
        fullName: 'Süleyman',
        username: 'suleyman',
        email: 'info@kadnargroup.com',
        phone: '+90 532 111 22 33',
      });
    });
  });

  it('shows validation error on too-short phone number', () => {
    const updateOwnProfile = vi.fn();
    useCrmStore.setState({ updateOwnProfile });

    render(<TeamPhonePromptBanner />);

    fireEvent.change(screen.getByLabelText('Вашият WhatsApp телефонен номер'), {
      target: { value: '123' },
    });
    fireEvent.click(screen.getByLabelText('Запази моя WhatsApp номер'));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(updateOwnProfile).not.toHaveBeenCalled();
  });

  it('does not render when user already has a phone number', () => {
    useCrmStore.setState({
      user: {
        ...useCrmStore.getState().user!,
        phone: '+90 532 111 22 33',
      },
    });

    const { container } = render(<TeamPhonePromptBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('can be dismissed for the current session', () => {
    render(<TeamPhonePromptBanner />);
    fireEvent.click(screen.getByLabelText('Затвори напомнянето за номер засега'));
    expect(screen.queryByText('Запазете своя WhatsApp номер')).not.toBeInTheDocument();
  });
});
