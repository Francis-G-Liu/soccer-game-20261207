// Ball and body physics for Floodlight Final II.
// Fixed-step friendly: every function takes dt in seconds and integrates
// plainly, so the 60 Hz loop in main.js stays deterministic. This edition
// adds keeper dive physics (extended reach while airborne), shot spin that
// bends flight, and a trajectory preview helper used by the power bar.

import { PITCH, PHYSICS, clamp, dist } from "./config.js";
import { keeperOf, playerById } from "./state.js";

export function ballOwner(match) {
  return match.ball.owner === null ? null : playerById(match, match.ball.owner);
}

export function giveBall(match, player) {
  match.ball.owner = player.id;
  match.ball.lastTouchTeam = player.team;
  match.ball.lastTouchPlayer = player.id;
  match.ball.shotBy = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.vz = 0;
  match.ball.curve = 0;
  match.ball.x = player.x + Math.cos(player.face) * 0.7;
  match.ball.y = player.y + Math.sin(player.face) * 0.7;
}

export function releaseBall(match, vx, vy, vz, curve) {
  match.ball.owner = null;
  match.ball.vx = vx;
  match.ball.vy = vy;
  match.ball.vz = vz || 0;
  match.ball.curve = curve || 0;
  match.ball.spin = (curve || 0) * 6;
}

export function movePlayerToward(player, tx, ty, dt, speedScale, sprinting) {
  if (player.sentOff || !player.onPitch) return;
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  const staminaFactor = 0.72 + player.stamina * 0.28;
  const top = (sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed) * player.pace * staminaFactor * (speedScale || 1);
  let wantX = 0;
  let wantY = 0;
  if (d > 0.12) {
    const arrive = clamp(d / 1.6, 0.25, 1);
    wantX = (dx / d) * top * arrive;
    wantY = (dy / d) * top * arrive;
    player.face = Math.atan2(dy, dx);
  }
  const blend = clamp(PHYSICS.accel * dt / Math.max(top, 1), 0, 1);
  player.vx += (wantX - player.vx) * blend;
  player.vy += (wantY - player.vy) * blend;
  if (sprinting && d > 0.4) player.stamina = clamp(player.stamina - dt * 0.045, 0.25, 1);
  else player.stamina = clamp(player.stamina + dt * 0.012, 0.25, 1);
  player.runPhase += Math.hypot(player.vx, player.vy) * dt * 1.9;
}

export function integratePlayer(player, dt) {
  if (!player.onPitch || player.sentOff) return;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = clamp(player.x, -2.5, PITCH.length + 2.5);
  player.y = clamp(player.y, -2.5, PITCH.width + 2.5);
  if (player.tackleCooldown > 0) player.tackleCooldown -= dt;
  if (player.kickCooldown > 0) player.kickCooldown -= dt;
  if (player.slide > 0) player.slide -= dt;
  if (player.diveTimer > 0) {
    player.diveTimer -= dt;
    player.dive = clamp(player.dive + dt * 5.5, 0, 1);
  } else if (player.dive > 0) {
    player.dive = clamp(player.dive - dt * 3.2, 0, 1);
  }
  if (player.diveCooldown > 0) player.diveCooldown -= dt;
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
  const ahead = 0.72 + speed * 0.055;
  const tx = owner.x + Math.cos(owner.face) * ahead;
  const ty = owner.y + Math.sin(owner.face) * ahead;
  match.ball.x += (tx - match.ball.x) * clamp(dt * 16, 0, 1);
  match.ball.y += (ty - match.ball.y) * clamp(dt * 16, 0, 1);
  match.ball.z = 0;
  match.ball.spin += speed * dt * 2;
}

export function kickPass(match, from, targetX, targetY, speed, loft) {
  const dx = targetX - match.ball.x;
  const dy = targetY - match.ball.y;
  const d = Math.max(Math.hypot(dx, dy), 0.1);
  const sp = speed || PHYSICS.passSpeed;
  releaseBall(match, (dx / d) * sp, (dy / d) * sp, loft || 0, 0);
  match.ball.lastTouchTeam = from.team;
  match.ball.lastTouchPlayer = from.id;
  match.ball.passFrom = from.id;
  match.ball.shotBy = null;
  match.stats[from.team].passes += 1;
  from.kickCooldown = 0.35;
}

