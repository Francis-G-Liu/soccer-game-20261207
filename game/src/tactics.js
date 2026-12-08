// tactics.js — formations, team tactics and the adaptive AI difficulty curve.
// Slots use normalised coordinates: x runs from own goal (0) to attacking goal (1).
import { clamp } from "./config.js";

export const FORMATIONS = {
  "442": {
    label: "4-4-2 Classic",
    slots: [
      { role: "GK", x: 0.045, y: 0.5, num: 1, name: "Keeper" },
      { role: "LB", x: 0.2, y: 0.16, num: 3, name: "Left Back" },
      { role: "CB", x: 0.16, y: 0.38, num: 4, name: "Centre Back" },
      { role: "CB", x: 0.16, y: 0.62, num: 5, name: "Centre Back" },
      { role: "RB", x: 0.2, y: 0.84, num: 2, name: "Right Back" },
      { role: "LM", x: 0.4, y: 0.14, num: 11, name: "Left Wing" },
      { role: "CM", x: 0.36, y: 0.4, num: 8, name: "Playmaker" },
      { role: "CM", x: 0.36, y: 0.6, num: 6, name: "Anchor" },
      { role: "RM", x: 0.4, y: 0.86, num: 7, name: "Right Wing" },
      { role: "ST", x: 0.58, y: 0.4, num: 9, name: "Striker" },
      { role: "ST", x: 0.58, y: 0.6, num: 10, name: "Second Striker" },
    ],
  },
  "433": {
    label: "4-3-3 Attack",
    slots: [
      { role: "GK", x: 0.045, y: 0.5, num: 1, name: "Keeper" },
      { role: "LB", x: 0.21, y: 0.15, num: 3, name: "Left Back" },
      { role: "CB", x: 0.16, y: 0.38, num: 4, name: "Centre Back" },
      { role: "CB", x: 0.16, y: 0.62, num: 5, name: "Centre Back" },
      { role: "RB", x: 0.21, y: 0.85, num: 2, name: "Right Back" },
      { role: "CM", x: 0.34, y: 0.5, num: 6, name: "Anchor" },
      { role: "CM", x: 0.42, y: 0.32, num: 8, name: "Playmaker" },
      { role: "CM", x: 0.42, y: 0.68, num: 10, name: "Creator" },
      { role: "LW", x: 0.6, y: 0.13, num: 11, name: "Left Wing" },
      { role: "ST", x: 0.62, y: 0.5, num: 9, name: "Striker" },
      { role: "RW", x: 0.6, y: 0.87, num: 7, name: "Right Wing" },
    ],
  },
  "352": {
    label: "3-5-2 Control",
    slots: [
      { role: "GK", x: 0.045, y: 0.5, num: 1, name: "Keeper" },
      { role: "CB", x: 0.17, y: 0.24, num: 3, name: "Left Centre Back" },
      { role: "CB", x: 0.14, y: 0.5, num: 4, name: "Centre Back" },
      { role: "CB", x: 0.17, y: 0.76, num: 5, name: "Right Centre Back" },
      { role: "LM", x: 0.42, y: 0.1, num: 11, name: "Left Wing-Back" },
      { role: "CM", x: 0.36, y: 0.36, num: 8, name: "Playmaker" },
      { role: "CM", x: 0.33, y: 0.5, num: 6, name: "Anchor" },
      { role: "CM", x: 0.36, y: 0.64, num: 10, name: "Creator" },
      { role: "RM", x: 0.42, y: 0.9, num: 7, name: "Right Wing-Back" },
      { role: "ST", x: 0.58, y: 0.4, num: 9, name: "Striker" },
      { role: "ST", x: 0.58, y: 0.6, num: 19, name: "Target Man" },
    ],
  },
};

export function formationSlots(name) {
  return (FORMATIONS[name] || FORMATIONS["442"]).slots;
}

export function formationLabel(name) {
  return (FORMATIONS[name] || FORMATIONS["442"]).label;
}

// Tactics shift the whole team shape: lineHeight moves the block up or back,
// press scales how eagerly the nearest players hunt the ball, width spreads it.
export const TACTICS = {
  defend: { label: "Defend", lineHeight: -0.07, press: 0.78, width: 0.82, tempo: 0.9 },
  balanced: { label: "Balanced", lineHeight: 0, press: 1, width: 1, tempo: 1 },
  attack: { label: "Attack", lineHeight: 0.08, press: 1.28, width: 1.14, tempo: 1.12 },
};

export function tacticOf(state, team) {
  return TACTICS[state.tactics[team]] || TACTICS.balanced;
}

export function setTactic(state, team, name) {
  if (!TACTICS[name]) return false;
  state.tactics[team] = name;
  return true;
}

// The AI difficulty curve: a side losing late presses harder and pushes its
// line up; a side winning late protects the lead. Fatigue blunts both.
export function adaptivePress(state, team) {
  const base = team === 1 ? state.diff.press : 0.95;
  const mine = state.score[team], theirs = state.score[1 - team];
  const late = state.half === 2 ? clamp(state.clockMin / 45, 0, 1) : 0;
  let factor = 1;
  if (mine < theirs) factor += 0.38 * late + 0.12;
  if (mine > theirs) factor -= 0.22 * late;
  if (state.goldenGoal) factor += 0.15;
  const tactic = tacticOf(state, team);
  return clamp(base * factor * tactic.press, 0.3, 2.1);
}

export function aiTacticForScoreline(state) {
  // The AI manager reacts: chase the game when behind late, shut up shop ahead.
  if (state.half !== 2) return "balanced";
  const diff = state.score[1] - state.score[0];
  if (diff < 0 && state.clockMin > 22) return "attack";
  if (diff > 0 && state.clockMin > 30) return "defend";
  return "balanced";
}
