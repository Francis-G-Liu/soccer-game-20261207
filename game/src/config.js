// Pitch geometry, formations, kits and tuning for Aurora Cup Soccer.
export const PITCH = { w: 105, h: 68, boxW: 16.5, boxH: 40.3, sixW: 5.5, sixH: 18.3, spot: 11, circle: 9.15, goalW: 7.32 };
export const VIEW = { w: 1280, h: 720, span: 74 }; // broadcast camera shows ~74 pitch units across

export const FORMATIONS = {
  '4-4-2': [[-50, 0], [-38, -14], [-40, -5], [-40, 5], [-38, 14], [-24, -16], [-26, -5], [-26, 5], [-24, 16], [-10, -7], [-10, 7]],
  '4-3-3': [[-50, 0], [-38, -14], [-40, -5], [-40, 5], [-38, 14], [-27, -10], [-29, 0], [-27, 10], [-12, -16], [-9, 0], [-12, 16]],
  '3-5-2': [[-50, 0], [-39, -10], [-41, 0], [-39, 10], [-25, -18], [-28, -8], [-30, 0], [-28, 8], [-25, 18], [-10, -7], [-10, 7]],
};
export const ROLES = ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW'];

export const TEAMS = [
  { name: 'Aurora Rovers', short: 'AUR', shirt: '#e63b4e', trim: '#ffffff', shorts: '#20242e', gk: '#ffd23f', rating: 84 },
  { name: 'Harbor City', short: 'HAR', shirt: '#2f7fe0', trim: '#d9ecff', shorts: '#ffffff', gk: '#37e08b', rating: 82 },
  { name: 'Summit Athletic', short: 'SUM', shirt: '#f5f5f2', trim: '#1c1c22', shorts: '#1c1c22', gk: '#ff7a1a', rating: 80 },
  { name: 'Ember United', short: 'EMB', shirt: '#ff8c1a', trim: '#401f00', shorts: '#401f00', gk: '#2f7fe0', rating: 78 },
  { name: 'Verdant Vale', short: 'VER', shirt: '#22b573', trim: '#eafff3', shorts: '#ffffff', gk: '#e63b4e', rating: 77 },
  { name: 'Midnight FC', short: 'MID', shirt: '#3b2d8f', trim: '#ffd23f', shorts: '#14102e', gk: '#f5f5f2', rating: 79 },
];

export const FIRST_NAMES = ['Kai', 'Leo', 'Milo', 'Rui', 'Tomas', 'Ivan', 'Noah', 'Felix', 'Omar', 'Yuki', 'Pavel', 'Marco', 'Dante', 'Sven', 'Hugo', 'Rafa', 'Kenji', 'Bruno', 'Elio', 'Mateo'];
export const LAST_NAMES = ['Vidal', 'Kovac', 'Moreau', 'Silva', 'Brandt', 'Osei', 'Lund', 'Marsh', 'Iversen', 'Costa', 'Reyes', 'Novak', 'Ferro', 'Hale', 'Voss', 'Ade', 'Klein', 'Roth', 'Mira', 'Sato'];

export const DIFFICULTY = {
  rookie: { label: 'Rookie', aiSpeed: 0.82, aiReact: 0.55, aiError: 0.16, press: 0.45, keeper: 0.55 },
  pro: { label: 'Pro', aiSpeed: 0.95, aiReact: 0.8, aiError: 0.09, press: 0.75, keeper: 0.78 },
  legend: { label: 'Legend', aiSpeed: 1.05, aiReact: 1.0, aiError: 0.045, press: 1.0, keeper: 0.95 },
};

export const TACTICS = {
  balanced: { label: 'Balanced', line: 0, press: 1, width: 1 },
  attacking: { label: 'Attacking', line: 7, press: 1.25, width: 1.12 },
  defensive: { label: 'Defensive', line: -7, press: 0.8, width: 0.88 },
};

export const WEATHERS = [
  { id: 'day', label: 'Day', sky: '#79b7e8', grassA: '#3f9e4d', grassB: '#379245', crowd: 0.5, light: 0 },
  { id: 'night', label: 'Night', sky: '#0d1730', grassA: '#2f7d3c', grassB: '#296e34', crowd: 0.85, light: 1 },
  { id: 'rain', label: 'Rain', sky: '#5d7186', grassA: '#357c40', grassB: '#2f6f38', crowd: 0.35, light: 0.25 },
];

export const COMMENTARY = {
  kickoff: ['And we are under way!', 'The whistle blows — here we go.', 'Both sides set, the ball rolls.'],
  goal: ['GOAL! The net ripples!', 'It is in! What a finish!', 'GOOOAL! The crowd erupts!'],
  save: ['What a save by the keeper!', 'Denied! Brilliant stop.', 'The keeper reads it all the way.'],
  miss: ['Just wide of the post!', 'Over the bar — so close.', 'He will want that one back.'],
  foul: ['The referee blows for a foul.', 'That is a free kick, no doubt.', 'A late challenge — the whistle goes.'],
  card: ['The referee reaches for a card.', 'Into the book he goes.', 'No complaints about that one.'],
  offside: ['Flag up — offside.', 'He strayed beyond the line.', 'The assistant referee has the flag up.'],
  pressure: ['Relentless pressing now.', 'They are camped in the final third.', 'The momentum is swinging.'],
  late: ['Time is running out!', 'Every second counts now.', 'They throw men forward!'],
  shootout: ['It all comes down to penalties.', 'Nerves of steel required.', 'The keeper stares him down.'],
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const lerp = (a, b, t) => a + (b - a) * t;
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
