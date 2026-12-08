// Ball and body physics: dribbling, passing flight, curved shots, tackles and saves.
// Fixed-step friendly: every function takes dt in seconds and nothing reads the wall clock.

import { PHYSICS, PITCH, clamp, dist } from "./config.js";
import { goalX, keeperOf, playerById, say } from "./state.js";

export function ballOwner(match) {
  return match.ball.owner === null ? null : playerById(match, match.ball.owner);
}

export function giveBall(match, player) {
  match.ball.owner = player.id;
  match.ball.lastTouchTeam = player.team;
  match.ball.lastTouchPlayer = player.id;
  match.ball.shotBy = null;
  match.ball.passTarget = null;
  match.ball.passFrom = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.vz = 0;
  match.ball.curve = 0;
}

export function releaseBall(match, vx, vy, vz, curve) {
  match.ball.owner = null;
  match.ball.vx = vx;
  match.ball.vy = vy;
  match.ball.vz = vz || 0;
  match.ball.curve = curve || 0;
  match.ball.z = Math.max(match.ball.z, 0);
  match.ball.passFromPos = null;
}

export function movePlayerToward(player, tx, ty, dt, speedScale, sprinting) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  const staminaFactor = 0.62 + 0.38 * player.stamina;
  const top = (sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed) * player.pace * staminaFactor * (speedScale || 1);
  if (d < 0.05) {
    player.vx *= 0.7;
    player.vy *= 0.7;
    return;
  }
  const desiredX = (dx / d) * Math.min(top, d * 4 + top * 0.35);
  const desiredY = (dy / d) * Math.min(top, d * 4 + top * 0.35);
  const blend = clamp(PHYSICS.accel * dt / Math.max(top, 1), 0, 1);
  player.vx += (desiredX - player.vx) * blend;
  player.vy += (desiredY - player.vy) * blend;
  if (Math.hypot(player.vx, player.vy) > 0.4) player.face = Math.atan2(player.vy, player.vx);
}

export function integratePlayer(player, dt) {
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = clamp(player.x, -2.5, PITCH.length + 2.5);
  player.y = clamp(player.y, -2.5, PITCH.width + 2.5);
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > PHYSICS.walkSpeed * 1.05) {
    player.stamina = clamp(player.stamina - dt * 0.028, 0.12, 1);
  } else if (speed < 2.2) {
    player.stamina = clamp(player.stamina + dt * 0.01, 0.12, 1);
  }
  if (player.tackleCooldown > 0) player.tackleCooldown -= dt;
  if (player.kickCooldown > 0) player.kickCooldown -= dt;
  if (player.slide > 0) player.slide -= dt;
  if (player.celebrate > 0) player.celebrate -= dt;
}

export function separatePlayers(match) {
  const list = match.players.filter((p) => p.onPitch && !p.sentOff);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PHYSICS.playerRadius * 1.7;
      if (d > 0.001 && d < min) {
        const push = ((min - d) / d) * 0.5;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }
}

export function dribbleBall(match, dt) {
  const owner = ballOwner(match);
  if (!owner) return;
  const speed = Math.hypot(owner.vx, owner.vy);
  const lead = 0.55 + speed * 0.09;
  const tx = owner.x + Math.cos(owner.face) * lead;
  const ty = owner.y + Math.sin(owner.face) * lead;
  const blend = clamp(dt * 14, 0, 1);
  match.ball.x += (tx - match.ball.x) * blend;
  match.ball.y += (ty - match.ball.y) * blend;
  match.ball.z = 0;
  match.ball.vx = owner.vx;
  match.ball.vy = owner.vy;
}

export function kickPass(match, from, targetX, targetY, speed, loft) {
  const dx = targetX - match.ball.x;
  const dy = targetY - match.ball.y;
  const d = Math.max(Math.hypot(dx, dy), 0.1);
  const launchSpeed = speed * (1 + d * 0.024);
  const vx = (dx / d) * launchSpeed;
  const vy = (dy / d) * launchSpeed;
  releaseBall(match, vx, vy, loft || 0, 0);
  match.ball.passFrom = from.id;
  match.ball.passFromPos = { x: match.ball.x, y: match.ball.y };
  match.ball.passTarget = { x: targetX, y: targetY };
  match.ball.lastTouchTeam = from.team;
  match.ball.lastTouchPlayer = from.id;
  from.kickCooldown = 0.25;
  match.stats[from.team].passes += 1;
}

