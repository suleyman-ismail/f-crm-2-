import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Input } from './Input';

describe('Input', () => {
  it('renders accessible input with Flexi Home focus styles', () => {
    render(<Input aria-label="Търсене" placeholder="Търси клиент..." />);
    const input = screen.getByLabelText('Търсене');
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('type', 'text');
    expect(input.className).toContain('rounded-xl');
  });
});
