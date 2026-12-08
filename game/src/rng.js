// Deterministic random source: a small xorshift generator seeded per match,
// so screenshot staging and replays always land on the same scene.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  function next() {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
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
    sign() {
      return next() < 0.5 ? -1 : 1;
    },
  };
}

export function seedFromQuery(search) {
  const params = new URLSearchParams(search || "");
  const raw = params.get("seed");
  const value = raw === null ? NaN : Number(raw);
  return Number.isFinite(value) ? Math.floor(value) : 20261208;
}

export function shotFromQuery(search) {
  const params = new URLSearchParams(search || "");
  const shot = params.get("shot");
  return shot === "play" || shot === "start" || shot === "goal" || shot === "end" ? shot : null;
}
