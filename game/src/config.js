// Floodlight Final: shared constants for the pitch, kits, formations and difficulty.
// Every other module reads its numbers from here so the whole game stays in one scale:
// pitch coordinates are metres, x runs goal to goal (0..105), y runs touchline to touchline (0..68).

export const PITCH = {
  length: 105,
  width: 68,
  goalWidth: 7.32,
  goalDepth: 2.2,
  boxLength: 16.5,
  boxWidth: 40.3,
  sixLength: 5.5,
  sixWidth: 18.3,
  spotDistance: 11,
  circleRadius: 9.15,
  cornerArc: 1,
};

export const TEAMS = [
  {
    id: 0,
    name: "Harbor City",
    short: "HAR",
    shirt: "#0e7c86",
    shirtDark: "#0a5a62",
    shorts: "#f4f6f7",
    socks: "#0e7c86",
    gkShirt: "#e0218a",
    trim: "#ffd166",
  },
  {
    id: 1,
    name: "Ember Town",
    short: "EMB",
    shirt: "#e4572e",
    shirtDark: "#b93f1d",
    shorts: "#23272e",
    socks: "#e4572e",
    gkShirt: "#9be15d",
    trim: "#ffffff",
  },
];

// 4-4-2 home positions as fractions of pitch length/width for a team attacking +x.
// The mirror helper in state.js flips these for the other direction of play.
export const FORMATION_442 = [
  { role: "GK", fx: 0.045, fy: 0.5, pace: 0.62, skill: 0.7 },
  { role: "LB", fx: 0.19, fy: 0.14, pace: 0.86, skill: 0.72 },
  { role: "CB", fx: 0.15, fy: 0.38, pace: 0.78, skill: 0.74 },
  { role: "CB", fx: 0.15, fy: 0.62, pace: 0.78, skill: 0.74 },
  { role: "RB", fx: 0.19, fy: 0.86, pace: 0.86, skill: 0.72 },
  { role: "LM", fx: 0.4, fy: 0.12, pace: 0.9, skill: 0.8 },
  { role: "CM", fx: 0.36, fy: 0.38, pace: 0.84, skill: 0.85 },
  { role: "CM", fx: 0.36, fy: 0.62, pace: 0.84, skill: 0.85 },
  { role: "RM", fx: 0.4, fy: 0.88, pace: 0.9, skill: 0.8 },
  { role: "ST", fx: 0.58, fy: 0.38, pace: 0.93, skill: 0.86 },
  { role: "ST", fx: 0.58, fy: 0.62, pace: 0.93, skill: 0.86 },
];

export const DIFFICULTY = {
  rookie: { label: "Rookie", cpuSpeed: 0.82, cpuReact: 0.45, cpuSkill: 0.62, press: 0.35, gk: 0.55 },
  pro: { label: "Pro", cpuSpeed: 0.94, cpuReact: 0.7, cpuSkill: 0.8, press: 0.65, gk: 0.75 },
  legend: { label: "Legend", cpuSpeed: 1.02, cpuReact: 0.9, cpuSkill: 0.93, press: 0.9, gk: 0.9 },
};

export const PHYSICS = {
  playerRadius: 0.55,
  ballRadius: 0.34,
  walkSpeed: 5.6,
  sprintSpeed: 8.6,
  accel: 22,
  ballFriction: 0.7,
  wetFriction: 0.56,
  passSpeed: 13,
  throughSpeed: 15,
  shotSpeed: 27,
  controlRadius: 1.15,
  tackleReach: 1.5,
  keeperReach: 1.7,
};

export const MATCH = {
  halfGameMinutes: 45,
  stoppageCap: 5,
  extraTimeMinutes: 10,
  subsAllowed: 3,
  yellowLimit: 2,
  stepHz: 60,
};

export const CUP_TEAMS = [
  "Harbor City", "Ember Town", "Northvale", "Kingsport",
  "Aldermere", "Port Sable", "Westfield", "Millbrook",
];

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}
