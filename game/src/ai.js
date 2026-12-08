// ai.js — team shape, pressing, marking, through-ball runs and goalkeeper positioning.
import { PITCH, clamp, dist } from "./config.js";
import { attacksRight, formationPoint, playerById } from "./state.js";
import { formationSlots, tacticOf, adaptivePress, aiTacticForScoreline } from "./tactics.js";

export function goalXFor(state, team) {
  return attacksRight(state, team) ? PITCH.w : 0;
}

export function ownGoalX(state, team) {
  return attacksRight(state, team) ? 0 : PITCH.w;
}

// Team shape comes from the chosen formation, shifted by the tactic's line
// height and width and pulled toward the ball so the block stays connected.
function shapeTarget(state, p) {
  const slot = formationSlots(state.formations[p.team])[p.slot];
  const home = formationPoint(p.team, slot, state.half);
  const tactic = tacticOf(state, p.team);
  const dir = attacksRight(state, p.team) ? 1 : -1;
  const ballShift = (state.ball.x - PITCH.w / 2) * 0.22;
  const ballShiftY = (state.ball.y - PITCH.h / 2) * 0.12;
  const lineShift = tactic.lineHeight * PITCH.w * dir;
  const widthY = PITCH.h / 2 + (home.y - PITCH.h / 2) * tactic.width;
  return {
    x: clamp(home.x + ballShift + lineShift, 24, PITCH.w - 24),
    y: clamp(widthY + ballShiftY, 24, PITCH.h - 24),
  };
}

export function shapeLineHeight(state, team) {
  // Mean x of the team's outfield shape — used by tests to prove tactics bite.
  const dir = attacksRight(state, team) ? 1 : -1;
  const xs = state.players.filter((p) => p.team === team && p.role !== "GK").map((p) => shapeTarget(state, p).x * dir);
  return xs.reduce((s, v) => s + v, 0) / xs.length;
}

const WIDE_ROLES = ["LM", "RM", "LW", "RW"];

export function updateAI(state, dt, controlledId) {
  const b = state.ball;
  const owner = b.owner !== null ? playerById(state, b.owner) : null;
  state.tactics[1] = aiTacticForScoreline(state);
  for (const p of state.players) {
    if (!p.onPitch || p.sentOff) continue;
    if (p.id === controlledId && state.phase === "play") continue;
    if (owner && p.id === owner.id && p.team === 0) continue;
    p.react -= dt;
    if (p.role === "GK") { goalkeeperTarget(state, p, dt); continue; }
    const myTeamHasBall = owner && owner.team === p.team;
    const oppHasBall = owner && owner.team !== p.team;
    const loose = !owner;
    let target = shapeTarget(state, p);
    let urgency = 0.75 * tacticOf(state, p.team).tempo;

    if (owner && p.id === owner.id && p.team === 1) {
      // AI ball carrier: drive at goal, veer from the nearest defender.
      const gx = goalXFor(state, 1);
      target = { x: gx, y: PITCH.h / 2 + Math.sin(state.clockMin * 2 + p.id) * 90 };
      urgency = 1.14;
      const near = nearestOpponent(state, p);
      if (near && dist(p.x, p.y, near.x, near.y) < 70) target.y += p.y < near.y ? -70 : 70;
    } else if (oppHasBall) {
      const pressers = pressingSet(state, p.team);
      if (pressers.includes(p.id)) {
        target = { x: owner.x, y: owner.y };
        urgency = 1.05 * adaptivePress(state, p.team);
      } else if (p.role === "CB" || p.role === "LB" || p.role === "RB") {
        const mark = markingTarget(state, p);
        if (mark) target = mark;
      }
    } else if (myTeamHasBall) {
      if (p.role === "ST" || WIDE_ROLES.includes(p.role)) {
        // Through-ball runs: sprint into the channel, staying onside of the last line.
        const dir = attacksRight(state, p.team) ? 1 : -1;
        const line = offsideLineX(state, 1 - p.team);
        const runX = dir > 0 ? Math.min(owner.x + 210, line - 14) : Math.max(owner.x - 210, line + 14);
        target = { x: clamp(runX, 30, PITCH.w - 30), y: clamp(p.y + (p.slot % 2 ? 60 : -60), 40, PITCH.h - 40) };
        urgency = 1.05;
      } else if (p.role === "CM") {
        target = { x: clamp(owner.x - (attacksRight(state, p.team) ? 90 : -90), 30, PITCH.w - 30), y: clamp(owner.y + (p.slot === 6 ? -110 : 110), 40, PITCH.h - 40) };
        urgency = 0.9;
      }
    } else if (loose) {
      const chaser = looseBallChaser(state, p.team);
      if (chaser === p.id) { target = { x: b.x, y: b.y }; urgency = 1.05; }
      if (b.passTarget === p.id) { target = { x: b.x + b.vx * 0.25, y: b.y + b.vy * 0.25 }; urgency = 1.1; }
    }
    if (b.passTarget === p.id) { target = { x: b.x, y: b.y }; urgency = 1.1; }
    moveToward(state, p, target, urgency, dt);
  }
}