export function kickShot(match, from, aimX, aimY, power, curve) {
  const dx = aimX - match.ball.x;
  const dy = aimY - match.ball.y;
  const d = Math.max(Math.hypot(dx, dy), 0.1);
  const sp = PHYSICS.shotSpeed * (0.55 + clamp(power, 0, 1) * 0.6);
  const loft = clamp(power, 0, 1) * 4.6;
  releaseBall(match, (dx / d) * sp, (dy / d) * sp, loft, curve || 0);
  match.ball.lastTouchTeam = from.team;
  match.ball.lastTouchPlayer = from.id;
  match.ball.shotBy = from.id;
  match.ball.shotPower = clamp(power, 0, 1);
  match.ball.passTarget = null;
  match.stats[from.team].shots += 1;
  from.kickCooldown = 0.5;
}

// Predict where a charged shot will travel, for the on-screen preview dots.
// Mirrors stepBall's curve and friction so the preview tells the truth.
export function previewShotPath(match, from, aimX, aimY, power, curve) {
  const pts = [];
  let x = match.ball.x;
  let y = match.ball.y;
  const dx = aimX - x;
  const dy = aimY - y;
  const d = Math.max(Math.hypot(dx, dy), 0.1);
  const sp = PHYSICS.shotSpeed * (0.55 + clamp(power, 0, 1) * 0.6);
  let vx = (dx / d) * sp;
  let vy = (dy / d) * sp;
  const friction = match.rain ? PHYSICS.wetFriction : PHYSICS.ballFriction;
  const dt = 1 / 30;
  for (let i = 0; i < 42; i++) {
    const bend = (curve || 0) * 7.5;
    const spNow = Math.hypot(vx, vy) || 1;
    vx += (-vy / spNow) * bend * dt * spNow * 0.12;
    vy += (vx / spNow) * bend * dt * spNow * 0.12;
    const drag = Math.pow(friction, dt * 2.2);
    vx *= drag;
    vy *= drag;
    x += vx * dt;
    y += vy * dt;
    if (i % 3 === 0) pts.push({ x, y });
    if (x < -2 || x > PITCH.length + 2 || y < -2 || y > PITCH.width + 2) break;
  }
  return pts;
}

function keeperSaveCheck(match, keeper, audio) {
  const ball = match.ball;
  if (ball.owner !== null || ball.shotBy === null) return false;
  const shooter = playerById(match, ball.shotBy);
  if (!shooter || shooter.team === keeper.team) return false;
  const gx = match.attackDir[keeper.team] > 0 ? 0 : PITCH.length;
  const towardGoal = gx === 0 ? ball.vx < -2 : ball.vx > 2;
  if (!towardGoal) return false;
  const reach = PHYSICS.keeperReach + keeper.dive * (PHYSICS.keeperDiveReach - PHYSICS.keeperReach);
  const d = dist(ball.x, ball.y, keeper.x, keeper.y + keeper.diveDirY * keeper.dive * 1.4);
  const heightOk = ball.z < 2.6 + keeper.dive * 0.7;
  if (d < reach && heightOk) {
    match.stats[keeper.team].saves += 1;
    match.stats[shooter.team].onTarget += 1;
    const power = ball.shotPower || 0.5;
    if (power < 0.55 && keeper.dive < 0.5) {
      giveBall(match, keeper);
      return "catch";
    }
    // Parry: punch the ball wide of the goal, away from the danger zone.
    const awayY = ball.y < PITCH.width / 2 ? -1 : 1;
    releaseBall(match, (gx === 0 ? 9 : -9), awayY * (6 + power * 5), 2.2, 0);
    ball.shotBy = null;
    ball.lastTouchTeam = keeper.team;
    ball.lastTouchPlayer = keeper.id;
    if (audio) audio.save();
    return "parry";
  }
  return false;
}

