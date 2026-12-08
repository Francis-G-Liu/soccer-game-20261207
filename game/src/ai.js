// Team intelligence: pressing triggers, man-marking, support runs and keeper anticipation.
// The human controls one player; everyone else thinks here at a throttled rate.

import { DIFFICULTY, PITCH, clamp, dist } from "./config.js";
import { attemptTackle, ballOwner, kickPass, kickShot, movePlayerToward } from "./physics.js";
import { armOffsideWatch, onFoul } from "./rules.js";
import { goalX, keeperOf, playerById, say, teamPlayers } from "./state.js";

export function difficultyOf(match) {
  return DIFFICULTY[match.difficulty] || DIFFICULTY.pro;
}

export function thinkTeam(match, team, dt, audio, humanControlledId) {
  const diff = difficultyOf(match);
  const isCpuTeam = team !== match.humanTeam;
  const speedScale = isCpuTeam ? diff.cpuSpeed : 0.97;
  const owner = ballOwner(match);
  const myBall = owner !== null && owner.team === team;
  const loose = owner === null;
  for (const player of teamPlayers(match, team)) {
    if (player.id === humanControlledId) continue;
    player.thinkTimer -= dt;
    if (player.role === "GK") {
      keeperThink(match, player, dt, audio);
      continue;
    }
    if (owner !== null && owner.id === player.id) {
      carrierThink(match, player, dt, audio, isCpuTeam);
      continue;
    }
    if (player.thinkTimer <= 0) {
      player.thinkTimer = 0.16 + match.rng.next() * 0.12;
      chooseTarget(match, player, myBall, loose, owner, diff, isCpuTeam, humanControlledId);
    }
    const pressing = shouldPress(match, player, owner, diff, isCpuTeam);
    movePlayerToward(player, player.targetX, player.targetY, dt, speedScale, pressing || myBall);
    if (owner !== null && owner.team !== team && dist(player.x, player.y, owner.x, owner.y) < 1.9) {
      const tackleChance = isCpuTeam ? diff.press : 0.5;
      if (match.rng.chance(tackleChance * dt * 3.2)) {
        attemptTackle(match, player, audio, (offender, victim, fromBehind) => onFoul(match, offender, victim, fromBehind, audio));
      }
    }
  }
}

function shouldPress(match, player, owner, diff, isCpuTeam) {
  if (!owner || owner.team === player.team) return false;
  const mates = teamPlayers(match, player.team).filter((p) => p.role !== "GK");
  const sorted = mates.slice().sort((a, b) => dist(a.x, a.y, owner.x, owner.y) - dist(b.x, b.y, owner.x, owner.y));
  const rank = sorted.findIndex((p) => p.id === player.id);
  const pressCount = isCpuTeam ? (diff.press > 0.8 ? 2 : 1) : 1;
  const humanPress = match.pressCall > 0 && player.team === match.humanTeam;
  return rank < pressCount || (humanPress && rank < 2);
}

