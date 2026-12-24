import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './DropdownMenu';

describe('DropdownMenu', () => {
  it('renders trigger cleanly and shows items when open', () => {
    render(
      <DropdownMenu open modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button">Опции</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Редактирай</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(screen.getByRole('button', { name: 'Опции' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Редактирай' })).toBeInTheDocument();
  });
});
