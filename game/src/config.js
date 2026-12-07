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

export const DIFFICULTY = [
  { label: "Casual", aiSpeed: 0.86, aiReact: 0.55, aiShoot: 0.55, gkSkill: 0.55, press: 0.6 },
  { label: "Pro", aiSpeed: 0.97, aiReact: 0.8, aiShoot: 0.75, gkSkill: 0.72, press: 0.85 },
  { label: "World Class", aiSpeed: 1.05, aiReact: 1.0, aiShoot: 0.92, gkSkill: 0.88, press: 1.1 },
];

export const TIMING = {
  halfSeconds: 90, // real seconds per half; the clock shows 45 minutes per half
  goldenSeconds: 30,
  replaySeconds: 4.5,
  bannerSeconds: 2.2,
};

export const LIMITS = {
  maxSubs: 3,
  benchSize: 5,
  pensRounds: 5,
};