function chooseTarget(match, player, myBall, loose, owner, diff, isCpuTeam, humanControlledId) {
  const dir = match.attackDir[player.team];
  const ball = match.ball;
  if (loose) {
    const mates = teamPlayers(match, player.team).filter((p) => p.role !== "GK" && p.id !== humanControlledId && p.id !== ball.passFrom);
    const sorted = mates.slice().sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const chasers = ballSpeed < 1.2 ? 2 : 1;
    const rank = sorted.findIndex((p) => p.id === player.id);
    if (rank >= 0 && rank < chasers) {
      player.targetX = ball.x + ball.vx * 0.25;
      player.targetY = ball.y + ball.vy * 0.25;
      return;
    }
    if (ball.passTarget && ball.passFrom !== null) {
      const passer = playerById(match, ball.passFrom);
      if (passer && passer.team === player.team) {
        const receivers = mates.slice().sort((a, b) => dist(a.x, a.y, ball.passTarget.x, ball.passTarget.y) - dist(b.x, b.y, ball.passTarget.x, ball.passTarget.y));
        if (receivers[0] && receivers[0].id === player.id) {
          player.targetX = ball.passTarget.x;
          player.targetY = ball.passTarget.y;
          return;
        }
      }
    }
  }
  if (myBall) {
    const advance = dir * (player.role === "ST" ? 14 : player.role === "CM" ? 7 : 3.5);
    const widthHold = player.homeY < PITCH.width / 2 ? -2.5 : 2.5;
    player.targetX = clamp(player.homeX + advance + (ball.x - PITCH.length / 2) * 0.22, 2, PITCH.length - 2);
    player.targetY = clamp(player.homeY + widthHold + (ball.y - player.homeY) * 0.18, 2, PITCH.width - 2);
    if (player.role === "ST") {
      const gx = goalX(match, player.team, false);
      player.targetX = clamp(gx - dir * match.rng.range(9, 15), 2, PITCH.length - 2);
      player.targetY = clamp(PITCH.width / 2 + (player.homeY < PITCH.width / 2 ? -4 : 4), 3, PITCH.width - 3);
    }
    return;
  }
  const pressRank = pressRankOf(match, player, owner);
  if (owner && pressRank === 0) {
    player.targetX = owner.x + owner.vx * 0.2;
    player.targetY = owner.y + owner.vy * 0.2;
    return;
  }
  if (owner && pressRank === 1 && ((isCpuTeam && diff.press > 0.75) || match.pressCall > 0)) {
    player.targetX = owner.x - match.attackDir[owner.team] * 3;
    player.targetY = owner.y + (player.y < owner.y ? -2.4 : 2.4);
    return;
  }
  const marked = nearestOpponentToMark(match, player);
  if (marked && (player.role === "CB" || player.role === "LB" || player.role === "RB")) {
    const ownGoalX = goalX(match, player.team, true);
    player.targetX = clamp(marked.x + (ownGoalX - marked.x) * 0.18, 1, PITCH.length - 1);
    player.targetY = clamp(marked.y, 1, PITCH.width - 1);
    return;
  }
  const drop = dir * -4;
  player.targetX = clamp(player.homeX + drop + (ball.x - PITCH.length / 2) * 0.3, 2, PITCH.length - 2);
  player.targetY = clamp(player.homeY + (ball.y - player.homeY) * 0.3, 2, PITCH.width - 2);
}

function pressRankOf(match, player, owner) {
  if (!owner) return 99;
  const mates = teamPlayers(match, player.team).filter((p) => p.role !== "GK");
  const sorted = mates.slice().sort((a, b) => dist(a.x, a.y, owner.x, owner.y) - dist(b.x, b.y, owner.x, owner.y));
  return sorted.findIndex((p) => p.id === player.id);
}

function nearestOpponentToMark(match, player) {
  const opponents = teamPlayers(match, 1 - player.team).filter((p) => p.role !== "GK");
  let best = null;
  let bestScore = Infinity;
  for (const opp of opponents) {
    const score = dist(player.homeX, player.homeY, opp.x, opp.y);
    if (score < bestScore) {
      bestScore = score;
      best = opp;
    }
  }
  return best;
}

function carrierThink(match, carrier, dt, audio, isCpuTeam) {
  const diff = difficultyOf(match);
  const dir = match.attackDir[carrier.team];
  const gx = goalX(match, carrier.team, false);
  const dGoal = Math.abs(gx - carrier.x);
  const skill = isCpuTeam ? diff.cpuSkill : carrier.skill;
  const nearestOpp = nearestOpponent(match, carrier);
  const pressure = nearestOpp ? dist(carrier.x, carrier.y, nearestOpp.x, nearestOpp.y) : 99;
  carrier.thinkTimer -= dt;
  if (carrier.thinkTimer <= 0) {
    carrier.thinkTimer = 0.22 + match.rng.next() * 0.18;
    const shootRange = 26 + skill * 8;
    if (dGoal < shootRange && Math.abs(carrier.y - PITCH.width / 2) < 22 && match.rng.chance(0.35 + skill * 0.4)) {
      const aimY = PITCH.width / 2 + match.rng.sign() * match.rng.range(1.2, 3.3);
      kickShot(match, carrier, gx, aimY, match.rng.range(0.55, 0.95), match.rng.range(-0.45, 0.45));
      if (audio) audio.kick(0.9);
      say(match, "Struck toward goal!", 2.6);
      return;
    }
    if (pressure < 4.2 || match.rng.chance(0.4)) {
      const mate = bestPassOption(match, carrier, skill);
      if (mate) {
        const lead = match.rng.chance(0.3) ? dir * match.rng.range(3, 7) : 0;
        const tx = mate.x + mate.vx * 0.4 + lead;
        const ty = mate.y + mate.vy * 0.4;
        armOffsideWatch(match, carrier, tx);
        kickPass(match, carrier, tx, ty, 12 + skill * 4, match.rng.chance(0.18) ? 2.2 : 0);
        if (audio) audio.pass();
        if (lead !== 0) say(match, "Threaded through the line!", 2.6);
        return;
      }
    }
  }
  const laneY = clamp(carrier.y + (nearestOpp && carrier.y < nearestOpp.y ? -3 : 3) * 0.4, 4, PITCH.width - 4);
  const sprint = pressure > 5 && carrier.stamina > 0.35;
  movePlayerToward(carrier, clamp(carrier.x + dir * 10, 1, PITCH.length - 1), laneY, dt, isCpuTeam ? diff.cpuSpeed : 0.97, sprint);
}

