import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Card, CardContent, CardHeader, CardTitle } from './Card';

describe('Card', () => {
  it('renders Card structure cleanly', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Обобщение</CardTitle>
        </CardHeader>
        <CardContent>12 активни клиента</CardContent>
      </Card>,
    );
    expect(screen.getByText('Обобщение')).toBeInTheDocument();
    expect(screen.getByText('12 активни клиента')).toBeInTheDocument();
  });
});
