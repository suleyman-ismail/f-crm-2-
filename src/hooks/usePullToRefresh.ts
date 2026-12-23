import { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '@/domain/haptics';

export const PULL_REFRESH_THRESHOLD = 64;
const MAX_PULL_DISTANCE = 104;
const PULL_DAMPING = 0.48;

export interface UsePullToRefreshOptions {
  enabled: boolean;
  isRefreshing: boolean;
  onRefresh: () => void | Promise<void>;
}

export interface PullToRefreshState {
  pullDistance: number;
  isArmed: boolean;
  isPulling: boolean;
}

function isEditableOrBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"], [data-no-pull-refresh]')) {
    return true;
  }
  return false;
}

function hasAnyOpenDialog(): boolean {
  return document.querySelectorAll('[role="dialog"]').length > 0;
}

function hasScrolledAncestor(target: EventTarget | null): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollTop > 2 && node.scrollHeight > node.clientHeight) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * Mobile touch pull-to-refresh at top of page (scrollY <= 0).
 * Automatically disabled when any modal/dialog is open or when touching editable controls.
 */
export function usePullToRefresh({
  enabled,
  isRefreshing,
  onRefresh,
}: UsePullToRefreshOptions): PullToRefreshState {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const isRefreshingRef = useRef(isRefreshing);
  isRefreshingRef.current = isRefreshing;

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const distanceRef = useRef(0);
  const armedHapticFiredRef = useRef(false);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const reset = () => {
      startYRef.current = null;
      startXRef.current = null;
      distanceRef.current = 0;
      armedHapticFiredRef.current = false;
      setPullDistance(0);
      setIsPulling(false);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (hasAnyOpenDialog()) return;
      if (isEditableOrBlockedTarget(e.target)) return;
      if (hasScrolledAncestor(e.target)) return;

      startYRef.current = e.touches[0].clientY;
      startXRef.current = e.touches[0].clientX;
      distanceRef.current = 0;
      armedHapticFiredRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || startXRef.current === null) return;
      if (isRefreshingRef.current || hasAnyOpenDialog()) {
        reset();
        return;
      }

      const touch = e.touches[0];
      if (!touch) return;

      const dy = touch.clientY - startYRef.current;
      const dx = touch.clientX - startXRef.current;

      // Immediately hand off to native scrolling when user swipes upward (scroll down) or horizontally
      if (dy < -6 || (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.15)) {
        reset();
        return;
      }
      if (dy <= 0 || Math.abs(dx) > dy * 1.15) {
        if (distanceRef.current > 0) reset();
        return;
      }

      if (window.scrollY > 2) {
        reset();
        return;
      }

      const damped = Math.min(MAX_PULL_DISTANCE, Math.round(dy * PULL_DAMPING));
      if (damped > 6) {
        distanceRef.current = damped;
        setIsPulling(true);
        setPullDistance(damped);

        if (damped >= PULL_REFRESH_THRESHOLD && !armedHapticFiredRef.current) {
          armedHapticFiredRef.current = true;
          triggerHaptic('light');
        } else if (damped < PULL_REFRESH_THRESHOLD && armedHapticFiredRef.current) {
          armedHapticFiredRef.current = false;
        }
      }
    };

    const onTouchEnd = () => {
      if (startYRef.current === null) return;
      const reached = distanceRef.current >= PULL_REFRESH_THRESHOLD;
      reset();
      if (reached && !isRefreshingRef.current) {
        triggerHaptic('medium');
        void onRefreshRef.current();
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, [enabled]);

  return {
    pullDistance,
    isArmed: pullDistance >= PULL_REFRESH_THRESHOLD,
    isPulling,
  };
}