export function kickShot(match, from, aimX, aimY, power, curve) {
  const dx = aimX - match.ball.x;
  const dy = aimY - match.ball.y;
  const d = Math.max(Math.hypot(dx, dy), 0.1);
  const speed = PHYSICS.shotSpeed * (0.55 + power * 0.6);
  const spread = (1 - from.skill) * 0.035 + power * 0.02;
  const angle = Math.atan2(dy, dx) + (match.rng.next() - 0.5) * spread * 2;
  releaseBall(match, Math.cos(angle) * speed, Math.sin(angle) * speed, 1.2 + power * 3.4, curve || 0);
  match.ball.shotBy = from.id;
  match.ball.lastTouchTeam = from.team;
  match.ball.lastTouchPlayer = from.id;
  from.kickCooldown = 0.4;
  match.stats[from.team].shots += 1;
  const gx = goalX(match, from.team, false);
  const crossingY = match.ball.y + (match.ball.vy / Math.max(Math.abs(match.ball.vx), 0.1)) * Math.abs(gx - match.ball.x);
  if (Math.abs(crossingY - PITCH.width / 2) <= PITCH.goalWidth / 2 + 0.4) {
    match.stats[from.team].onTarget += 1;
  }
}

export function stepBall(match, dt, audio) {
  const ball = match.ball;
  if (ball.owner !== null) {
    dribbleBall(match, dt);
    return;
  }
  if (ball.curve !== 0) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 1) {
      const px = -ball.vy / speed;
      const py = ball.vx / speed;
      ball.vx += px * ball.curve * dt * speed * 0.55;
      ball.vy += py * ball.curve * dt * speed * 0.55;
    }
  }
  const friction = match.rain ? PHYSICS.wetFriction : PHYSICS.ballFriction;
  const damp = Math.pow(friction, dt * 2.2);
  if (ball.z <= 0.02) {
    ball.vx *= damp;
    ball.vy *= damp;
  }
  ball.vz -= 14 * dt;
  ball.z += ball.vz * dt;
  if (ball.z < 0) {
    ball.z = 0;
    ball.vz = Math.abs(ball.vz) > 1.4 ? -ball.vz * 0.42 : 0;
    ball.vx *= 0.86;
    ball.vy *= 0.86;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  bounceOffPosts(match, audio);
  tryKeeperSave(match, audio);
  tryCollectBall(match);
}

function bounceOffPosts(match, audio) {
  const ball = match.ball;
  if (ball.z > 2.6) return;
  for (const gx of [0, PITCH.length]) {
    for (const side of [-1, 1]) {
      const py = PITCH.width / 2 + side * PITCH.goalWidth / 2;
      const d = dist(ball.x, ball.y, gx, py);
      if (d < PHYSICS.ballRadius + 0.14) {
        ball.vx = -ball.vx * 0.55;
        ball.vy = ball.vy * 0.55 + side * 1.2;
        ball.x += ball.vx * 0.03;
        if (audio) audio.post();
        say(match, "Off the post! So close.", 3.5);
      }
    }
  }
}

function tryKeeperSave(match, audio) {
  const ball = match.ball;
  if (ball.shotBy === null) return;
  const shooter = playerById(match, ball.shotBy);
  if (!shooter) return;
  const defendingTeam = 1 - shooter.team;
  const keeper = keeperOf(match, defendingTeam);
  if (!keeper || keeper.kickCooldown > 0) return;
  const gx = goalX(match, defendingTeam, true);
  const movingTowardGoal = (gx === 0 && ball.vx < -2) || (gx === PITCH.length && ball.vx > 2);
  if (!movingTowardGoal) return;
  const reach = PHYSICS.keeperReach + (match.difficulty === "legend" ? 0.35 : match.difficulty === "pro" ? 0.15 : 0);
  const d = dist(ball.x, ball.y, keeper.x, keeper.y);
  if (d < reach && ball.z < 2.7) {
    const catchChance = 0.34 + keeper.skill * 0.3;
    if (match.rng.chance(catchChance)) {
      giveBall(match, keeper);
      keeper.kickCooldown = 0.8;
      say(match, "Held by the keeper. Safe hands.", 3.5);
    } else {
      const away = keeper.y < PITCH.width / 2 ? -1 : 1;
      ball.vx = -ball.vx * 0.32;
      ball.vy = away * (5 + match.rng.next() * 4);
      ball.vz = 1.6;
      ball.shotBy = null;
      ball.lastTouchTeam = defendingTeam;
      ball.lastTouchPlayer = keeper.id;
      say(match, "Parried away! What a stop.", 3.5);
    }
    if (audio) audio.save();
    match.momentum = clamp(match.momentum + (defendingTeam === 0 ? -0.12 : 0.12), -1, 1);
  }
}