function nearestOpponent(match, player) {
  const opponents = teamPlayers(match, 1 - player.team);
  let best = null;
  let bestDist = Infinity;
  for (const opp of opponents) {
    const d = dist(player.x, player.y, opp.x, opp.y);
    if (d < bestDist) {
      bestDist = d;
      best = opp;
    }
  }
  return best;
}

export function bestPassOption(match, carrier, skill) {
  const dir = match.attackDir[carrier.team];
  const mates = teamPlayers(match, carrier.team).filter((p) => p.id !== carrier.id && p.role !== "GK");
  let best = null;
  let bestScore = -Infinity;
  for (const mate of mates) {
    const d = dist(carrier.x, carrier.y, mate.x, mate.y);
    if (d < 2.5 || d > 46) continue;
    const forward = (mate.x - carrier.x) * dir;
    const openness = nearestOpponentDistance(match, mate);
    const score = forward * 0.55 + openness * 1.1 - d * 0.16 + (mate.role === "ST" ? 3 : 0) + match.rng.next() * (1 - skill) * 6;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

function nearestOpponentDistance(match, player) {
  const opp = nearestOpponent(match, player);
  return opp ? dist(player.x, player.y, opp.x, opp.y) : 20;
}

function keeperThink(match, keeper, dt, audio) {
  const diff = difficultyOf(match);
  const isCpu = keeper.team !== match.humanTeam;
  const ball = match.ball;
  const gx = goalX(match, keeper.team, true);
  const out = gx === 0 ? 1 : -1;
  if (ball.owner === keeper.id) {
    keeper.thinkTimer -= dt;
    movePlayerToward(keeper, gx + out * 3.4, PITCH.width / 2, dt, 0.8, false);
    if (keeper.thinkTimer <= 0) {
      keeper.thinkTimer = 0.7;
      const dir = match.attackDir[keeper.team];
      kickPass(match, keeper, keeper.x + dir * match.rng.range(26, 40), PITCH.width / 2 + match.rng.range(-13, 13), 19, 5);
      if (audio) audio.kick(0.8);
      say(match, "Launched long by the keeper.", 2.8);
    }
    return;
  }
  const ballDist = Math.abs(ball.x - gx);
  const anticipation = isCpu ? diff.gk : keeper.skill;
  let targetY = PITCH.width / 2 + (ball.y - PITCH.width / 2) * (0.35 + anticipation * 0.3);
  let targetX = gx + out * clamp(5.2 - ballDist * 0.05, 1.2, 4.6);
  if (ball.shotBy !== null) {
    const shooter = playerById(match, ball.shotBy);
    if (shooter && shooter.team !== keeper.team) {
      const t = Math.abs(gx - ball.x) / Math.max(Math.abs(ball.vx), 1);
      targetY = clamp(ball.y + ball.vy * t * anticipation, PITCH.width / 2 - 3.4, PITCH.width / 2 + 3.4);
      targetX = gx + out * 0.9;
    }
  }
  if (ballDist < 13 && ball.owner === null && Math.hypot(ball.vx, ball.vy) < 6) {
    targetX = ball.x;
    targetY = ball.y;
  }
  movePlayerToward(keeper, targetX, targetY, dt, isCpu ? diff.cpuSpeed : 0.95, ballDist < 16);
}

export function chooseSwitchTarget(match, team) {
  const owner = ballOwner(match);
  const anchor = owner && owner.team !== team ? owner : null;
  const tx = anchor ? anchor.x : match.ball.x;
  const ty = anchor ? anchor.y : match.ball.y;
  const mates = teamPlayers(match, team).filter((p) => p.role !== "GK");
  mates.sort((a, b) => dist(a.x, a.y, tx, ty) - dist(b.x, b.y, tx, ty));
  const current = playerById(match, match.controlledId);
  if (mates.length > 1 && current && mates[0].id === current.id) return mates[1];
  return mates[0] || current;
}
