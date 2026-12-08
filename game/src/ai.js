// Team intelligence for Floodlight Final II.
// Off-ball shape follows the ball, the carrier weighs pass / dribble / shoot,
// defenders press and mark, and the keeper now reads the shot early: he sets
// on the angle, then commits to a full-stretch dive when the ball is struck.
// Everything runs on the same fixed step as the physics.

import { DIFFICULTY, PITCH, clamp, dist } from "./config.js";
import { ballOwner, kickPass, kickShot, movePlayerToward } from "./physics.js";
import { goalX, keeperOf, playerById, say, teamPlayers } from "./state.js";

export function difficultyOf(match) {
  return DIFFICULTY[match.difficulty] || DIFFICULTY.pro;
}

function shapeTarget(match, player) {
  const ball = match.ball;
  const dir = match.attackDir[player.team];
  const shiftX = (ball.x - PITCH.length / 2) * 0.32;
  const shiftY = (ball.y - PITCH.width / 2) * 0.18;
  let tx = player.homeX + shiftX;
  let ty = player.homeY + shiftY;
  const owner = ballOwner(match);
  const weHaveIt = owner && owner.team === player.team;
  if (weHaveIt && player.role !== "GK") {
    // Offer width and a forward option when our side has the ball.
    tx += dir * 4;
    if (player.role === "ST") tx += dir * 5;
    if (player.role === "LM" || player.role === "RM") ty = player.homeY < PITCH.width / 2 ? 6 : PITCH.width - 6;
  }
  if (!weHaveIt && player.role === "CB") {
    tx -= dir * 2;
    ty += (ball.y - ty) * 0.25;
  }
  return { x: clamp(tx, 2, PITCH.length - 2), y: clamp(ty, 2, PITCH.width - 2) };
}

function keeperThink(match, keeper, dt) {
  const ball = match.ball;
  const gx = goalX(match, keeper.team, true);
  const dirOut = gx === 0 ? 1 : -1;
  const diff = difficultyOf(match);
  const ballComing = (gx === 0 && ball.vx < -3) || (gx === PITCH.length && ball.vx > 3);
  const owner = ballOwner(match);
  const threat = ball.shotBy !== null || (owner && owner.team !== keeper.team && dist(owner.x, owner.y, gx, PITCH.width / 2) < 26);

  // Commit to a dive the moment a shot is on its way and close enough.
  if (ball.shotBy !== null && ballComing && keeper.diveCooldown <= 0) {
    const distToBall = dist(ball.x, ball.y, keeper.x, keeper.y);
    const reactRange = 9 + diff.gk * 9;
    if (distToBall < reactRange) {
      // Predict where the ball crosses the keeper's line.
      const tHit = Math.abs(ball.x - keeper.x) / Math.max(Math.abs(ball.vx), 1);
      const yAtKeeper = ball.y + ball.vy * tHit + ball.curve * 1.1;
      keeper.diveDirY = yAtKeeper < keeper.y ? -1 : 1;
      const stretch = Math.abs(yAtKeeper - keeper.y);
      if (stretch > 0.7) {
        keeper.diveTimer = 0.42;
        keeper.diveCooldown = 1.1;
        keeper.vy = keeper.diveDirY * (5.5 + diff.gk * 3.5);
        keeper.vx = dirOut * 1.2;
        return;
      }
    }
  }
  if (keeper.diveTimer > 0) return; // airborne: let the dive finish

  // Set position: on the angle between ball and goal centre, a step out.
  const depth = threat ? 3.4 : 2.2;
  const angleY = PITCH.width / 2 + (ball.y - PITCH.width / 2) * 0.42;
  const tx = gx + dirOut * depth;
  const ty = clamp(angleY, PITCH.width / 2 - PITCH.goalWidth / 2 - 0.6, PITCH.width / 2 + PITCH.goalWidth / 2 + 0.6);
  movePlayerToward(keeper, tx, ty, dt, 0.9 + diff.gk * 0.25, false);
  keeper.face = Math.atan2(ball.y - keeper.y, ball.x - keeper.x);
}