function tryCollectBall(match) {
  const ball = match.ball;
  if (ball.z > 1.15) return;
  const candidates = [];
  for (const p of match.players) {
    if (!p.onPitch || p.sentOff || p.kickCooldown > 0) continue;
    const d = dist(ball.x, ball.y, p.x, p.y);
    const radius = p.role === "GK" ? 1.35 : PHYSICS.controlRadius;
    if (d < radius) candidates.push({ p, d });
  }
  candidates.sort((a, b) => a.d - b.d);
  let best = null;
  for (const candidate of candidates) {
    const p = candidate.p;
    if (ball.passFrom !== null && ball.passFrom === p.id && ball.passFromPos) {
      const traveled = dist(ball.x, ball.y, ball.passFromPos.x, ball.passFromPos.y);
      if (traveled < 4) continue;
    }
    best = p;
    break;
  }
  if (!best) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 21 && best.role !== "GK" && match.rng.chance(0.3)) {
    ball.vx *= 0.45;
    ball.vy *= 0.45;
    ball.lastTouchTeam = best.team;
    ball.lastTouchPlayer = best.id;
    ball.shotBy = null;
    return;
  }
  giveBall(match, best);
  best.face = Math.atan2(ball.y - best.y + 0.001, ball.x - best.x + 0.001);
}

export function ballCrossedGoalLine(match) {
  const ball = match.ball;
  const inMouth = Math.abs(ball.y - PITCH.width / 2) <= PITCH.goalWidth / 2 && ball.z < 2.44;
  if (!inMouth) return null;
  if (ball.x < -PHYSICS.ballRadius) return 1;
  if (ball.x > PITCH.length + PHYSICS.ballRadius) return 0;
  return null;
}

export function ballOutOfBounds(match) {
  const ball = match.ball;
  if (ball.y < -PHYSICS.ballRadius || ball.y > PITCH.width + PHYSICS.ballRadius) return "touchline";
  if (ball.x < -PHYSICS.ballRadius || ball.x > PITCH.length + PHYSICS.ballRadius) return "goalline";
  return null;
}

export function attemptTackle(match, tackler, audio, onFoul) {
  const owner = ballOwner(match);
  if (!owner || owner.team === tackler.team || tackler.tackleCooldown > 0) return false;
  const d = dist(tackler.x, tackler.y, owner.x, owner.y);
  if (d > PHYSICS.tackleReach + 0.7) return false;
  tackler.tackleCooldown = 0.85;
  tackler.slide = 0.32;
  const fromBehind = Math.cos(owner.face) * (tackler.x - owner.x) + Math.sin(owner.face) * (tackler.y - owner.y) < -0.25;
  const winChance = 0.52 + tackler.skill * 0.28 - owner.skill * 0.16 - (fromBehind ? 0.18 : 0);
  if (match.rng.chance(winChance)) {
    giveBall(match, tackler);
    tackler.face = Math.atan2(owner.y - tackler.y, owner.x - tackler.x);
    if (audio) audio.pass();
    say(match, "Won cleanly! The press pays off.", 2.6);
    return true;
  }
  const foulChance = fromBehind ? 0.62 : 0.3;
  if (match.rng.chance(foulChance)) {
    onFoul(tackler, owner, fromBehind);
    return true;
  }
  say(match, "The tackle misses and the runner escapes.", 2.4);
  return true;
}
