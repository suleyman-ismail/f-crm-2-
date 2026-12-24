import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Select } from './Select';

describe('Select', () => {
  it('renders accessible select with shadcn/ui styling', () => {
    render(
      <Select aria-label="Филтър">
        <option value="all">Всички</option>
        <option value="active">Активни</option>
      </Select>,
    );
    const select = screen.getByLabelText('Филтър');
    expect(select).toBeInTheDocument();
    expect(select.className).toContain('rounded-xl');
  });
});
