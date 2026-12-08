// Deterministic random source so screenshot staging and tests replay exactly.
// A tiny mulberry32 generator: same seed, same match, every time.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    range(low, high) {
      return low + next() * (high - low);
    },
    int(low, high) {
      return Math.floor(low + next() * (high - low + 1));
    },
    pick(list) {
      return list[Math.floor(next() * list.length) % list.length];
    },
    chance(p) {
      return next() < p;
    },
  };
}

export function seedFromQuery(search) {
  const params = new URLSearchParams(search || "");
  const raw = params.get("seed");
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : 20261208;
}

export function shotFromQuery(search) {
  const params = new URLSearchParams(search || "");
  const shot = params.get("shot");
  return shot === "play" || shot === "start" || shot === "goal" || shot === "end" ? shot : null;
}
