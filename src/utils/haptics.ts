/**
 * Lightweight, safe haptic feedback utility for mobile touch interactions.
 * - Uses navigator.vibrate where supported (Android Chrome / Capacitor WebView).
 * - Silently no-ops on iOS Safari / Desktop and respects prefers-reduced-motion.
 */

export type HapticPattern = 'tap' | 'add' | 'success' | 'warning';

const PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 6,
  add: 10,
  success: [10, 30, 14],
  warning: [16, 40, 16],
};

export function triggerHaptic(pattern: HapticPattern = 'tap'): void {
  try {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (typeof navigator.vibrate !== 'function') return;
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // Ignore unsupported or blocked vibration calls
  }
}
