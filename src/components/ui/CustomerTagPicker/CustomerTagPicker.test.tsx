import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CUSTOMER_TAGS } from '@/domain/constants';
import {
  CustomerTagChips,
  CustomerTagContextMenu,
  CustomerTagPicker,
} from './CustomerTagPicker';

describe('CustomerTagChips & CustomerTagPicker', () => {
  it('renders colored chips with +N overflow count when maxVisible is exceeded', () => {
    render(
      <CustomerTagChips
        tagIds={['tag_press', 'tag_karkas', 'tag_reinforced', 'tag_urgent']}
        catalog={DEFAULT_CUSTOMER_TAGS}
        maxVisible={2}
      />,
    );

    expect(screen.getByText('Прес панел стандарт')).toBeInTheDocument();
    expect(screen.getByText('Каркас (стоманена)')).toBeInTheDocument();
    expect(screen.queryByText('Усилена метална')).not.toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
  });

  it('toggles existing tags and creates + auto-attaches a new custom colored tag', async () => {
    const onChangeTags = vi.fn();
    const onCreateTag = vi.fn().mockResolvedValue({
      id: 'tag_custom_1',
      label: 'Специален проект',
      color: 'purple',
    });

    render(
      <CustomerTagPicker
        selectedTagIds={['tag_press']}
        catalog={DEFAULT_CUSTOMER_TAGS}
        writable
        onChangeTags={onChangeTags}
        onCreateTag={onCreateTag}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Добави или редактирай етикети на клиента/i }));
    expect(screen.getByRole('dialog', { name: /Селектор на етикети на клиента/i })).toBeInTheDocument();

    // Toggle an existing tag
    fireEvent.click(screen.getByRole('button', { name: 'Спешна оферта' }));
    expect(onChangeTags).toHaveBeenCalledWith(['tag_press', 'tag_urgent']);

    // Create a new custom tag in purple
    fireEvent.click(screen.getByRole('radio', { name: 'Лилав' }));
    fireEvent.change(screen.getByLabelText('Име на нов етикет'), {
      target: { value: 'Специален проект' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добави' }));

    await waitFor(() => {
      expect(onCreateTag).toHaveBeenCalledWith('Специален проект', 'purple');
      expect(onChangeTags).toHaveBeenCalledWith(['tag_press', 'tag_custom_1']);
    });
  });

  it('requires two-step confirmation before deleting a tag from the shared catalog', () => {
    const onDeleteTag = vi.fn();
    render(
      <CustomerTagPicker
        selectedTagIds={[]}
        catalog={DEFAULT_CUSTOMER_TAGS}
        writable
        onChangeTags={vi.fn()}
        onCreateTag={vi.fn().mockResolvedValue(null)}
        onDeleteTag={onDeleteTag}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Добави или редактирай етикети на клиента/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Изтрий етикет Спешна оферта от каталога' }));
    expect(onDeleteTag).not.toHaveBeenCalled();

    // Cancel works
    fireEvent.click(screen.getByRole('button', { name: 'Откажи изтриването' }));
    expect(onDeleteTag).not.toHaveBeenCalled();

    // Confirm triggers deletion
    fireEvent.click(screen.getByRole('button', { name: 'Изтрий етикет Спешна оферта от каталога' }));
    fireEvent.click(screen.getByRole('button', { name: 'Потвърди изтриването на етикет Спешна оферта' }));
    expect(onDeleteTag).toHaveBeenCalledWith('tag_urgent');
  });

  it('shows a limit warning and blocks selecting more than 12 tags', () => {
    const bigCatalog = Array.from({ length: 14 }, (_, i) => ({
      id: `tag_${i + 1}`,
      label: `Етикет ${i + 1}`,
      color: 'orange' as const,
    }));
    const selected12 = bigCatalog.slice(0, 12).map((t) => t.id);
    const onChangeTags = vi.fn();

    render(
      <CustomerTagPicker
        selectedTagIds={selected12}
        catalog={bigCatalog}
        writable
        onChangeTags={onChangeTags}
        onCreateTag={vi.fn().mockResolvedValue(null)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Добави или редактирай етикети на клиента/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Етикет 13' }));

    expect(onChangeTags).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('най-много 12 етикета');
  });

  it('ignores orphan tag IDs when styling the icon trigger button', () => {
    render(
      <CustomerTagPicker
        selectedTagIds={['deleted_orphan_tag']}
        catalog={DEFAULT_CUSTOMER_TAGS}
        writable
        triggerVariant="icon"
        onChangeTags={vi.fn()}
        onCreateTag={vi.fn().mockResolvedValue(null)}
      />,
    );

    const btn = screen.getByRole('button', { name: 'Редактирай етикетите на клиента' });
    expect(btn.className).not.toContain('bg-amber-50');
  });

  it('opens CustomerTagContextMenu for right-click / long-press, toggles tag, and closes on Escape', () => {
    const onChangeTags = vi.fn();
    const onClose = vi.fn();

    render(
      <CustomerTagContextMenu
        customerName="Kadnar Test GmbH"
        anchor={{ x: 180, y: 240 }}
        selectedTagIds={['tag_press']}
        catalog={DEFAULT_CUSTOMER_TAGS}
        onChangeTags={onChangeTags}
        onCreateTag={vi.fn().mockResolvedValue(null)}
        onClose={onClose}
      />,
    );

    expect(
      screen.getByRole('dialog', { name: 'Редактирай етикетите за Kadnar Test GmbH' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Спешна оферта' }));
    expect(onChangeTags).toHaveBeenCalledWith(['tag_press', 'tag_urgent']);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports pinning and selecting full-card color directly from CustomerTagContextMenu', () => {
    const onTogglePin = vi.fn();
    const onChangeCardColor = vi.fn();

    render(
      <CustomerTagContextMenu
        customerName="Kadnar Color GmbH"
        anchor={{ x: 160, y: 200 }}
        selectedTagIds={[]}
        catalog={DEFAULT_CUSTOMER_TAGS}
        cardColor="default"
        pinned={false}
        onChangeTags={vi.fn()}
        onChangeCardColor={onChangeCardColor}
        onTogglePin={onTogglePin}
        onCreateTag={vi.fn().mockResolvedValue(null)}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Закачи най-отгоре \(Малък квадрат\)/i }));
    expect(onTogglePin).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('radio', { name: 'Цвят на картата: Изумруд' }));
    expect(onChangeCardColor).toHaveBeenCalledWith('emerald');
  });

  it('ignores immediate backdrop click right after long-press open, and stops popover contextMenu/touchStart bubbling', () => {
    const onClose = vi.fn();
    render(
      <CustomerTagContextMenu
        customerName="Kadnar Mobile"
        anchor={{ x: 100, y: 200 }}
        selectedTagIds={[]}
        catalog={DEFAULT_CUSTOMER_TAGS}
        onChangeTags={vi.fn()}
        onCreateTag={vi.fn().mockResolvedValue(null)}
        onClose={onClose}
      />,
    );

    // Immediate synthetic click right after mount must NOT close (menu is portaled to document.body)
    const backdrop = screen.getByRole('dialog', { name: /Kadnar Mobile/i }).parentElement as HTMLElement;
    expect(backdrop.parentElement).toBe(document.body);
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();

    // Popover right-click and touchStart must not bubble to parent row
    const parentContextMenu = vi.fn();
    const parentTouchStart = vi.fn();
    render(
      <div onContextMenu={parentContextMenu} onTouchStart={parentTouchStart}>
        <CustomerTagPicker
          selectedTagIds={[]}
          catalog={DEFAULT_CUSTOMER_TAGS}
          writable
          onChangeTags={vi.fn()}
          onCreateTag={vi.fn().mockResolvedValue(null)}
        />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Добави или редактирай етикети на клиента/i }));
    const input = screen.getAllByLabelText('Име на нов етикет')[1];
    fireEvent.contextMenu(input);
    fireEvent.touchStart(input);
    expect(parentContextMenu).not.toHaveBeenCalled();
    expect(parentTouchStart).not.toHaveBeenCalled();
  });
});
