import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Customer } from '@/types/crm';
import { QuickStageMenu } from './QuickStageMenu';

const sampleCustomer: Customer = {
  id: 'cus_1',
  companyName: 'Balkan Steel Ltd',
  contactName: 'Ivan',
  phone: '+359881112233',
  email: 'ivan@balkan.bg',
  country: 'Bulgaristan',
  city: 'Sofya',
  address: '',
  productGroup: 'light_steel',
  stage: 'new_lead',
  rejectionReason: '',
  includesInstallation: false,
  assignedTo: 'usr_1',
  driveFolderId: '',
  driveFolderUrl: '',
  createdBy: 'usr_1',
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
};

describe('QuickStageMenu', () => {
  it('opens dropdown menu and triggers stage or lost callbacks without bubbling', () => {
    const onSelectStage = vi.fn();
    const onSelectLost = vi.fn();
    const parentClick = vi.fn();

    render(
      <div onClick={parentClick}>
        <QuickStageMenu
          customer={sampleCustomer}
          writable
          onSelectStage={onSelectStage}
          onSelectLost={onSelectLost}
        />
      </div>,
    );

    const trigger = screen.getByRole('button', {
      name: /Смени етапа на Balkan Steel Ltd/i,
    });
    fireEvent.click(trigger);
    expect(parentClick).not.toHaveBeenCalled();

    expect(screen.queryByRole('menuitem', { name: /Следващ:/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: /Подготовка на оферта/i }));
    expect(onSelectStage).toHaveBeenCalledWith('quote_preparing');

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: /Загубена оферта/i }));
    expect(onSelectLost).toHaveBeenCalledWith('lost_quote');
  });

  it('uses mobile-safe start alignment by default and supports explicit start alignment', () => {
    const { rerender } = render(
      <QuickStageMenu
        customer={sampleCustomer}
        writable
        onSelectStage={() => undefined}
        onSelectLost={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Смени етапа на Balkan Steel Ltd/i }));
    const responsiveMenu = screen.getByRole('menu');
    expect(responsiveMenu.className).toContain('start-0');
    expect(responsiveMenu.className).toContain('sm:end-0');
    expect(responsiveMenu.className).toContain('max-w-[calc(100vw-2rem)]');

    rerender(
      <QuickStageMenu
        customer={sampleCustomer}
        writable
        align="start"
        onSelectStage={() => undefined}
        onSelectLost={() => undefined}
      />,
    );
    const startMenu = screen.getByRole('menu');
    expect(startMenu.className).toContain('start-0');
    expect(startMenu.className).not.toContain('sm:end-0');
  });

  it('automatically flips menu upward when trigger is near the bottom of the viewport', () => {
    const origInnerHeight = window.innerHeight;
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 780 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });

    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 620,
      bottom: 652,
      left: 16,
      right: 120,
      width: 104,
      height: 32,
      x: 16,
      y: 620,
      toJSON: () => ({}),
    });

    try {
      render(
        <QuickStageMenu
          customer={sampleCustomer}
          writable
          onSelectStage={() => undefined}
          onSelectLost={() => undefined}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /Смени етапа на Balkan Steel Ltd/i }));
      const menu = screen.getByRole('menu');
      expect(menu.getAttribute('data-placement')).toBe('top');
      expect(menu.className).toContain('bottom-full');
      expect(menu.className).toContain('mb-1.5');
    } finally {
      rectSpy.mockRestore();
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerHeight });
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origInnerWidth });
    }
  });

  it('triggers onSelectPassive when choosing Пасивен (в изчакване)...', () => {
    const onSelectPassive = vi.fn();
    render(
      <QuickStageMenu
        customer={sampleCustomer}
        writable
        onSelectStage={vi.fn()}
        onSelectPassive={onSelectPassive}
        onSelectLost={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Смени етапа на Balkan Steel Ltd/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Пасивен \(в изчакване\)/i }));
    expect(onSelectPassive).toHaveBeenCalledTimes(1);
  });
});
