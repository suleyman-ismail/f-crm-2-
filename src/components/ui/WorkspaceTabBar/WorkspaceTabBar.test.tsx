import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceTabBar } from '@/components/ui/WorkspaceTabBar/WorkspaceTabBar';
import {
  DASHBOARD_TAB_ID,
  makeCustomerTab,
  makeSectionTab,
} from '@/domain/workspaceTabs';
import { useCrmStore } from '@/store/useCrmStore';
import type { Customer, UserProfile } from '@/types/crm';

const USER: UserProfile = {
  id: 'usr_1',
  username: 'admin',
  fullName: 'Администратор',
  email: 'admin@flexi-home.eu',
  role: 'ADMIN',
  canViewCosts: true,
  active: true,
  createdAt: '2026-12-20T00:00:00Z',
};

const CUSTOMERS: Customer[] = [
  {
    id: 'cus_1',
    companyName: 'Алфа Строй ООД',
    contactName: 'Георги Иванов',
    phone: '+359888111222',
    email: 'alfa@example.com',
    country: 'България',
    city: 'София',
    address: '',
    productGroup: 'prefab_materials',
    stage: 'new_lead',
    rejectionReason: '',
    includesInstallation: false,
    cardColor: 'amber',
    assignedTo: 'usr_1',
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'usr_1',
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  },
  {
    id: 'cus_2',
    companyName: 'Бета Дом ЕООД',
    contactName: 'Елена Димитрова',
    phone: '+359888333444',
    email: 'beta@example.com',
    country: 'България',
    city: 'Пловдив',
    address: '',
    productGroup: 'light_steel',
    stage: 'quote_sent',
    rejectionReason: '',
    includesInstallation: true,
    cardColor: 'emerald',
    assignedTo: 'usr_1',
    driveFolderId: '',
    driveFolderUrl: '',
    createdBy: 'usr_1',
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  },
];

describe('WorkspaceTabBar', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    useCrmStore.setState({
      user: USER,
      customers: CUSTOMERS,
      workspaceTabs: [makeSectionTab('dashboard')],
      activeWorkspaceTabId: DASHBOARD_TAB_ID,
      activeTab: 'dashboard',
      selectedCustomerId: null,
      customerViewMode: 'modal',
      selectedCustomerTab: 'notes',
    });
  });

  it('keeps Табло pinned with no close button and ignores middle-click on it', () => {
    render(<WorkspaceTabBar />);

    const dashboardBtn = screen.getByRole('button', { name: 'Табло' });
    expect(dashboardBtn).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: 'Затвори раздел Табло' })).not.toBeInTheDocument();

    act(() => {
      dashboardBtn
        .closest('li')!
        .dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
    });

    expect(useCrmStore.getState().workspaceTabs.map((t) => t.id)).toEqual([DASHBOARD_TAB_ID]);
  });

  it('renders customer tab with label and stripeColor dot and closes via button and middle-click', () => {
    useCrmStore.setState({
      workspaceTabs: [
        makeSectionTab('dashboard'),
        makeCustomerTab('cus_1', 'notes'),
        makeCustomerTab('cus_2', 'pricing'),
      ],
      activeWorkspaceTabId: 'customer:cus_1',
    });

    render(<WorkspaceTabBar />);

    const alphaBtn = screen.getByRole('button', { name: 'Алфа Строй ООД' });
    const colorDot = alphaBtn.querySelector('span[aria-hidden="true"]');
    expect(colorDot).not.toBeNull();
    expect(colorDot).toHaveStyle({ backgroundColor: '#F59E0B' });

    const betaBtn = screen.getByRole('button', { name: 'Бета Дом ЕООД' });
    const betaDot = betaBtn.querySelector('span[aria-hidden="true"]');
    expect(betaDot).toHaveStyle({ backgroundColor: '#10B981' });

    // Close cus_1 via close button
    fireEvent.click(screen.getByRole('button', { name: 'Затвори раздел Алфа Строй ООД' }));
    expect(useCrmStore.getState().workspaceTabs.map((t) => t.id)).toEqual([
      DASHBOARD_TAB_ID,
      'customer:cus_2',
    ]);

    // Non-middle auxclick should not close cus_2
    const betaItem = screen.getByRole('button', { name: 'Бета Дом ЕООД' }).closest('li')!;
    act(() => {
      betaItem.dispatchEvent(
        new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 0 }),
      );
    });
    expect(useCrmStore.getState().workspaceTabs.some((t) => t.id === 'customer:cus_2')).toBe(true);

    // Middle-click (button = 1) closes cus_2
    act(() => {
      betaItem.dispatchEvent(
        new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }),
      );
    });
    expect(useCrmStore.getState().workspaceTabs.map((t) => t.id)).toEqual([DASHBOARD_TAB_ID]);
  });

  it('shows bulk options menu when >=2 closable tabs exist and triggers close actions', () => {
    useCrmStore.setState({
      workspaceTabs: [makeSectionTab('dashboard'), makeCustomerTab('cus_1', 'notes')],
      activeWorkspaceTabId: 'customer:cus_1',
    });

    const { rerender } = render(<WorkspaceTabBar />);
    expect(screen.queryByRole('button', { name: 'Опции за разделите' })).not.toBeInTheDocument();

    act(() => {
      useCrmStore.setState({
        workspaceTabs: [
          makeSectionTab('dashboard'),
          makeSectionTab('customers'),
          makeCustomerTab('cus_1', 'notes'),
          makeCustomerTab('cus_2', 'pricing'),
        ],
        activeWorkspaceTabId: 'customer:cus_1',
      });
    });
    rerender(<WorkspaceTabBar />);

    const menuBtn = screen.getByRole('button', { name: 'Опции за разделите' });
    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Затвори всички клиентски раздели' }));

    expect(useCrmStore.getState().workspaceTabs.map((t) => t.id)).toEqual([
      DASHBOARD_TAB_ID,
      'section:customers',
    ]);
    expect(useCrmStore.getState().activeWorkspaceTabId).toBe('section:customers');

    // Reopen two customer tabs and test Затвори останалите раздели
    act(() => {
      useCrmStore.setState({
        workspaceTabs: [
          makeSectionTab('dashboard'),
          makeSectionTab('customers'),
          makeCustomerTab('cus_1', 'notes'),
          makeCustomerTab('cus_2', 'pricing'),
        ],
        activeWorkspaceTabId: 'customer:cus_2',
      });
    });
    rerender(<WorkspaceTabBar />);

    fireEvent.click(screen.getByRole('button', { name: 'Опции за разделите' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Затвори останалите раздели' }));

    expect(useCrmStore.getState().workspaceTabs.map((t) => t.id)).toEqual([
      DASHBOARD_TAB_ID,
      'customer:cus_2',
    ]);
    expect(useCrmStore.getState().activeWorkspaceTabId).toBe('customer:cus_2');
  });

  it('omits Затвори всички клиентски раздели when no customer tabs are open', () => {
    useCrmStore.setState({
      workspaceTabs: [
        makeSectionTab('dashboard'),
        makeSectionTab('customers'),
        makeSectionTab('journal'),
      ],
      activeWorkspaceTabId: 'section:journal',
    });

    render(<WorkspaceTabBar />);

    fireEvent.click(screen.getByRole('button', { name: 'Опции за разделите' }));
    expect(
      screen.getByRole('menuitem', { name: 'Затвори останалите раздели' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Затвори всички клиентски раздели' }),
    ).not.toBeInTheDocument();
  });
});
