// ai.js — how Verdant Derby's fourteen players think. Formation shape that
// breathes with the ball, forwards making runs, a press that hunts in pairs,
// carriers who dribble, pass and shoot, and keepers who set, dive and
// distribute. The human's teammates use the same brain minus the ball work,
// which belongs to the player.

import { PITCH, goalMouth } from './pitch.js';
import { anchorFor } from './players.js';
import { clamp, dist, len, norm } from './rng.js';

export const DIFFICULTY = {
  amateur: { label: 'Amateur', cpuSpeed: 0.86, pressers: 1, reaction: 0.24, shotErr: 0.24, gkReach: 24, tackleSkill: 0.5 },
  pro: { label: 'Pro', cpuSpeed: 0.97, pressers: 2, reaction: 0.15, shotErr: 0.14, gkReach: 28, tackleSkill: 0.65 },
  legend: { label: 'Legend', cpuSpeed: 1.05, pressers: 2, reaction: 0.1, shotErr: 0.09, gkReach: 32, tackleSkill: 0.78 },
};

export function teamOf(world, id) { return id === 'comets' ? world.comets : world.wolves; }
export function opponentsOf(world, p) { return p.team === 'comets' ? world.wolves : world.comets; }
export function teammatesOf(world, p) { return (p.team === 'comets' ? world.comets : world.wolves).filter((q) => q !== p); }