function offsideLineX(state, defendingTeam) {
  const right = attacksRight(state, 1 - defendingTeam);
  const xs = state.players
    .filter((p) => p.team === defendingTeam && p.onPitch && !p.sentOff)
    .map((p) => p.x)
    .sort((a, b) => (right ? b - a : a - b));
  return xs.length > 1 ? xs[1] : xs[0];
}

function pressingSet(state, team) {
  const b = state.ball;
  const sorted = state.players
    .filter((p) => p.team === team && p.onPitch && !p.sentOff && p.role !== "GK")
    .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
  const press = adaptivePress(state, team);
  let count = press > 1.25 ? 3 : press > 0.72 ? 2 : 1;
  // Counter-pressing: straight after losing the ball, one extra hunter joins.
  if (state.counterPress.team === team && state.counterPress.t > 0) count += 1;
  return sorted.slice(0, count).map((p) => p.id);
}

function looseBallChaser(state, team) {
  const b = state.ball;
  let best = null, bd = Infinity;
  for (const p of state.players) {
    if (p.team !== team || !p.onPitch || p.sentOff || p.role === "GK") continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best ? best.id : -1;
}

function markingTarget(state, defender) {
  const gx = ownGoalX(state, defender.team);
  let best = null, bd = Infinity;
  for (const o of state.players) {
    if (o.team === defender.team || !o.onPitch || o.sentOff || o.role === "GK") continue;
    const d = dist(o.x, o.y, defender.x, defender.y);
    if (d < bd) { bd = d; best = o; }
  }
  if (!best || bd > 260) return null;
  // Stay goal-side of the marked opponent.
  return { x: best.x + (gx > best.x ? 26 : -26), y: best.y };
}

function nearestOpponent(state, p) {
  let best = null, bd = Infinity;
  for (const o of state.players) {
    if (o.team === p.team || !o.onPitch || o.sentOff) continue;
    const d = dist(o.x, o.y, p.x, p.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

export function goalkeeperTarget(state, gk, dt) {
  const gx = ownGoalX(state, gk.team);
  const b = state.ball;
  const lineX = gx === 0 ? 34 : PITCH.w - 34;
  const angleY = clamp(PITCH.h / 2 + (b.y - PITCH.h / 2) * 0.42, PITCH.goalY0 + 14, PITCH.goalY1 - 14);
  let target = { x: lineX, y: angleY };
  // Come out to claim a loose ball close to goal.
  const ballNear = dist(b.x, b.y, gx, PITCH.h / 2) < 150 && b.owner === null && Math.hypot(b.vx, b.vy) < 260;
  if (ballNear) target = { x: b.x, y: b.y };
  // Dive at a shot travelling toward goal.
  if (b.shotBy !== null && b.shotBy !== gk.team) {
    const headingToGoal = gx === 0 ? b.vx < -40 : b.vx > 40;
    if (headingToGoal && Math.abs(b.x - gx) < 340) {
      const t = Math.abs((lineX - b.x) / (b.vx || 1));
      target = { x: lineX, y: clamp(b.y + b.vy * t + (gk.predErr || 0), PITCH.goalY0 - 20, PITCH.goalY1 + 20) };
      gk.dive = 0.4;
    }
  }
  moveToward(state, gk, target, (gk.dive > 0 ? 1.32 : 1.1) * (gk.team === 1 ? state.diff.gkReach : 1.0), dt);
}

export function moveToward(state, p, target, urgency, dt) {
  const dx = target.x - p.x, dy = target.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
  const aiFactor = p.team === 1 ? state.diff.aiSpeed : 1;
  const staminaFactor = 0.62 + 0.38 * p.stamina;
  const speed = p.baseSpeed * aiFactor * staminaFactor * urgency;
  p.vx = (dx / d) * speed;
  p.vy = (dy / d) * speed;
  p.face = Math.atan2(dy, dx);
}
