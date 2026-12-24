// The playback time kept in the page address as t=, in whole seconds.
// Browsers list every address a page moves to in their history, even when the
// page only replaces it, so the page writes t= on pause, seek and leaving the
// page, not every second while the video plays.

// t= for a time in seconds, or null when there is nothing worth keeping.
export function routeSecond(seconds) {
  if (!Number.isFinite(seconds)) return null;
  const whole = Math.floor(seconds);
  return whole > 0 ? String(whole) : null;
}

// Seconds from a t= value. Older links with decimals still work.
export function readRouteSecond(value) {
  const at = Number(value ?? NaN);
  return Number.isFinite(at) && at > 0 ? at : null;
}