export function nearestPlayer(players, x, y, exclude = null) {
  let best = null, bestD = Infinity;
  for (const p of players) {
    if (p === exclude) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { player: best, d: bestD };
}

export function attackGoalX(teamId) {
  return teamId === 'comets' ? PITCH.x1 : PITCH.x0;
}
export function ownGoalX(teamId) {
  return teamId === 'comets' ? PITCH.x0 : PITCH.x1;
}

// The best receiver for a pass aimed at (aimX, aimY): alignment with the aim,
// openness, forward progress and distance all count.
export function choosePassTarget(p, world, aimX, aimY) {
  const mates = teammatesOf(world, p).filter((m) => m.role !== 'GK');
  const aim = norm(aimX - p.x, aimY - p.y);
  const dir = p.team === 'comets' ? 1 : -1;
  let best = null, bestScore = -Infinity;
  for (const m of mates) {
    const d = dist(p.x, p.y, m.x, m.y);
    const to = norm(m.x - p.x, m.y - p.y);
    const alignment = to.x * aim.x + to.y * aim.y;
    const openness = nearestPlayer(opponentsOf(world, p), m.x, m.y).d;
    const forward = (m.x - p.x) * dir;
    const score = alignment * 170 + Math.min(openness, 130) * 0.75 + forward * 0.22 - d * 0.1;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

// Where a player stands when his team is simply holding its shape: the
// formation anchor shifted toward the ball and toward the phase of play.
function shapeTarget(p, world, teamHasBall) {
  const team = p.team === 'comets' ? world.teams.comets : world.teams.wolves;
  const a = anchorFor(team, p.index);
  const ball = world.ball;
  const shiftX = (ball.x - PITCH.cx) * (teamHasBall ? 0.34 : 0.26);
  const shiftY = (ball.y - PITCH.cy) * 0.22;
  let x = a.x + shiftX, y = a.y + shiftY;
  const dir = team.attackDir;
  if (teamHasBall && p.role === 'FW') {
    // Forwards spin in behind when the ball reaches the final third.
    const progress = (ball.x - PITCH.cx) * dir;
    if (progress > 60) { x += dir * 70; y += (p.index === 5 ? -26 : 26); }
  }
  if (!teamHasBall && p.role === 'DF') {
    // Defenders stay goal-side of the nearest opposing forward.
    const oppFw = opponentsOf(world, p).filter((q) => q.role === 'FW');
    const near = nearestPlayer(oppFw, p.x, p.y).player;
    if (near) { x = (x + (near.x - dir * 46)) / 2; y = (y + near.y) / 2; }
  }
  return { x: clamp(x, PITCH.x0 + 8, PITCH.x1 - 8), y: clamp(y, PITCH.y0 + 10, PITCH.y1 - 10) };
}

function keeperTarget(gk, world) {
  const ball = world.ball;
  const lineX = ownGoalX(gk.team);
  const dirOut = gk.team === 'comets' ? 1 : -1;
  const m = goalMouth(gk.team === 'comets' ? 'left' : 'right');
  // A shot on its way: read the crossing point and dive at it.
  if (ball.shot && !ball.owner) {
    const towardGoal = (lineX - ball.x) * ball.vx > 0;
    if (towardGoal && Math.abs(ball.vx) > 60) {
      const t = (lineX - ball.x) / ball.vx;
      if (t > 0 && t < 0.9) {
        const crossY = ball.y + ball.vy * t;
        if (crossY > m.yTop - 46 && crossY < m.yBot + 46) {
          if (gk.diveT <= 0 && t < 0.42) gk.diveT = 0.38;
          return { x: lineX + dirOut * 10, y: clamp(crossY, m.yTop - 8, m.yBot + 8), sprint: true };
        }
      }
    }
  }
  const ballDist = dist(ball.x, ball.y, lineX, PITCH.cy);
  const out = 14 + clamp(ballDist * 0.045, 0, 30);
  const y = clamp(PITCH.cy + (ball.y - PITCH.cy) * 0.5, m.yTop - 26, m.yBot + 26);
  return { x: lineX + dirOut * out, y, sprint: false };
}

function carrierTarget(p, world) {
  const ball = world.ball;
  const goalX = attackGoalX(p.team);
  const toGoal = norm(goalX - p.x, PITCH.cy - p.y);
  let tx = p.x + toGoal.x * 130;
  let ty = p.y + toGoal.y * 130;
  // Evade the nearest opponent.
  const near = nearestPlayer(opponentsOf(world, p), p.x, p.y);
  if (near.player && near.d < 105) {
    const away = norm(p.x - near.player.x, p.y - near.player.y);
    tx += away.x * 85;
    ty += away.y * 85;
  }
  // Keep off the touchlines.
  if (ty < PITCH.y0 + 46) ty = PITCH.y0 + 46;
  if (ty > PITCH.y1 - 46) ty = PITCH.y1 - 46;
  const space = near.d;
  return { x: tx, y: ty, sprint: space > 115 && p.stamina > 0.25 };
}

function carrierDecide(p, world) {
  const ball = world.ball;
  const goalX = attackGoalX(p.team);
  const dGoal = dist(p.x, p.y, goalX, PITCH.cy);
  const near = nearestPlayer(opponentsOf(world, p), p.x, p.y);
  const m = goalMouth(p.team === 'comets' ? 'right' : 'left');
  // Shoot when in range with a sight of goal: certain inside 200px, a
  // judgement call further out so moves sometimes develop one more pass.
  if (dGoal < 275 && p.kickCd <= 0 && (dGoal < 200 || world.rng() < 0.55)) {
    const power = clamp(0.35 + dGoal / 420, 0.35, 1);
    const farY = p.y < PITCH.cy ? m.yBot - 12 : m.yTop + 12;
    world.doShoot(p, power, goalX, farY + (world.rng() - 0.5) * 46 * world.diff.shotErr * 4);
    return;
  }
  // Pass when pressed, or to keep a move flowing.
  const pressured = near.d < 58;
  if ((pressured || world.rng() < 0.16) && p.kickCd <= 0) {
    const target = choosePassTarget(p, world, goalX, PITCH.cy + (world.rng() - 0.5) * 160);
    if (target) { world.doPass(p, target); return; }
  }
  void ball;
}

function presserDecide(p, world) {
  const carrier = world.ball.owner;
  if (!carrier || carrier.team === p.team) return;
  const d = dist(p.x, p.y, carrier.x, carrier.y);
  if (d < 30 && p.tackleCd <= 0 && world.rng() < world.diff.tackleSkill) {
    world.doTackle(p);
  }
}

// A player's press rank among the men the AI actually steers: the human's
// Comet does not count, so the next man up leads the press instead.
function pressRank(world, rank, p) {
  let r = rank.get(p) ?? 99;
  const c = world.controlled;
  if (c && c.team === p.team && (rank.get(c) ?? 99) < r) r -= 1;
  return r;
}

// One AI update for every non-controlled player. Movement targets refresh
// each step; ball decisions happen on each player's staggered think timer.
export function updateAI(world, dt) {
  const ball = world.ball;
  const carrier = ball.owner;
  const carrierTeam = carrier ? carrier.team : null;

  // Rank each team's players by distance to the ball for press/chase roles.
  const rank = new Map();
  for (const squad of [world.comets, world.wolves]) {
    const sorted = [...squad].filter((p) => p.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    sorted.forEach((p, i) => rank.set(p, i));
  }

  for (const p of world.players) {
    if (p.controlled) continue;
    p.thinkAt -= dt;
    const teamHasBall = carrierTeam === p.team;
    let target;
    let sprint = false;

    if (p.role === 'GK') {
      if (ball.owner === p) {
        // Hold, then distribute to the most open teammate.
        p.gkHoldT = (p.gkHoldT ?? 0.8) - dt;
        target = { x: ownGoalX(p.team) + (p.team === 'comets' ? 26 : -26), y: PITCH.cy };
        if (p.gkHoldT <= 0 && p.kickCd <= 0) {
          const mate = choosePassTarget(p, world, attackGoalX(p.team), PITCH.cy);
          if (mate) world.doPass(p, mate, true);
          p.gkHoldT = 0.8;
        }
      } else {
        const kt = keeperTarget(p, world);
        target = kt; sprint = kt.sprint;
      }
    } else if (carrier === p) {
      const ct = carrierTarget(p, world);
      target = ct; sprint = ct.sprint;
      if (p.thinkAt <= 0) {
        p.thinkAt = world.diff.reaction * (0.7 + world.rng() * 0.6);
        carrierDecide(p, world);
      }
    } else if (ball.intendedFor === p && !carrier) {
      // Run onto the pass, meeting it where it will arrive.
      const lead = 0.22;
      target = { x: ball.x + ball.vx * lead, y: ball.y + ball.vy * lead };
      sprint = true;
    } else if (!carrier && rank.get(p) === 0) {
      // Closest man hunts the loose ball.
      const lead = clamp(dist(p.x, p.y, ball.x, ball.y) / 320, 0, 0.4);
      target = { x: ball.x + ball.vx * lead, y: ball.y + ball.vy * lead };
      sprint = true;
    } else if (carrier && !teamHasBall && pressRank(world, rank, p) < world.diff.pressers) {
      // Press: the first man attacks the carrier, the second contains. When
      // the human is the nearest Comet, his AI partner still leads the press.
      if (pressRank(world, rank, p) === 0) {
        target = { x: carrier.x + carrier.vx * 0.14, y: carrier.y + carrier.vy * 0.14 };
        sprint = true;
        if (p.thinkAt <= 0) {
          p.thinkAt = world.diff.reaction * (0.7 + world.rng() * 0.6);
          presserDecide(p, world);
        }
      } else {
        const gx = ownGoalX(p.team);
        target = { x: (carrier.x + gx) / 2 + (carrier.x - gx) * 0.12, y: (carrier.y + PITCH.cy) / 2 };
        sprint = dist(p.x, p.y, target.x, target.y) > 90;
      }
    } else {
      target = shapeTarget(p, world, teamHasBall);
      sprint = dist(p.x, p.y, target.x, target.y) > 150 && p.stamina > 0.3;
    }

    p.tx = clamp(target.x, PITCH.x0 - 24, PITCH.x1 + 24);
    p.ty = clamp(target.y, PITCH.y0 - 14, PITCH.y1 + 14);
    p.wantSprint = sprint;
  }
}

// Picks the Comet the human steers: the carrier if a Comet has it, the
// receiver while a pass travels, otherwise the nearest outfield Comet, with
// a little hysteresis so control does not flicker between two men.
export function updateControl(world, dt) {
  const ball = world.ball;
  let desired = null;
  if (ball.owner && ball.owner.team === 'comets') desired = ball.owner;
  else if (!ball.owner && ball.intendedFor && ball.intendedFor.team === 'comets') desired = ball.intendedFor;
  else {
    const outfield = world.comets.filter((p) => p.role !== 'GK');
    desired = nearestPlayer(outfield, ball.x, ball.y).player;
  }
  if (!desired) return;
  world.switchCd = Math.max(0, (world.switchCd ?? 0) - dt);
  const current = world.controlled;
  if (current !== desired) {
    const urgent = ball.owner === desired || ball.intendedFor === desired;
    if (urgent || world.switchCd <= 0) {
      if (current) current.controlled = false;
      desired.controlled = true;
      world.controlled = desired;
      world.switchCd = 0.28;
    }
  }
}

export function manualSwitch(world) {
  const outfield = world.comets.filter((p) => p.role !== 'GK' && p !== world.controlled);
  const next = nearestPlayer(outfield, world.ball.x, world.ball.y).player;
  if (next) {
    if (world.controlled) world.controlled.controlled = false;
    next.controlled = true;
    world.controlled = next;
    world.switchCd = 0.5;
  }
}

export function ballFlightPoint(ball, t) {
  return { x: ball.x + ball.vx * t, y: ball.y + ball.vy * t };
}

export function len2(x, y) { return len(x, y); }
