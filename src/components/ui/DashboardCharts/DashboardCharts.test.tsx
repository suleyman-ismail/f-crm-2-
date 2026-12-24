import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DashboardCharts } from './DashboardCharts';

describe('DashboardCharts', () => {
  it('renders empty states when there is no stage or country data', () => {
    render(<DashboardCharts stageData={[]} countryData={[]} />);
    expect(screen.getByText('Все още няма клиенти в активен етап.')).toBeInTheDocument();
    expect(screen.getByText('Все още няма данни по държави.')).toBeInTheDocument();
  });

  it('renders both Bulgarian chart titles when data is provided', () => {
    render(
      <DashboardCharts
        stageData={[{ id: 'new_lead', label: 'Нов', count: 3, color: '#F37321' }]}
        countryData={[{ country: 'България', count: 3 }]}
      />,
    );
    expect(screen.getByText('Разпределение по етапи')).toBeInTheDocument();
    expect(screen.getByText('Най-активни държави')).toBeInTheDocument();
  });
});
