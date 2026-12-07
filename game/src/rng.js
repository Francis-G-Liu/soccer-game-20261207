// rng.js — deterministic randomness and small math helpers shared by every
// Verdant Derby module. A seeded generator keeps screenshot staging and
// crowd patterns identical from run to run.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const len = (x, y) => Math.hypot(x, y);

export function norm(x, y) {
  const l = Math.hypot(x, y);
  return l < 1e-6 ? { x: 0, y: 0 } : { x: x / l, y: y / l };
}

export function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
}

export function angleDiff(a, b) {
  let d = Math.abs((a - b) % (Math.PI * 2));
  return d > Math.PI ? Math.PI * 2 - d : d;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Match clock as the broadcast shows it: first half 0:00-1:30, second half
// 1:30-3:00, extra time prefixed ET. One game second is one clock second.
export function formatMatchClock(world) {
  if (world.phase === 'extra') return `ET ${formatClock(world.clock - 180)}`;
  return formatClock(world.clock);
}

export function seedFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = Number(params.get('seed'));
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1;
}

export function shotModeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('shot');
  return mode === 'start' || mode === 'play' || mode === 'goal' || mode === 'end' ? mode : null;
}
