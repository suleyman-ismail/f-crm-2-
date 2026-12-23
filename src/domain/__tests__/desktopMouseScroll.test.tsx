import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CustomerTagContextMenu } from '@/components/ui/CustomerTagPicker/CustomerTagPicker';
import { DEFAULT_CUSTOMER_TAGS } from '@/domain/constants';
import { CustomersBoardView } from '@/features/customers/CustomersBoardView';

describe('Desktop mouse scroll & Kanban pan regression suite', () => {
  it('keeps html and body free of overflow-x: clip and overscroll-behavior-y: contain so wheel hit-testing never stalls', () => {
    const cssPath = path.resolve(__dirname, '../../styles/index.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    const htmlMatch = css.match(/html\s*\{([^}]*)\}/);
    const bodyMatch = css.match(/\nbody\s*\{([^}]*)\}/);

    expect(htmlMatch?.[1] ?? '').not.toContain('overflow-x');
    expect(htmlMatch?.[1] ?? '').not.toContain('overscroll-behavior');
    expect(bodyMatch?.[1] ?? '').not.toContain('overflow-x');
    expect(css).toContain('#root');
  });

  it('keeps CustomerTagContextMenu backdrop pointer-events-none on desktop (sm:) so mouse wheel scrolling is never trapped', () => {
    render(
      <CustomerTagContextMenu
        customerName="Kadnar Desktop GmbH"
        anchor={{ x: 200, y: 200 }}
        selectedTagIds={[]}
        catalog={DEFAULT_CUSTOMER_TAGS}
        onChangeTags={vi.fn()}
        onCreateTag={vi.fn().mockResolvedValue(null)}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Редактирай етикетите за Kadnar Desktop GmbH' });
    const backdrop = dialog.parentElement as HTMLElement;
    expect(backdrop.className).toContain('sm:pointer-events-none');
    expect(dialog.className).toContain('pointer-events-auto');
  });

  it('pans CustomersBoardView horizontally when dragging empty board space with left mouse button and via Sola/Sağa buttons', () => {
    const scrollByMock = vi.fn();

    render(
      <CustomersBoardView
        customers={[]}
        customerTags={DEFAULT_CUSTOMER_TAGS}
        users={[]}
        customerMessages={[]}
        tasks={[]}
        writable
        onOpenCustomer={vi.fn()}
        onChangeStage={vi.fn()}
        onRequestLost={vi.fn()}
      />,
    );

    const scroller = screen.getByTestId('customers-board-scroller');
    scroller.scrollLeft = 100;
    scroller.scrollBy = scrollByMock;

    // Mouse grab-to-pan on empty board space
    fireEvent.mouseDown(scroller, { button: 0, clientX: 500 });
    fireEvent.mouseMove(window, { clientX: 320 });
    expect(scroller.scrollLeft).toBe(280);
    fireEvent.mouseUp(window);

    // Наляво / Надясно buttons
    fireEvent.click(screen.getByRole('button', { name: 'Превърти таблото надясно' }));
    expect(scrollByMock).toHaveBeenCalledWith({ left: 360, behavior: 'smooth' });

    fireEvent.click(screen.getByRole('button', { name: 'Превърти таблото наляво' }));
    expect(scrollByMock).toHaveBeenCalledWith({ left: -360, behavior: 'smooth' });
  });
});
