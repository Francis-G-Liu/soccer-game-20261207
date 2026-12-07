// ai.js — how Verdant Derby's fourteen players think. Formation shape that
// breathes with the ball, forwards bending runs in behind for the through
// ball, defenders marking goal-side, a press that hunts in pairs, carriers
// who dribble, slip passes into runs and shoot with bend, and keepers who
// sweep, set, dive at the predicted crossing and distribute. The human's
// teammates use the same brain minus the ball work, which belongs to the
// player. Difficulty ramps inside a match: a side chasing the game late on
// presses harder and shoots earlier.

import { PITCH, goalMouth } from './pitch.js';
import { anchorFor, attackDirOf } from './players.js';
import { predictBall } from './ball.js';
import { clamp, dist, len, norm } from './rng.js';

export const DIFFICULTY = {
  amateur: { label: 'Amateur', cpuSpeed: 0.86, pressers: 1, reaction: 0.24, shotErr: 0.24, gkReach: 24, tackleSkill: 0.5 },
  pro: { label: 'Pro', cpuSpeed: 0.97, pressers: 2, reaction: 0.15, shotErr: 0.14, gkReach: 28, tackleSkill: 0.65 },
  legend: { label: 'Legend', cpuSpeed: 1.05, pressers: 2, reaction: 0.1, shotErr: 0.09, gkReach: 32, tackleSkill: 0.78 },
};

export function teamOf(world, id) { return id === 'comets' ? world.comets : world.wolves; }
export function opponentsOf(world, p) { return (p.team === 'comets' ? world.wolves : world.comets).filter((q) => q.active); }
export function teammatesOf(world, p) { return (p.team === 'comets' ? world.comets : world.wolves).filter((q) => q !== p && q.active); }

