// config.js — teams, difficulty tiers, pitch constants and the seeded random source.
export const PITCH = { w: 1050, h: 680, goalY0: 280, goalY1: 400, boxW: 165, boxH: 400, sixW: 55, sixH: 180 };
export const PLAYER_R = 11;
export const BALL_R = 7;

// Eight original clubs. `pattern` drives the readable kit rendering:
// stripes (vertical), hoops (horizontal), sash (diagonal band), halves, plain.
export const TEAMS = [
  { name: "Aurora FC", short: "AUR", kit: "#12c2a0", kit2: "#ffffff", shorts: "#083b5c", gk: "#ffd23f", pattern: "sash" },
  { name: "Harbor City", short: "HAR", kit: "#2477e0", kit2: "#ffffff", shorts: "#ffffff", gk: "#ff7b54", pattern: "stripes" },
  { name: "Royal Oaks", short: "ROY", kit: "#f2b705", kit2: "#5b2a86", shorts: "#5b2a86", gk: "#12c2a0", pattern: "halves" },
  { name: "Crimson Vale", short: "CRI", kit: "#d92b3a", kit2: "#ffffff", shorts: "#ffffff", gk: "#2477e0", pattern: "hoops" },
  { name: "Ember United", short: "EMB", kit: "#ff6b35", kit2: "#1b1b2f", shorts: "#1b1b2f", gk: "#2ee6a8", pattern: "stripes" },
  { name: "Northfield Rovers", short: "NOR", kit: "#e8eef2", kit2: "#123f5c", shorts: "#123f5c", gk: "#d92b3a", pattern: "sash" },
  { name: "Solar Athletic", short: "SOL", kit: "#8b5cf6", kit2: "#ffd23f", shorts: "#ffd23f", gk: "#ffffff", pattern: "hoops" },
  { name: "Ironbridge Town", short: "IRO", kit: "#2f3542", kit2: "#f2b705", shorts: "#f2b705", gk: "#ff6b35", pattern: "plain" },
];

export const DIFFICULTIES = {
  amateur: { label: "Amateur", aiSpeed: 0.86, press: 0.55, reaction: 0.36, shotErr: 46, tackle: 0.42, gkReach: 0.8 },
  pro: { label: "Pro", aiSpeed: 1.02, press: 0.9, reaction: 0.16, shotErr: 26, tackle: 0.66, gkReach: 1.0 },
  legend: { label: "Legend", aiSpeed: 1.12, press: 1.3, reaction: 0.08, shotErr: 13, tackle: 0.8, gkReach: 1.18 },
};

// Fictional pitch-side brands drawn on the advertising boards (all invented here).
export const AD_BOARDS = ["AURORA AIR", "HARBOR COLA", "MAKE.FUN", "NORTHFIELD TYRES", "SOLAR BANK", "EMBER ENERGY", "ROYAL OAK HOTELS", "IRONBRIDGE STEEL"];

export function makeRng(seed) {
  let a = (seed >>> 0) || 1234567;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
export function lerp(a, b, t) { return a + (b - a) * t; }
