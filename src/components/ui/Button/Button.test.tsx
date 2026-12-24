import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from './Button';

describe('Button', () => {
  it('renders with default Flexi Home variant and accessible name', () => {
    render(<Button>Запази</Button>);
    const btn = screen.getByRole('button', { name: 'Запази' });
    expect(btn).toBeInTheDocument();
    expect(btn.className).toContain('bg-[#F37321]');
  });

  it('supports outline and sm variants', () => {
    render(
      <Button variant="outline" size="sm" aria-label="Затвори">
        Затвори
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Затвори' });
    expect(btn.className).toContain('border');
    expect(btn.className).toContain('h-8');
  });
});
