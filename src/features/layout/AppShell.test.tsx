import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppShell } from './AppShell';
import { DASHBOARD_TAB_ID, makeSectionTab } from '@/domain/workspaceTabs';
import { useCrmStore } from '@/store/useCrmStore';

describe('AppShell mobile more menu', () => {
  beforeEach(() => {
    localStorage.clear();
    useCrmStore.setState({
      activeTab: 'dashboard',
      workspaceTabs: [makeSectionTab('dashboard')],
      activeWorkspaceTabId: DASHBOARD_TAB_ID,
      customers: [],
      notifications: [],
      customerMessages: [],
      tasks: [],
      user: {
        id: 'usr_1',
        username: 'ivan',
        fullName: 'Иван Петров',
        email: 'ivan@flexi-home.eu',
        role: 'SALES',
        canViewCosts: false,
        active: true,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    });
  });

  it('opens the mobile Още drawer and closes it on Escape', () => {
    render(
      <AppShell>
        <div>Content</div>
      </AppShell>,
    );

    const moreBtn = screen.getByRole('button', { name: 'Долно меню: Още' });
    fireEvent.click(moreBtn);
    expect(screen.getByRole('dialog', { name: 'Други страници и инструменти' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Други страници и инструменти' }),
    ).not.toBeInTheDocument();
  });
});
