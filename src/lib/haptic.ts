export function vibrate(pattern: number | number[] = 10) {
  try { navigator.vibrate?.(pattern) } catch {}
}

export const HAPTIC = {
  light:     () => vibrate(8),
  medium:    () => vibrate(15),
  success:   () => vibrate([10, 50, 20]),
  milestone: () => vibrate([30, 40, 30, 40, 60]),
}
