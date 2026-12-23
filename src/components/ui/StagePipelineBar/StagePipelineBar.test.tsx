import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Customer } from '@/types/crm';
import { StagePipelineBar } from './StagePipelineBar';

function sampleCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cus_1',
    companyName: 'Alpen Bau GmbH',
    contactName: 'Hans',
    phone: '+491701112233',
    email: 'hans@alpen.de',
    country: 'Almanya',
    city: 'Münih',
    address: '',
    productGroup: 'prefab_materials',
    stage: 'quote_preparing',
    rejectionReason: '',
    includesInstallation: false,
    assignedTo: 'usr_1',
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'usr_1',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
    ...overrides,
  };
}

describe('StagePipelineBar', () => {
  it('hides the redundant next-stage button and opens loss modal separately', () => {
    const onSelectStage = vi.fn();
    const onOpenLossModal = vi.fn();
    render(
      <StagePipelineBar
        customer={sampleCustomer({ stage: 'quote_preparing' })}
        writable
        showFollowUpPrompt={false}
        onSelectStage={onSelectStage}
        onOpenLossModal={onOpenLossModal}
        onToggleInstallation={vi.fn()}
        onAddFollowUpTask={vi.fn()}
        onDismissFollowUpPrompt={vi.fn()}
      />,
    );

    expect(screen.getByText('2 / 7')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Следващ:/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Загубен$/i }));
    expect(onOpenLossModal).toHaveBeenCalledTimes(1);
  });

  it('shows only the current stage pill by default and lets users switch via dropdown or dots', () => {
    const onSelectStage = vi.fn();
    render(
      <StagePipelineBar
        customer={sampleCustomer({ stage: 'quote_preparing' })}
        writable
        showFollowUpPrompt={false}
        onSelectStage={onSelectStage}
        onOpenLossModal={vi.fn()}
        onToggleInstallation={vi.fn()}
        onAddFollowUpTask={vi.fn()}
        onDismissFollowUpPrompt={vi.fn()}
      />,
    );

    // Other stages are hidden in dropdown by default
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();

    // Open dropdown and select a stage
    fireEvent.click(screen.getByRole('button', { name: /Смени етап:/i }));
    const menuItems = screen.getAllByRole('menuitem');
    expect(menuItems).toHaveLength(7);
    fireEvent.click(screen.getByRole('menuitem', { name: /Изпратена оферта/i }));
    expect(onSelectStage).toHaveBeenCalledWith('quote_sent');

    // Click a progress dot directly
    fireEvent.click(screen.getByRole('button', { name: /1\. етап:/i }));
    expect(onSelectStage).toHaveBeenCalledWith('new_lead');
  });

  it('closes dropdown on Escape without propagating to parent modal listener', () => {
    const parentEscape = vi.fn();
    document.addEventListener('keydown', parentEscape);
    try {
      render(
        <StagePipelineBar
          customer={sampleCustomer({ stage: 'quote_preparing' })}
          writable
          showFollowUpPrompt={false}
          onSelectStage={vi.fn()}
          onOpenLossModal={vi.fn()}
          onToggleInstallation={vi.fn()}
          onAddFollowUpTask={vi.fn()}
          onDismissFollowUpPrompt={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /Смени етап:/i }));
      expect(screen.getAllByRole('menuitem')).toHaveLength(7);

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
      expect(parentEscape).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', parentEscape);
    }
  });

  it('shows loss banner with reason and reopen button for lost_quote customers', () => {
    const onSelectStage = vi.fn();
    render(
      <StagePipelineBar
        customer={sampleCustomer({
          stage: 'lost_quote',
          rejectionReason: 'Teslim süresi / termin',
        })}
        writable
        showFollowUpPrompt={false}
        onSelectStage={onSelectStage}
        onOpenLossModal={vi.fn()}
        onToggleInstallation={vi.fn()}
        onAddFollowUpTask={vi.fn()}
        onDismissFollowUpPrompt={vi.fn()}
      />,
    );

    expect(screen.getByText(/Причина: Teslim süresi \/ termin/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Отвори процеса отново/i }));
    expect(onSelectStage).toHaveBeenCalledWith('quote_preparing');
  });

  it('renders 3-day follow-up suggestion banner when active', () => {
    const onAddFollowUpTask = vi.fn();
    render(
      <StagePipelineBar
        customer={sampleCustomer({ stage: 'quote_sent' })}
        writable
        showFollowUpPrompt
        onSelectStage={vi.fn()}
        onOpenLossModal={vi.fn()}
        onToggleInstallation={vi.fn()}
        onAddFollowUpTask={onAddFollowUpTask}
        onDismissFollowUpPrompt={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ Проследяване след 3 дни/i }));
    expect(onAddFollowUpTask).toHaveBeenCalledTimes(1);
  });

  it('opens passive modal from active bar and renders passive banner with reactivate button', () => {
    const onOpenPassiveModal = vi.fn();
    const onSelectStage = vi.fn();
    const { rerender } = render(
      <StagePipelineBar
        customer={sampleCustomer({ stage: 'quote_preparing' })}
        writable
        showFollowUpPrompt={false}
        onSelectStage={onSelectStage}
        onOpenPassiveModal={onOpenPassiveModal}
        onOpenLossModal={vi.fn()}
        onToggleInstallation={vi.fn()}
        onAddFollowUpTask={vi.fn()}
        onDismissFollowUpPrompt={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Пасивен$/i }));
    expect(onOpenPassiveModal).toHaveBeenCalledTimes(1);

    rerender(
      <StagePipelineBar
        customer={sampleCustomer({ stage: 'passive', rejectionReason: 'Изчаква парцел' })}
        writable
        showFollowUpPrompt={false}
        onSelectStage={onSelectStage}
        onOpenPassiveModal={onOpenPassiveModal}
        onOpenLossModal={vi.fn()}
        onToggleInstallation={vi.fn()}
        onAddFollowUpTask={vi.fn()}
        onDismissFollowUpPrompt={vi.fn()}
      />,
    );

    expect(screen.getByText(/Бележка: Изчаква парцел/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Редактирай \/ Напомняне/i }));
    expect(onOpenPassiveModal).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /Върни в активни/i }));
    expect(onSelectStage).toHaveBeenCalledWith('new_lead');
  });
});
