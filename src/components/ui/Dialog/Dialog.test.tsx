import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './Dialog';

describe('Dialog', () => {
  it('renders open dialog content with title and description', () => {
    render(
      <Dialog open modal={false}>
        <DialogContent>
          <DialogTitle>Нов клиент</DialogTitle>
          <DialogDescription>Въведете данни</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Нов клиент')).toBeInTheDocument();
    expect(screen.getByText('Въведете данни')).toBeInTheDocument();
  });
});
