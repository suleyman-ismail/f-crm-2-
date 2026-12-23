import { beforeEach, describe, expect, it } from 'vitest';
import { lockBodyScroll, resetBodyScrollLockForTests } from '@/domain/bodyScrollLock';

describe('bodyScrollLock', () => {
  beforeEach(() => {
    resetBodyScrollLockForTests();
  });

  it('keeps body locked until all stacked modals release their lock', () => {
    expect(document.body.style.overflow).toBe('');
    const releaseOuter = lockBodyScroll();
    expect(document.body.style.overflow).toBe('hidden');

    const releaseInner = lockBodyScroll();
    expect(document.body.style.overflow).toBe('hidden');

    // Releasing inner modal must NOT unlock while outer modal is still open
    releaseInner();
    expect(document.body.style.overflow).toBe('hidden');

    // Double-releasing inner modal must be idempotent
    releaseInner();
    expect(document.body.style.overflow).toBe('hidden');

    // Releasing outer modal restores scroll cleanly
    releaseOuter();
    expect(document.body.style.overflow).toBe('');
  });
});
