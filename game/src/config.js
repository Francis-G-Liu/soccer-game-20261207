// Floodlight Final II — shared constants for pitch, kits, formations and feel.
// Pitch coordinates are metres: x runs goal to goal (0..105), y touchline to
// touchline (0..68). Every module reads its numbers from here so the whole
// game stays in one scale, and the broadcast camera can frame the full pitch.

export const PITCH = {
  length: 105,
  width: 68,
  goalWidth: 7.32,
  goalDepth: 2.4,
  boxLength: 16.5,
  boxWidth: 40.3,
  sixLength: 5.5,
  sixWidth: 18.3,
  spotDistance: 11,
  circleRadius: 9.15,
  cornerArc: 1,
  runOff: 4.5, // grass apron drawn around the lines so goals never clip
};

export const TEAMS = [
  {
    id: 0,
    name: "Harbor City",
    short: "HAR",
    shirt: "#0e7c86",
    shirtDark: "#07545d",
    shorts: "#f6f8f9",
    socks: "#0e7c86",
    gkShirt: "#e0218a",
    gkDark: "#a81464",
    trim: "#ffd166",
    skin: ["#f2c9a4", "#c68863", "#8d5a3b", "#6e452a"],
  },
  {
    id: 1,
    name: "Ember Town",
    short: "EMB",
    shirt: "#e4572e",
    shirtDark: "#a83a19",
    shorts: "#23272e",
    socks: "#e4572e",
    gkShirt: "#9be15d",
    gkDark: "#6fa83e",
    trim: "#ffffff",
    skin: ["#f2c9a4", "#d9a06b", "#8d5a3b", "#5d3a22"],
  },
];

// 4-4-2 home spots as fractions of pitch length/width for a team attacking +x.
// state.js mirrors these for the side attacking -x.
export const FORMATION_442 = [
  { role: "GK", fx: 0.045, fy: 0.5, pace: 0.62, skill: 0.72 },
  { role: "LB", fx: 0.19, fy: 0.13, pace: 0.87, skill: 0.72 },
  { role: "CB", fx: 0.15, fy: 0.37, pace: 0.78, skill: 0.75 },
  { role: "CB", fx: 0.15, fy: 0.63, pace: 0.78, skill: 0.75 },
  { role: "RB", fx: 0.19, fy: 0.87, pace: 0.87, skill: 0.72 },
  { role: "LM", fx: 0.41, fy: 0.11, pace: 0.91, skill: 0.81 },
  { role: "CM", fx: 0.36, fy: 0.37, pace: 0.85, skill: 0.86 },
  { role: "CM", fx: 0.36, fy: 0.63, pace: 0.85, skill: 0.86 },
  { role: "RM", fx: 0.41, fy: 0.89, pace: 0.91, skill: 0.81 },
  { role: "ST", fx: 0.59, fy: 0.37, pace: 0.94, skill: 0.87 },
  { role: "ST", fx: 0.59, fy: 0.63, pace: 0.94, skill: 0.87 },
];

export const DIFFICULTY = {
  rookie: { label: "Rookie", cpuSpeed: 0.82, cpuReact: 0.45, cpuSkill: 0.62, press: 0.35, gk: 0.55 },
  pro: { label: "Pro", cpuSpeed: 0.94, cpuReact: 0.7, cpuSkill: 0.8, press: 0.65, gk: 0.76 },
  legend: { label: "Legend", cpuSpeed: 1.02, cpuReact: 0.9, cpuSkill: 0.93, press: 0.9, gk: 0.91 },
};

export const PHYSICS = {
  playerRadius: 0.58,
  ballRadius: 0.37,
  walkSpeed: 5.7,
  sprintSpeed: 8.8,
  accel: 23,
  ballFriction: 0.7,
  wetFriction: 0.56,
  passSpeed: 13.5,
  throughSpeed: 15.5,
  shotSpeed: 28,
  controlRadius: 1.2,
  tackleReach: 1.55,
  keeperReach: 1.75,
  keeperDiveReach: 3.1, // stretched dive covers far more of the goal mouth
  keeperDiveTime: 0.42, // seconds a dive stays fully extended
};

export const MATCH = {
  halfGameMinutes: 45,
  stoppageCap: 5,
  extraTimeMinutes: 10,
  subsAllowed: 3,
  yellowLimit: 2,
  stepHz: 60,
  replaySeconds: 3.2, // slow-motion goal replay length (real seconds)
  replaySpeed: 0.38, // playback rate during the replay
};

export const CUP_TEAMS = [
  "Harbor City", "Ember Town", "Northvale", "Kingsport",
  "Aldermere", "Port Sable", "Westfield", "Millbrook",
];

// Broadcast look: players drawn larger than life so kits, numbers and the
// ball read clearly even when the whole pitch is in frame.
export const LOOK = {
  playerScale: 1.42,
  ballScale: 1.5,
  shadowAlpha: 0.32,
};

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

export function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * clamp(t, 0, 1);
}
