import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { compareVersions, usePwaUpdates } from '@/hooks/usePwaUpdates';
import { APP_VERSION } from '@/domain/constants';

describe('compareVersions', () => {
  it('compares semantic versions accurately', () => {
    expect(compareVersions('1.3.15', '1.3.14')).toBe(1);
    expect(compareVersions('1.3.14', '1.3.15')).toBe(-1);
    expect(compareVersions('1.3.15', '1.3.15')).toBe(0);
    expect(compareVersions('1.10.0', '1.3.15')).toBe(1);
    expect(compareVersions('v2.0.0', '1.9.9')).toBe(1);
  });
});

describe('usePwaUpdates', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not re-open WhatsNew modal on window focus after dismissal even if remote is newer', async () => {
    localStorage.setItem('fcrm_seen_version', APP_VERSION);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        version: '9.9.9',
        releasedAt: '2026-12-23',
        title: 'F CRM v9.9.9',
        highlights: ['Test'],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => usePwaUpdates(''));

    await waitFor(() => {
      expect(result.current.whatsNewRelease?.version).toBe('9.9.9');
      expect(result.current.updateReady).toBe(true);
    });

    act(() => {
      result.current.dismissWhatsNew();
    });

    expect(result.current.whatsNewRelease).toBeNull();
    expect(localStorage.getItem('fcrm_seen_version')).toBe('9.9.9');

    // Simulate returning to the tab after throttle window
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60 * 1000);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    });
    nowSpy.mockRestore();

    expect(result.current.whatsNewRelease).toBeNull();
  });

  it('ignores older or equal remote version.json responses', async () => {
    localStorage.setItem('fcrm_seen_version', APP_VERSION);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          version: '1.0.0',
          releasedAt: '2026-12-20',
          title: 'Older cached version',
          highlights: ['Old'],
        }),
      }),
    );

    const { result } = renderHook(() => usePwaUpdates(''));

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.updateReady).toBe(false);
    expect(result.current.whatsNewRelease).toBeNull();
  });

  it('allows dismissing the top update banner without showing it again for the same version', async () => {
    localStorage.setItem('fcrm_seen_version', APP_VERSION);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          version: '9.9.8',
          releasedAt: '2026-12-23',
          title: 'F CRM v9.9.8',
          highlights: ['Test'],
        }),
      }),
    );

    const { result } = renderHook(() => usePwaUpdates(''));

    await waitFor(() => {
      expect(result.current.updateReady).toBe(true);
    });

    act(() => {
      result.current.dismissUpdateBanner();
    });

    expect(result.current.updateReady).toBe(false);
    expect(localStorage.getItem('fcrm_dismissed_banner_version')).toBe('9.9.8');
  });
});
