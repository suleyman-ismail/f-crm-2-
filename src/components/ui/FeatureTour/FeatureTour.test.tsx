import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FEATURE_TOUR_STEPS } from '@/domain/featureTour';
import { FeatureTour } from './FeatureTour';

describe('FeatureTour', () => {
  it('steps through Bulgarian tour slides and completes cleanly', () => {
    const onClose = vi.fn();
    const onComplete = vi.fn();
    const onNavigateTab = vi.fn();

    render(
      <FeatureTour
        open
        steps={FEATURE_TOUR_STEPS.slice(0, 2)}
        onClose={onClose}
        onComplete={onComplete}
        onNavigateTab={onNavigateTab}
      />,
    );

    expect(screen.getByText('Тънки зебра редове и цветна линия')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Напред' }));
    expect(screen.getByText('Фиксирани колони и бързо обаждане')).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Завърши' }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
