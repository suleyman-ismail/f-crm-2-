import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { triggerHaptic } from '@/domain/haptics';
import { useMobileKeyboardOpen } from '@/hooks/useMobileKeyboardOpen';
import { PULL_REFRESH_THRESHOLD, usePullToRefresh } from '@/hooks/usePullToRefresh';

function createTouchEvent(type: string, clientY: number, clientX = 100): TouchEvent {
  const touch = { clientX, clientY } as Touch;
  const ev = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [touch] });
  return ev;
}

describe('mobile UX hooks & haptics', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('triggerHaptic invokes navigator.vibrate safely when available', () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      configurable: true,
    });

    triggerHaptic('light');
    triggerHaptic('success');

    expect(vibrateMock).toHaveBeenNthCalledWith(1, 10);
    expect(vibrateMock).toHaveBeenNthCalledWith(2, [12, 35, 16]);
  });

  it('usePullToRefresh triggers onRefresh when pulled past threshold at top of page', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });

    const { result } = renderHook(() =>
      usePullToRefresh({
        enabled: true,
        isRefreshing: false,
        onRefresh,
      }),
    );

    act(() => {
      window.dispatchEvent(createTouchEvent('touchstart', 100));
      window.dispatchEvent(createTouchEvent('touchmove', 260));
    });

    expect(result.current.isPulling).toBe(true);
    expect(result.current.pullDistance).toBeGreaterThanOrEqual(PULL_REFRESH_THRESHOLD);
    expect(result.current.isArmed).toBe(true);

    act(() => {
      window.dispatchEvent(createTouchEvent('touchend', 260));
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(result.current.pullDistance).toBe(0);
  });

  it('usePullToRefresh ignores pull gestures while a modal dialog is open', () => {
    const onRefresh = vi.fn();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);

    renderHook(() =>
      usePullToRefresh({
        enabled: true,
        isRefreshing: false,
        onRefresh,
      }),
    );

    act(() => {
      window.dispatchEvent(createTouchEvent('touchstart', 100));
      window.dispatchEvent(createTouchEvent('touchmove', 280));
      window.dispatchEvent(createTouchEvent('touchend', 280));
    });

    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('useMobileKeyboardOpen detects focused text input on mobile viewport', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });

    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);

    const { result } = renderHook(() => useMobileKeyboardOpen());
    expect(result.current).toBe(false);

    act(() => {
      input.focus();
      window.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(result.current).toBe(true);

    act(() => {
      input.blur();
      window.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(result.current).toBe(false);
  });
});
