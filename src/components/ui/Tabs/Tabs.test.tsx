import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';

describe('Tabs', () => {
  it('renders accessible tabs and shows active content', () => {
    render(
      <Tabs defaultValue="active">
        <TabsList aria-label="Статус">
          <TabsTrigger value="active">Активни</TabsTrigger>
          <TabsTrigger value="passive">Пасивни</TabsTrigger>
        </TabsList>
        <TabsContent value="active">Активен списък</TabsContent>
        <TabsContent value="passive">Пасивен списък</TabsContent>
      </Tabs>,
    );
    expect(screen.getByRole('tab', { name: 'Активни' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('Активен списък')).toBeInTheDocument();
  });
});
