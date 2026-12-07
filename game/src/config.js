// Harbourlight Cup constants: pitch geometry, teams, formations and difficulty tuning.

export const PITCH = {
  width: 105, // metres, goal line to goal line
  height: 68,
  goalHalf: 3.7, // half the goal mouth
  boxW: 16.5,
  boxH: 40.3,
  sixW: 5.5,
  sixH: 18.3,
  spot: 11,
  centreR: 9.15,
};

export const TEAMS = [
  { name: "Harbourlight", short: "HAR", shirt: "#d7263d", shorts: "#ffffff", socks: "#d7263d", gk: "#ffd94d" },
  { name: "Northfield", short: "NOR", shirt: "#1d6fd1", shorts: "#0b2a4a", socks: "#1d6fd1", gk: "#7ee787" },
  { name: "Kingsmere", short: "KIN", shirt: "#f2b705", shorts: "#232323", socks: "#f2b705", gk: "#c77dff" },
  { name: "Eastvale", short: "EAS", shirt: "#2a9d8f", shorts: "#083b35", socks: "#2a9d8f", gk: "#ff8fa3" },
  { name: "Rivermouth", short: "RIV", shirt: "#7b2cbf", shorts: "#ffffff", socks: "#7b2cbf", gk: "#90e0a8" },
  { name: "Stonebridge", short: "STO", shirt: "#e8e8e8", shorts: "#b3001b", socks: "#e8e8e8", gk: "#4cc9f0" },
];

// 4-4-2 home spots, x measured from own goal (0) toward the attacked goal (1), y across the pitch.
export const FORMATION = [
  { role: "GK", x: 0.03, y: 0.50 },
  { role: "LB", x: 0.16, y: 0.14 },
  { role: "CB", x: 0.13, y: 0.38 },
  { role: "CB", x: 0.13, y: 0.62 },
  { role: "RB", x: 0.16, y: 0.86 },
  { role: "LM", x: 0.42, y: 0.12 },
  { role: "CM", x: 0.38, y: 0.38 },
  { role: "CM", x: 0.38, y: 0.62 },
  { role: "RM", x: 0.42, y: 0.88 },
  { role: "ST", x: 0.55, y: 0.40 },
  { role: "ST", x: 0.55, y: 0.60 },
];

export const FIRST_NAMES = ["Ari", "Ben", "Cato", "Dev", "Elif", "Finn", "Gaia", "Hugo", "Ines", "Jude", "Kira", "Lars", "Mina", "Noel", "Ola", "Piotr", "Rhea", "Silas", "Tara", "Umar", "Vera", "Wren", "Yara", "Zane"];
export const LAST_NAMES = ["Marsh", "Kade", "Orr", "Bell", "Frost", "Hale", "Ivers", "Lund", "Moss", "Nair", "Oslo", "Pike", "Renn", "Sato", "Vale", "Wick", "Yule", "Brandt", "Corvin", "Dell"];

// Three clearly different opponents: how many men press, how fast they decide,
// how often they slide, and how far the keeper reaches all change with the level.
export const DIFFICULTY = [
  {
    label: "Casual", aiSpeed: 0.84, aiReact: 0.5, aiShoot: 0.5, gkSkill: 0.5, press: 0.55,
    pressers: 1, think: 1.55, throughRate: 0.24, tackleRate: 0.6, gkReach: 0.8, tiredSpeed: 0.8,
    desc: "Learn the ropes: one gentle presser, time on the ball, and a keeper you can beat.",
  },
  {
    label: "Pro", aiSpeed: 0.97, aiReact: 0.8, aiShoot: 0.75, gkSkill: 0.72, press: 0.85,
    pressers: 2, think: 1.0, throughRate: 0.42, tackleRate: 1.0, gkReach: 1.0, tiredSpeed: 0.88,
    desc: "A real contest: a two-man press, through balls into space, and a keeper who reads the angle.",
  },
  {
    label: "World Class", aiSpeed: 1.06, aiReact: 1.0, aiShoot: 0.94, gkSkill: 0.9, press: 1.15,
    pressers: 3, think: 0.68, throughRate: 0.58, tackleRate: 1.35, gkReach: 1.25, tiredSpeed: 0.95,
    desc: "Relentless: a three-man press, instant decisions, hard tackling, and a keeper who owns his box.",
  },
];

// Match-day conditions. Rain makes the ball run and turns slippery; floodlights
// are a night final under lights. Chosen on the title screen and remembered.
export const WEATHERS = [
  { id: "clear", label: "Clear Day", chip: "Clear", desc: "Dry pitch, true bounce." },
  { id: "rain", label: "Light Rain", chip: "Rain", desc: "Slick surface: the ball runs on, turns slide, legs tire faster." },
  { id: "floodlit", label: "Floodlit Night", chip: "Night", desc: "Evening kick-off under the lights." },
];

export const TIMING = {
  halfSeconds: 90, // real seconds per half; the clock shows 45 minutes per half
  goldenSeconds: 30,
  replaySeconds: 3.4, // skippable; a quick restart follows every goal
  bannerSeconds: 1.9,
  kickoffSeconds: 1.0,
  quickKickoffSeconds: 0.55, // after a goal the restart is brisk
  addedCapSeconds: 9, // most added (stoppage) time a period can accrue, real seconds
};

export const LIMITS = {
  maxSubs: 3,
  benchSize: 5,
  pensRounds: 5,
};
