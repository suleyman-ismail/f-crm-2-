import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopSidebar } from '@/components/ui/DesktopSidebar/DesktopSidebar';
import { SIDEBAR_COLLAPSED_KEY } from '@/domain/workspaceTabs';
import { useCrmStore } from '@/store/useCrmStore';
import type { CustomerTask, UserProfile } from '@/types/crm';

const SALES_USER: UserProfile = {
  id: 'usr_sales',
  username: 'ivan',
  fullName: 'Иван Петров',
  email: 'ivan@flexi-home.eu',
  role: 'SALES',
  canViewCosts: false,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const VIEWER_USER: UserProfile = {
  id: 'usr_viewer',
  username: 'observer',
  fullName: 'Мария Георгиева',
  email: 'viewer@flexi-home.eu',
  role: 'VIEWER',
  canViewCosts: false,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const SEED_TASKS: CustomerTask[] = [
  {
    id: 'tsk_1',
    customerId: 'cus_1',
    title: 'Обаждане за оферта',
    notes: '',
    dueAt: '2026-12-24T09:00:00Z',
    assignedTo: 'usr_sales',
    notifyUsers: [],
    completed: false,
    completedAt: '',
    createdBy: 'usr_sales',
    createdAt: '2026-12-20T00:00:00Z',
  },
  {
    id: 'tsk_2',
    customerId: 'cus_2',
    title: 'Изпращане на чертеж',
    notes: '',
    dueAt: '2026-12-25T10:00:00Z',
    assignedTo: 'usr_sales',
    notifyUsers: [],
    completed: false,
    completedAt: '',
    createdBy: 'usr_sales',
    createdAt: '2026-12-20T00:00:00Z',
  },
  {
    id: 'tsk_done',
    customerId: 'cus_1',
    title: 'Завършена задача',
    notes: '',
    dueAt: '2026-12-21T10:00:00Z',
    assignedTo: 'usr_sales',
    notifyUsers: [],
    completed: true,
    completedAt: '2026-12-21T12:00:00Z',
    createdBy: 'usr_sales',
    createdAt: '2026-12-20T00:00:00Z',
  },
  {
    id: 'tsk_other',
    customerId: 'cus_3',
    title: 'Чужда задача',
    notes: '',
    dueAt: '2026-12-26T10:00:00Z',
    assignedTo: 'usr_other',
    notifyUsers: [],
    completed: false,
    completedAt: '',
    createdBy: 'usr_other',
    createdAt: '2026-12-20T00:00:00Z',
  },
];

describe('DesktopSidebar', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useCrmStore.setState({
      sidebarCollapsed: false,
      activeWorkspaceTabId: 'section:dashboard',
      activeTab: 'dashboard',
      newCustomerModalOpen: false,
      generalChatOpen: false,
      darkMode: false,
      syncing: false,
      isOnline: true,
      pendingSyncCount: 0,
      user: SALES_USER,
      customerMessages: [],
      notifications: [],
      tasks: SEED_TASKS,
    });
  });

  it('renders Bulgarian primary navigation items without any mail/inbox item', () => {
    render(<DesktopSidebar />);

    const nav = screen.getByRole('navigation', { name: 'Основно настолно меню' });
    expect(within(nav).getByRole('button', { name: 'Меню: Табло' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Меню: Клиенти' })).toBeInTheDocument();
    expect(
      within(nav).getByRole('button', { name: /Меню: Календар и задачи/ }),
    ).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Меню: Дневник' })).toBeInTheDocument();

    expect(screen.queryByText(/Genel Mailler/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Поща/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Имейли/i)).not.toBeInTheDocument();
  });

  it('toggles collapse/expand, updates aria-expanded, and persists fcrm_sidebar_collapsed_v1', () => {
    render(<DesktopSidebar />);

    const collapseBtn = screen.getByRole('button', { name: 'Свий лявото меню' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(collapseBtn);

    const expandBtn = screen.getByRole('button', { name: 'Разшири лявото меню' });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');

    fireEvent.click(expandBtn);

    const collapsedAgain = screen.getByRole('button', { name: 'Свий лявото меню' });
    expect(collapsedAgain).toHaveAttribute('aria-expanded', 'true');
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('0');
  });

  it('shows Нов клиент CTA for writable users and hides it for VIEWER', () => {
    const { rerender } = render(<DesktopSidebar />);

    const createBtn = screen.getByRole('button', { name: 'Добави нов клиент' });
    expect(createBtn).toBeInTheDocument();
    fireEvent.click(createBtn);
    expect(useCrmStore.getState().newCustomerModalOpen).toBe(true);

    act(() => {
      useCrmStore.setState({ user: VIEWER_USER });
    });
    rerender(<DesktopSidebar />);

    expect(screen.queryByRole('button', { name: 'Добави нов клиент' })).not.toBeInTheDocument();
  });

  it('displays only the current user open tasks count badge on Календар и задачи', () => {
    render(<DesktopSidebar />);

    const calendarBtn = screen.getByRole('button', { name: 'Меню: Календар и задачи (2)' });
    expect(within(calendarBtn).getByText('2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Свий лявото меню' }));

    const collapsedCalendarBtn = screen.getByRole('button', {
      name: 'Меню: Календар и задачи (2)',
    });
    expect(within(collapsedCalendarBtn).getByText('2')).toBeInTheDocument();
  });
});
