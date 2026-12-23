/**
 * Reference-counted body scroll lock for stacked modals and drawers.
 * Prevents nested overlays (e.g., EmailModal inside CustomerQuickModal) from
 * prematurely unlocking or leaving document.body stuck with overflow: hidden.
 */

let lockCount = 0;
let savedOverflow = '';

export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  lockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0 && typeof document !== 'undefined') {
      document.body.style.overflow = savedOverflow;
    }
  };
}

export function resetBodyScrollLockForTests(): void {
  lockCount = 0;
  savedOverflow = '';
  if (typeof document !== 'undefined') {
    document.body.style.overflow = '';
  }
}