export function bestPassOption(match, carrier, skill) {
  const dir = match.attackDir[carrier.team];
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teamPlayers(match, carrier.team)) {
    if (mate.id === carrier.id || mate.role === "GK") continue;
    const d = dist(carrier.x, carrier.y, mate.x, mate.y);
    if (d < 3 || d > 52) continue;
    const forward = (mate.x - carrier.x) * dir;
    let openness = 10;
    for (const opp of teamPlayers(match, 1 - carrier.team)) {
      const od = dist(mate.x, mate.y, opp.x, opp.y);
      if (od < openness) openness = od;
    }
    const score = forward * 0.55 + openness * 1.6 - d * 0.1 + (skill || 0.8) * 2;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function carrierThink(match, carrier, dt, audio) {
  const diff = difficultyOf(match);
  const dir = match.attackDir[carrier.team];
  const gx = goalX(match, carrier.team, false);
  const distGoal = dist(carrier.x, carrier.y, gx, PITCH.width / 2);
  carrier.thinkTimer -= dt;
  const nearestOpp = teamPlayers(match, 1 - carrier.team)
    .filter((p) => p.role !== "GK")
    .sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y))[0];
  const pressure = nearestOpp ? dist(nearestOpp.x, nearestOpp.y, carrier.x, carrier.y) : 99;

  if (carrier.thinkTimer <= 0) {
    carrier.thinkTimer = 0.22 + (1 - diff.cpuReact) * 0.3;
    const rng = match.rng;
    const roll = rng ? rng.next() : Math.random();
    const shootRange = 17 + diff.cpuSkill * 7;
    if (distGoal < shootRange && Math.abs(carrier.y - PITCH.width / 2) < 20 && roll < 0.72) {
      const aimY = PITCH.width / 2 + (carrier.y < PITCH.width / 2 ? 2.6 : -2.6) + (rng ? rng.range(-0.7, 0.7) : 0);
      const power = clamp(0.55 + (1 - distGoal / shootRange) * 0.4, 0.5, 1);
      const curve = clamp((PITCH.width / 2 - aimY) * 0.14, -0.7, 0.7);
      kickShot(match, carrier, gx, aimY, power, curve);
      if (audio) audio.kick(power);
      say(match, carrier.team === 0 ? "Harbor City let fly!" : "Ember Town shoot — the keeper sets himself!", 2.6);
      return;
    }
    if (pressure < 5.5 || roll < 0.4) {
      const target = bestPassOption(match, carrier, diff.cpuSkill);
      if (target) {
        const through = roll < 0.18;
        const tx = clamp(target.x + target.vx * 0.3 + (through ? dir * 6 : 0), 1, PITCH.length - 1);
        const ty = clamp(target.y + target.vy * 0.3, 1, PITCH.width - 1);
        kickPass(match, carrier, tx, ty, through ? 15.5 : 13.5, 0);
        if (audio) audio.pass();
        return;
      }
    }
  }
  // Dribble: drive at goal, veering away from the nearest marker.
  let tx = gx;
  let ty = PITCH.width / 2 + (carrier.y - PITCH.width / 2) * 0.35;
  if (nearestOpp && pressure < 4) {
    ty += carrier.y < nearestOpp.y ? -6 : 6;
    tx = carrier.x + dir * 10;
  }
  movePlayerToward(carrier, clamp(tx, 1, PITCH.length - 1), clamp(ty, 2, PITCH.width - 2), dt, diff.cpuSpeed + 0.08, distGoal < 30);
}

function defenderThink(match, player, dt) {
  const ball = match.ball;
  const owner = ballOwner(match);
  const diff = difficultyOf(match);
  const isPressing = match.pressCall > 0 && player.team === match.humanTeam;
  const mates = teamPlayers(match, player.team).filter((p) => p.role !== "GK");
  const byDist = mates.slice().sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  const rank = byDist.findIndex((p) => p.id === player.id);
  const pressCount = isPressing ? 2 : diff.press > 0.6 ? 2 : 1;
  if (owner && owner.team !== player.team && rank < pressCount) {
    // Hunt the ball, arriving on the goal side so the carrier cannot turn.
    const gx = goalX(match, player.team, true);
    const side = Math.sign(gx - owner.x) || 1;
    movePlayerToward(player, owner.x + side * 0.9, owner.y, dt, diff.cpuSpeed + 0.05, true);
    return;
  }
  if (owner && owner.team !== player.team && rank === pressCount) {
    // Screen the most dangerous pass lane.
    const target = bestPassOption(match, owner, 0.8);
    if (target) {
      movePlayerToward(player, (owner.x + target.x) / 2, (owner.y + target.y) / 2, dt, diff.cpuSpeed, false);
      return;
    }
  }
  const spot = shapeTarget(match, player);
  movePlayerToward(player, spot.x, spot.y, dt, diff.cpuSpeed, false);
}

export function thinkTeam(match, team, dt, audio, humanControlledId) {
  const owner = ballOwner(match);
  for (const player of teamPlayers(match, team)) {
    if (player.id === humanControlledId && !match.attract) continue;
    if (player.role === "GK") {
      if (owner && owner.id === player.id) {
        player.thinkTimer -= dt;
        if (player.thinkTimer <= 0) {
          player.thinkTimer = 0.8;
          const target = bestPassOption(match, player, 0.7);
          if (target) {
            kickPass(match, player, target.x, target.y, 14, 0);
            if (audio) audio.pass();
          }
        }
        movePlayerToward(player, player.x, player.y, dt, 0.5, false);
      } else {
        keeperThink(match, player, dt);
      }
      continue;
    }
    if (owner && owner.id === player.id) {
      if (match.attract || team !== match.humanTeam || player.id !== humanControlledId) {
        carrierThink(match, player, dt, audio);
      }
      continue;
    }
    if (owner && owner.team === player.team) {
      const spot = shapeTarget(match, player);
      movePlayerToward(player, spot.x, spot.y, dt, difficultyOf(match).cpuSpeed, false);
    } else if (owner) {
      defenderThink(match, player, dt);
    } else {
      // Loose ball: the two nearest chase, everyone else holds shape.
      const mates = teamPlayers(match, team).filter((p) => p.role !== "GK");
      const byDist = mates.slice().sort((a, b) => dist(a.x, a.y, match.ball.x, match.ball.y) - dist(b.x, b.y, match.ball.x, match.ball.y));
      const rank = byDist.findIndex((p) => p.id === player.id);
      if (rank < 2) movePlayerToward(player, match.ball.x, match.ball.y, dt, difficultyOf(match).cpuSpeed + 0.04, true);
      else {
        const spot = shapeTarget(match, player);
        movePlayerToward(player, spot.x, spot.y, dt, difficultyOf(match).cpuSpeed, false);
      }
    }
  }
}

export function chooseSwitchTarget(match, team) {
  const ball = match.ball;
  const candidates = teamPlayers(match, team).filter((p) => p.role !== "GK");
  if (!candidates.length) return null;
  candidates.sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  const current = playerById(match, match.controlledId);
  if (current && candidates[0] && candidates[0].id === current.id && candidates[1]) return candidates[1];
  return candidates[0];
}

export { keeperOf };
