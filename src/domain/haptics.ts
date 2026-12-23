export type HapticKind = 'light' | 'medium' | 'success';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  light: 10,
  medium: 18,
  success: [12, 35, 16],
};

/**
 * Triggers subtle tactile feedback on supported mobile browsers.
 * Silently no-ops on desktop or browsers without Vibration API support.
 */
export function triggerHaptic(kind: HapticKind = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Ignore restricted/unsupported vibration calls
  }
}