export function nearestPlayer(players, x, y, exclude = null) {
  let best = null, bestD = Infinity;
  for (const p of players) {
    if (p === exclude || !p.active) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { player: best, d: bestD };
}

export function attackGoalX(world, teamId) {
  return attackDirOf(world, teamId) > 0 ? PITCH.x1 : PITCH.x0;
}
export function ownGoalX(world, teamId) {
  return attackDirOf(world, teamId) > 0 ? PITCH.x0 : PITCH.x1;
}
export function attackSide(world, teamId) {
  return attackDirOf(world, teamId) > 0 ? 'right' : 'left';
}
export function defendSide(world, teamId) {
  return attackDirOf(world, teamId) > 0 ? 'left' : 'right';
}

// The live difficulty: the chosen level, sharpened when the CPU trails late
// or when a cup round raises the bar (world.cupSkill).
export function liveDiff(world) {
  const d = world.diff;
  const late = clamp((world.clock - 120) / 60, 0, 1);
  const chasing = world.score.wolves < world.score.comets ? 1 : 0;
  const cup = world.cupSkill ?? 0;
  return {
    cpuSpeed: d.cpuSpeed * (1 + late * chasing * 0.05 + cup * 0.03),
    pressers: d.pressers + (late > 0.6 && chasing ? 1 : 0),
    reaction: Math.max(0.06, d.reaction * (1 - late * chasing * 0.25 - cup * 0.08)),
    shotErr: Math.max(0.05, d.shotErr * (1 - cup * 0.12)),
    gkReach: d.gkReach + cup * 1.5,
    tackleSkill: Math.min(0.9, d.tackleSkill + late * chasing * 0.08 + cup * 0.03),
    shootRange: 275 + late * chasing * 45,
  };
}

// The best receiver for a pass aimed at (aimX, aimY): alignment with the aim,
// openness, forward progress, distance and a live through-ball run all count.
export function choosePassTarget(p, world, aimX, aimY) {
  const mates = teammatesOf(world, p).filter((m) => m.role !== 'GK');
  const aim = norm(aimX - p.x, aimY - p.y);
  const dir = attackDirOf(world, p.team);
  let best = null, bestScore = -Infinity;
  for (const m of mates) {
    const d = dist(p.x, p.y, m.x, m.y);
    const to = norm(m.x - p.x, m.y - p.y);
    const alignment = to.x * aim.x + to.y * aim.y;
    const openness = nearestPlayer(opponentsOf(world, p), m.x, m.y).d;
    const forward = (m.x - p.x) * dir;
    const runBonus = m.runIntent > 0 ? 55 : 0;
    const score = alignment * 170 + Math.min(openness, 130) * 0.75 + forward * 0.22 - d * 0.1 + runBonus;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

// Where a player stands when his team is simply holding its shape: the
// formation anchor shifted toward the ball and toward the phase of play,
// forwards bending runs in behind, defenders marking goal-side.
function shapeTarget(p, world, teamHasBall) {
  const team = p.team === 'comets' ? world.teams.comets : world.teams.wolves;
  const dir = attackDirOf(world, p.team);
  const a = anchorFor(team, p.index, dir);
  const ball = world.ball;
  const shiftX = (ball.x - PITCH.cx) * (teamHasBall ? 0.34 : 0.26);
  const shiftY = (ball.y - PITCH.cy) * 0.22;
  let x = a.x + shiftX, y = a.y + shiftY;
  if (teamHasBall && p.role === 'FW') {
    // Forwards spin in behind when the ball reaches the final third, and
    // bend the run across the last defender to stay onside.
    const progress = (ball.x - PITCH.cx) * dir;
    if (progress > 60) {
      x += dir * 70;
      y += (p.index === 5 ? -26 : 26);
      if (p.runIntent > 0) {
        const line = offsideLineX(world, p.team);
        const holdX = line - dir * 14;
        x = dir > 0 ? Math.min(x + dir * 40, holdX) : Math.max(x + dir * 40, holdX);
        y += (PITCH.cy - y) * 0.25;
      }
    }
  }
  if (teamHasBall && p.role === 'MF') {
    // Midfielders offer the wide outlet so moves can switch play.
    y += (y < PITCH.cy ? -18 : 18);
  }
  if (!teamHasBall && p.role === 'DF') {
    // Defenders mark the nearest opposing forward, goal-side and tight.
    const oppFw = opponentsOf(world, p).filter((q) => q.role === 'FW');
    const near = nearestPlayer(oppFw, p.x, p.y).player;
    if (near) { x = (x + (near.x - dir * 40)) / 2; y = (y + near.y) / 2; }
  }
  if (!teamHasBall && p.role === 'MF') {
    // The far midfielder tucks in to screen the edge of the box.
    const gx = ownGoalX(world, p.team);
    x = (x + (gx + dir * 210)) / 2;
  }
  return { x: clamp(x, PITCH.x0 + 8, PITCH.x1 - 8), y: clamp(y, PITCH.y0 + 10, PITCH.y1 - 10) };
}

// The offside line for a team attacking: the x of the second-last defender
// (the keeper counts), never behind the ball.
export function offsideLineX(world, attackingTeam) {
  const dir = attackDirOf(world, attackingTeam);
  const defenders = (attackingTeam === 'comets' ? world.wolves : world.comets).filter((q) => q.active);
  const sorted = [...defenders].sort((a, b) => (b.x - a.x) * dir);
  const secondLast = sorted[Math.min(1, sorted.length - 1)];
  const line = secondLast ? secondLast.x : PITCH.cx;
  const ballX = world.ball.x;
  return dir > 0 ? Math.max(line, ballX) : Math.min(line, ballX);
}

// Is this receiver offside if the ball is played now? Judged at the kick.
export function isOffsidePosition(world, receiver) {
  const dir = attackDirOf(world, receiver.team);
  const inOppHalf = dir > 0 ? receiver.x > PITCH.cx : receiver.x < PITCH.cx;
  if (!inOppHalf) return false;
  const line = offsideLineX(world, receiver.team);
  return dir > 0 ? receiver.x > line + 2 : receiver.x < line - 2;
}

function keeperTarget(gk, world) {
  const ball = world.ball;
  const lineX = ownGoalX(world, gk.team);
  const dirOut = attackDirOf(world, gk.team);
  const m = goalMouth(defendSide(world, gk.team));
  // A shot on its way: read the curve-aware crossing point and dive at it.
  if (ball.shot && !ball.owner) {
    const towardGoal = (lineX - ball.x) * ball.vx > 0;
    if (towardGoal && Math.abs(ball.vx) > 60) {
      const t = (lineX - ball.x) / ball.vx;
      if (t > 0 && t < 0.9) {
        const cross = predictBall(ball, t);
        if (cross.y > m.yTop - 46 && cross.y < m.yBot + 46) {
          if (gk.diveT <= 0 && t < 0.42) gk.diveT = 0.38;
          return { x: lineX + dirOut * 10, y: clamp(cross.y, m.yTop - 8, m.yBot + 8), sprint: true };
        }
      }
    }
  }
  // Sweeper-keeper: step out when the ball is far and loose in behind.
  const ballDist = dist(ball.x, ball.y, lineX, PITCH.cy);
  let out = 14 + clamp(ballDist * 0.045, 0, 30);
  const looseBehind = !ball.owner && ballDist < 320 && Math.abs(ball.y - PITCH.cy) < 170;
  if (looseBehind && ballSpeedSafe(ball) < 240) out += 26;
  const y = clamp(PITCH.cy + (ball.y - PITCH.cy) * 0.5, m.yTop - 26, m.yBot + 26);
  return { x: lineX + dirOut * out, y, sprint: looseBehind };
}

function ballSpeedSafe(ball) { return len(ball.vx, ball.vy); }

function carrierTarget(p, world) {
  const goalX = attackGoalX(world, p.team);
  const toGoal = norm(goalX - p.x, PITCH.cy - p.y);
  let tx = p.x + toGoal.x * 130;
  let ty = p.y + toGoal.y * 130;
  // Evade the nearest opponent, cutting inside toward the far post lane.
  const near = nearestPlayer(opponentsOf(world, p), p.x, p.y);
  if (near.player && near.d < 105) {
    const away = norm(p.x - near.player.x, p.y - near.player.y);
    tx += away.x * 85;
    ty += away.y * 85 + (PITCH.cy - p.y) * 0.12;
  }
  // Keep off the touchlines.
  if (ty < PITCH.y0 + 46) ty = PITCH.y0 + 46;
  if (ty > PITCH.y1 - 46) ty = PITCH.y1 - 46;
  const space = near.d;
  return { x: tx, y: ty, sprint: space > 115 && p.stamina > 0.25 };
}

function carrierDecide(p, world) {
  const goalX = attackGoalX(world, p.team);
  const dGoal = dist(p.x, p.y, goalX, PITCH.cy);
  const near = nearestPlayer(opponentsOf(world, p), p.x, p.y);
  const m = goalMouth(attackSide(world, p.team));
  const diff = liveDiff(world);
  // Shoot when in range with a sight of goal: certain inside 200px, a
  // judgement call further out so moves sometimes develop one more pass.
  if (dGoal < diff.shootRange && p.kickCd <= 0 && (dGoal < 200 || world.rng() < 0.55)) {
    const power = clamp(0.35 + dGoal / 420, 0.35, 1);
    const farY = p.y < PITCH.cy ? m.yBot - 12 : m.yTop + 12;
    world.doShoot(p, power, goalX, farY + (world.rng() - 0.5) * 46 * diff.shotErr * 4);
    return;
  }
  // Slip the through ball when a forward's run is live and onside.
  if (p.kickCd <= 0) {
    const runner = teammatesOf(world, p).find((q) => q.runIntent > 0 && !isOffsidePosition(world, q));
    if (runner && world.rng() < 0.8) { world.doPass(p, runner); return; }
  }
  // Pass when pressed, or to keep a move flowing.
  const pressured = near.d < 58;
  if ((pressured || world.rng() < 0.16) && p.kickCd <= 0) {
    const target = choosePassTarget(p, world, goalX, PITCH.cy + (world.rng() - 0.5) * 160);
    if (target) { world.doPass(p, target); return; }
  }
}

function presserDecide(p, world) {
  const carrier = world.ball.owner;
  if (!carrier || carrier.team === p.team) return;
  const d = dist(p.x, p.y, carrier.x, carrier.y);
  if (d < 30 && p.tackleCd <= 0 && world.rng() < liveDiff(world).tackleSkill) {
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

// Start a through-ball run for a forward when his team wins the ball in
// midfield: he bends across the line and asks for the pass in behind.
function maybeStartRun(p, world) {
  if (p.role !== 'FW' || p.runIntent > 0) return;
  const carrier = world.ball.owner;
  if (!carrier || carrier.team !== p.team || carrier === p) return;
  const dir = attackDirOf(world, p.team);
  const progress = (carrier.x - PITCH.cx) * dir;
  if (progress > -40 && world.rng() < 0.012) p.runIntent = 2.2;
}

// One AI update for every non-controlled player. Movement targets refresh
// each step; ball decisions happen on each player's staggered think timer.
export function updateAI(world, dt) {
  const ball = world.ball;
  const carrier = ball.owner;
  const carrierTeam = carrier ? carrier.team : null;
  const diff = liveDiff(world);

  // Rank each team's players by distance to the ball for press/chase roles.
  const rank = new Map();
  for (const squad of [world.comets, world.wolves]) {
    const sorted = [...squad].filter((p) => p.role !== 'GK' && p.active)
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    sorted.forEach((p, i) => rank.set(p, i));
  }

  for (const p of world.players) {
    if (!p.active || p.controlled) continue;
    p.thinkAt -= dt;
    maybeStartRun(p, world);
    const teamHasBall = carrierTeam === p.team;
    let target;
    let sprint = false;

    if (p.role === 'GK') {
      if (ball.owner === p) {
        // Hold, then distribute to the most open teammate.
        p.gkHoldT = (p.gkHoldT ?? 0.8) - dt;
        target = { x: ownGoalX(world, p.team) + attackDirOf(world, p.team) * 26, y: PITCH.cy };
        if (p.gkHoldT <= 0 && p.kickCd <= 0) {
          const mate = choosePassTarget(p, world, attackGoalX(world, p.team), PITCH.cy);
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
        p.thinkAt = diff.reaction * (0.7 + world.rng() * 0.6);
        carrierDecide(p, world);
      }
    } else if (ball.intendedFor === p && !carrier) {
      // Run onto the pass, meeting it where it will arrive.
      const lead = 0.22;
      const pred = predictBall(ball, lead);
      target = { x: pred.x, y: pred.y };
      sprint = true;
    } else if (!carrier && rank.get(p) === 0) {
      // Closest man hunts the loose ball.
      const lead = clamp(dist(p.x, p.y, ball.x, ball.y) / 320, 0, 0.4);
      const pred = predictBall(ball, lead);
      target = { x: pred.x, y: pred.y };
      sprint = true;
    } else if (carrier && !teamHasBall && pressRank(world, rank, p) < diff.pressers) {
      // Press: the first man attacks the carrier, the second contains. When
      // the human is the nearest Comet, his AI partner still leads the press.
      if (pressRank(world, rank, p) === 0) {
        target = { x: carrier.x + carrier.vx * 0.14, y: carrier.y + carrier.vy * 0.14 };
        sprint = true;
        if (p.thinkAt <= 0) {
          p.thinkAt = diff.reaction * (0.7 + world.rng() * 0.6);
          presserDecide(p, world);
        }
      } else {
        const gx = ownGoalX(world, p.team);
        target = { x: (carrier.x + gx) / 2 + (carrier.x - gx) * 0.12, y: (carrier.y + PITCH.cy) / 2 };
        sprint = dist(p.x, p.y, target.x, target.y) > 90;
      }
    } else {
      target = shapeTarget(p, world, teamHasBall);
      sprint = dist(p.x, p.y, target.x, target.y) > 150 && p.stamina > 0.3;
      if (p.runIntent > 0) sprint = true;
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
    const outfield = world.comets.filter((p) => p.role !== 'GK' && p.active);
    desired = nearestPlayer(outfield, ball.x, ball.y).player;
  }
  if (!desired) return;
  world.switchCd = Math.max(0, (world.switchCd ?? 0) - dt);
  const current = world.controlled;
  if (current !== desired || !current.active) {
    const urgent = ball.owner === desired || ball.intendedFor === desired || !current?.active;
    if (urgent || world.switchCd <= 0) {
      if (current) current.controlled = false;
      desired.controlled = true;
      world.controlled = desired;
      world.switchCd = 0.28;
    }
  }
}

export function manualSwitch(world) {
  const outfield = world.comets.filter((p) => p.role !== 'GK' && p.active && p !== world.controlled);
  const next = nearestPlayer(outfield, world.ball.x, world.ball.y).player;
  if (next) {
    if (world.controlled) world.controlled.controlled = false;
    next.controlled = true;
    world.controlled = next;
    world.switchCd = 0.5;
  }
}

export function ballFlightPoint(ball, t) {
  return predictBall(ball, t);
}

export function len2(x, y) { return len(x, y); }