export function stepBall(match, dt, audio) {
  const ball = match.ball;
  if (ball.owner !== null) {
    dribbleBall(match, dt);
    return;
  }
  // Curve: spin bends the flight sideways, stronger at higher speed.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 1 && ball.curve !== 0) {
    const bend = ball.curve * 7.5;
    const nx = -ball.vy / speed;
    const ny = ball.vx / speed;
    ball.vx += nx * bend * dt * speed * 0.12;
    ball.vy += ny * bend * dt * speed * 0.12;
  }
  const friction = match.rain ? PHYSICS.wetFriction : PHYSICS.ballFriction;
  if (ball.z <= 0.01) {
    const drag = Math.pow(friction, dt * 2.2);
    ball.vx *= drag;
    ball.vy *= drag;
  }
  ball.vz -= 14 * dt;
  ball.z += ball.vz * dt;
  if (ball.z < 0) {
    ball.z = 0;
    ball.vz = Math.abs(ball.vz) > 1.2 ? -ball.vz * 0.45 : 0;
    if (audio && Math.abs(ball.vz) > 0.5) audio.bounce();
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += speed * dt * 3;

  // Goalposts: bounce off the woodwork.
  for (const gx of [0, PITCH.length]) {
    for (const py of [PITCH.width / 2 - PITCH.goalWidth / 2, PITCH.width / 2 + PITCH.goalWidth / 2]) {
      const d = dist(ball.x, ball.y, gx, py);
      if (d < 0.32 && ball.z < 2.6) {
        ball.vx = -ball.vx * 0.62;
        ball.vy = ball.vy * 0.62 + (ball.y < py ? -1.5 : 1.5);
        ball.x += ball.vx * dt * 2;
        if (audio) audio.post();
      }
    }
  }

  // Keepers first: a save beats a collection.
  for (const team of [0, 1]) {
    const keeper = keeperOf(match, team);
    if (keeper && keeperSaveCheck(match, keeper, audio)) return;
  }

  // Collections: nearest eligible player takes a loose ball.
  let best = null;
  let bestD = Infinity;
  for (const p of match.players) {
    if (!p.onPitch || p.sentOff || p.kickCooldown > 0) continue;
    const d = dist(ball.x, ball.y, p.x, p.y);
    const reach = p.role === "GK" ? PHYSICS.keeperReach : PHYSICS.controlRadius;
    if (d < reach && ball.z < 1.9 && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (best) {
    const wasShot = ball.shotBy !== null;
    const shooter = wasShot ? playerById(match, ball.shotBy) : null;
    if (wasShot && shooter && shooter.team !== best.team) match.stats[shooter.team].onTarget += 1;
    if (best.role === "GK" && speed > 15) {
      // Too hot to hold: spill it a short way out.
      releaseBall(match, ball.vx * 0.25, ball.vy * 0.25 + (ball.y < PITCH.width / 2 ? -3 : 3), 1, 0);
      ball.shotBy = null;
      ball.lastTouchTeam = best.team;
      ball.lastTouchPlayer = best.id;
      match.stats[best.team].saves += 1;
      return;
    }
    giveBall(match, best);
    if (audio) audio.touch();
  }
}

export function ballCrossedGoalLine(match) {
  const ball = match.ball;
  const inMouth = Math.abs(ball.y - PITCH.width / 2) < PITCH.goalWidth / 2 && ball.z < 2.44;
  if (!inMouth) return null;
  if (ball.x < 0) return 1; // crossed the left line
  if (ball.x > PITCH.length) return 2; // crossed the right line
  return null;
}

export function ballOutOfBounds(match) {
  const ball = match.ball;
  if (ball.y < 0 || ball.y > PITCH.width) return "throwin";
  if (ball.x < -PITCH.goalDepth - 1 || ball.x > PITCH.length + PITCH.goalDepth + 1) return "goalline";
  if ((ball.x < 0 || ball.x > PITCH.length) && Math.abs(ball.y - PITCH.width / 2) >= PITCH.goalWidth / 2) return "goalline";
  return null;
}

export function attemptTackle(match, tackler, audio, onFoul) {
  if (tackler.tackleCooldown > 0 || tackler.sentOff) return false;
  tackler.tackleCooldown = 0.9;
  tackler.slide = 0.35;
  const owner = ballOwner(match);
  if (!owner || owner.team === tackler.team) return false;
  const d = dist(tackler.x, tackler.y, owner.x, owner.y);
  if (d > PHYSICS.tackleReach + 0.4) return false;
  const rng = match.rng;
  const fromBehind = Math.cos(owner.face) * (tackler.x - owner.x) + Math.sin(owner.face) * (tackler.y - owner.y) < -0.3;
  const cleanChance = 0.62 + tackler.skill * 0.2 - (fromBehind ? 0.25 : 0) - Math.hypot(owner.vx, owner.vy) * 0.015;
  const roll = rng ? rng.next() : Math.random();
  if (roll < cleanChance) {
    giveBall(match, tackler);
    tackler.face = owner.face;
    if (audio) audio.tackle();
    return true;
  }
  if (onFoul) onFoul(tackler, owner, fromBehind);
  return false;
}
