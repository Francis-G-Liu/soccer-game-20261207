// physics.js — ball flight, dribbling, passing, shooting, headers, tackling and stamina.
import { PITCH, BALL_R, clamp, dist } from "./config.js";
import { attacksRight, playerById, nearestPlayer, pushEvent, adjustRating } from "./state.js";
import { isOffsidePosition, callOffside, awardFoul, decideOutOfBounds, defendingTeamOfGoal, inPenaltyBox } from "./rules.js";
import { goalXFor } from "./ai.js";
import { pushCommentary, exciteCrowd } from "./commentary.js";
import { adaptivePress, tacticOf } from "./tactics.js";

export function integratePlayers(state, dt) {
  for (const p of state.players) {
    if (!p.onPitch || p.sentOff) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = clamp(p.x, -40, PITCH.w + 40);
    p.y = clamp(p.y, 10, PITCH.h - 10);
    if (p.tackleCd > 0) p.tackleCd -= dt;
    const speed = Math.hypot(p.vx, p.vy);
    const effort = speed / p.baseSpeed;
    if (effort > 0.82) p.stamina = clamp(p.stamina - dt * 0.022 * effort, 0.12, 1);
    else p.stamina = clamp(p.stamina + dt * 0.006, 0.12, 1);
    if (p.dive > 0) p.dive -= dt;
    // Run-cycle phase drives the leg bob and lean in the renderer.
    p.runPhase += speed * dt * 0.055;
    if (p.celebrate > 0) p.celebrate -= dt;
  }
  // Gentle separation so players do not stack.
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i], b = state.players[j];
      if (!a.onPitch || !b.onPitch || a.sentOff || b.sentOff) continue;
      const d = dist(a.x, a.y, b.x, b.y);
      if (d > 0.1 && d < 20) {
        const push = (20 - d) * 0.4;
        const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
        a.x -= ux * push * 0.5; a.y -= uy * push * 0.5;
        b.x += ux * push * 0.5; b.y += uy * push * 0.5;
      }
    }
  }
}

export function dribbleBall(state) {
  const b = state.ball;
  if (b.owner === null) return;
  const owner = playerById(state, b.owner);
  if (!owner) { b.owner = null; return; }
  const ahead = 17;
  b.x = clamp(owner.x + Math.cos(owner.face) * ahead, 6, PITCH.w - 6);
  b.y = clamp(owner.y + Math.sin(owner.face) * ahead, 6, PITCH.h - 6);
  b.z = 0; b.vz = 0;
  b.vx = owner.vx; b.vy = owner.vy;
  b.lastTouch = owner.team;
  b.rot += Math.hypot(owner.vx, owner.vy) * 0.004;
  state.ballTrail.length = 0;
}

export function stepBall(state, dt, sound, onGoal) {
  const b = state.ball;
  if (b.owner !== null) { dribbleBall(state); return; }
  const rain = state.settings.weather === "rain";
  const friction = rain ? 0.55 : 0.9;
  b.vx -= b.vx * friction * dt;
  b.vy -= b.vy * friction * dt;
  if (b.curve) {
    const sp = Math.hypot(b.vx, b.vy) || 1;
    b.vx += (-b.vy / sp) * b.curve * dt * 220;
    b.vy += (b.vx / sp) * b.curve * dt * 220;
    b.curve *= 0.985;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.rot += Math.hypot(b.vx, b.vy) * dt * 0.03;
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * dt;
    b.vz -= 520 * dt;
    if (b.z <= 0) { b.z = 0; b.vz = Math.abs(b.vz) > 90 ? -b.vz * 0.35 : 0; b.header = false; }
  }
  // A fading trail sells the speed of a struck shot.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 430) {
    state.ballTrail.push({ x: b.x, y: b.y - b.z * 0.55, life: 0.22 });
    if (state.ballTrail.length > 16) state.ballTrail.shift();
  }
  for (const t of state.ballTrail) t.life -= dt;
  state.ballTrail = state.ballTrail.filter((t) => t.life > 0);
  checkPosts(state, sound);
  if (checkGoal(state, onGoal)) return;
  if (state.phase === "play" || state.phase === "setpiece") {
    if (decideOutOfBounds(state)) return;
  }
  tryGainPossession(state, sound);
}

function checkPosts(state, sound) {
  const b = state.ball;
  const posts = [
    { x: 0, y: PITCH.goalY0 }, { x: 0, y: PITCH.goalY1 },
    { x: PITCH.w, y: PITCH.goalY0 }, { x: PITCH.w, y: PITCH.goalY1 },
  ];
  for (const post of posts) {
    if (dist(b.x, b.y, post.x, post.y) < BALL_R + 4 && b.z < 26) {
      b.vx = -b.vx * 0.62;
      b.x += b.vx * 0.02;
      if (sound) sound.post();
      pushEvent(state, "Off the post! So close.");
      pushCommentary(state, "post");
      exciteCrowd(state, 0.3);
      state.testFlags.post = true;
    }
  }
}

function checkGoal(state, onGoal) {
  const b = state.ball;
  const inMouth = b.y > PITCH.goalY0 + 3 && b.y < PITCH.goalY1 - 3 && b.z < 30;
  if (!inMouth) return false;
  // The scoring team is the one attacking that goal this half (sides switch at half time).
  if (b.x < -6) { onGoal(1 - defendingTeamOfGoal(state, "left")); return true; }
  if (b.x > PITCH.w + 6) { onGoal(1 - defendingTeamOfGoal(state, "right")); return true; }
  return false;
}

function notePossessionChange(state, newTeam) {
  // Losing the ball triggers a short counter-press: the side that just lost
  // possession hunts in numbers for a few seconds to win it straight back.
  if (state.lastOwnerTeam !== -1 && state.lastOwnerTeam !== newTeam) {
    state.counterPress = { team: state.lastOwnerTeam, t: 2.8 };
    state.testFlags.counterPress = true;
  }
  state.lastOwnerTeam = newTeam;
}

function tryGainPossession(state, sound) {
  const b = state.ball;
  const speed = Math.hypot(b.vx, b.vy);
  for (const p of state.players) {
    if (!p.onPitch || p.sentOff) continue;
    const reach = p.role === "GK" ? 28 * (p.team === 1 ? state.diff.gkReach : 1.0) : 18;
    if (dist(p.x, p.y, b.x, b.y) > reach) continue;
    if (b.shotBy !== null && b.shotBy !== p.team && p.role === "GK" && b.z < 34) {
      // A rising, well-placed shot can beat the keeper even inside his reach.
      if (b.z > 20 && speed > 620 && state.rng() < 0.22) return;
      // Save: central shots are caught; stretched saves parry wide of goal.
      const lateral = Math.abs(b.y - p.y);
      adjustRating(state, p, 0.5);
      pushCommentary(state, "save");
      exciteCrowd(state, 0.25);
      if ((speed > 760 || lateral > 9) && state.rng() < 0.55) {
        const wide = b.y >= PITCH.h / 2 ? 1 : -1;
        b.vx = -b.vx * 0.22; b.vy = wide * (210 + state.rng() * 170); b.shotBy = null;
        pushEvent(state, "Parried away by the keeper!");
        state.testFlags.save = true;
        return;
      }
      b.owner = p.id; b.shotBy = null; b.passTarget = null;
      notePossessionChange(state, p.team);
      pushEvent(state, "Saved! The keeper holds it.");
      state.testFlags.save = true;
      return;
    }
    // Aerial balls are headed: attackers nod crosses goalward, defenders clear.
    if (b.z > 15 && speed < 560 && !b.header && p.role !== "GK") {
      const attacking = attacksRight(state, p.team) ? b.x > PITCH.w * 0.55 : b.x < PITCH.w * 0.45;
      if (attacking && state.rng() < 0.75) { headBall(state, p, sound); return; }
      if (!attacking && state.rng() < 0.5) { headClearance(state, p, sound); return; }
    }
    if (speed > 430 && b.z > 16) continue;
    if (b.offsideCheck && b.passTarget === p.id) {
      if (b.offsideCheck.offside) { callOffside(state, p, sound); return; }
    }
    b.owner = p.id;
    b.passTarget = null;
    b.offsideCheck = null;
    b.shotBy = null;
    b.lastTouch = p.team;
    notePossessionChange(state, p.team);
    // Turn upfield on gaining the ball so a defender never dribbles into his own net.
    p.face = attacksRight(state, p.team) ? 0 : Math.PI;
    if (p.team === 0) state.controlled = p.id;
    return;
  }
}

// A header at goal: power comes from the cross, placement from the jump timing.
export function headBall(state, player, sound) {
  const b = state.ball;
  const gx = goalXFor(state, player.team);
  const aim = (state.rng() - 0.5) * 0.9;
  const ty = clamp(PITCH.h / 2 + aim * 80, PITCH.goalY0 + 6, PITCH.goalY1 - 6);
  const ang = Math.atan2(ty - player.y, gx - player.x);
  const speed = 400 + state.rng() * 160;
  b.owner = null;
  b.x = player.x + Math.cos(ang) * 14;
  b.y = player.y + Math.sin(ang) * 14;
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.z = Math.max(12, b.z);
  b.vz = 40;
  b.header = true;
  b.shotBy = player.team;
  b.passTarget = null;
  b.offsideCheck = null;
  b.lastTouch = player.team;
  state.lastShooter = player.id;
  state.stats.shots[player.team] += 1;
  state.stats.target[player.team] += 1;
  adjustRating(state, player, 0.2);
  pushEvent(state, `${state.teams[player.team].name} #${player.num} heads at goal!`);
  pushCommentary(state, "header");
  exciteCrowd(state, 0.2);
  state.testFlags.header = true;
  if (sound) sound.kick(0.5);
}

function headClearance(state, player, sound) {
  const b = state.ball;
  const dir = attacksRight(state, player.team) ? 1 : -1;
  b.owner = null;
  b.vx = dir * (300 + state.rng() * 140);
  b.vy = (player.y < PITCH.h / 2 ? -1 : 1) * (120 + state.rng() * 120);
  b.z = Math.max(10, b.z);
  b.vz = 90;
  b.header = true;
  b.shotBy = null;
  b.lastTouch = player.team;
  pushEvent(state, `Headed clear by ${state.teams[player.team].name} #${player.num}.`);
  if (sound) sound.kick(0.35);
}

// Directional passing: the aim direction (movement keys or facing) weights
// which teammate receives, so shaping a move beats spamming the pass button.
// Receivers standing offside are heavily penalised — smart sides stay onside.
export function bestPassTarget(state, from, through = false, aimDir = null) {
  const dir = attacksRight(state, from.team) ? 1 : -1;
  let best = null, bestScore = -Infinity;
  const aimMag = aimDir ? Math.hypot(aimDir.x, aimDir.y) : 0;
  for (const p of state.players) {
    if (p.team !== from.team || p.id === from.id || !p.onPitch || p.sentOff || p.role === "GK") continue;
    const dx = (p.x - from.x) * dir;
    const d = dist(from.x, from.y, p.x, p.y);
    if (d < 30) continue;
    const openness = nearestOpponentDist(state, p);
    const forwardWeight = (through ? 1.1 : 0.45) + (from.team === 1 ? 0.4 : 0);
    let score = openness * 1.25 + dx * forwardWeight - d * 0.18;
    if (through && dx < 40) score -= 220;
    if (aimMag > 0.25) {
      const align = ((p.x - from.x) * aimDir.x + (p.y - from.y) * aimDir.y) / (d * aimMag);
      score += align * 150;
    }
    if (isOffsidePosition(state, p)) score -= 170;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

function nearestOpponentDist(state, p) {
  let bd = 999;
  for (const o of state.players) {
    if (o.team === p.team || !o.onPitch || o.sentOff) continue;
    bd = Math.min(bd, dist(o.x, o.y, p.x, p.y));
  }
  return bd;
}

export function kickPass(state, from, target, sound, through = false) {
  const b = state.ball;
  const dir = attacksRight(state, from.team) ? 1 : -1;
  const lead = through ? 0.55 : 0.22;
  const tx = target.x + (through ? dir * 95 : target.vx * lead);
  const ty = target.y + target.vy * lead;
  const d = Math.max(40, dist(from.x, from.y, tx, ty));
  const aiBoost = from.team === 1 ? 0.92 + state.diff.press * 0.22 : 1;
  const speed = clamp(d * 2.4 * aiBoost, 240, (through ? 560 : 470) * aiBoost);
  const ang = Math.atan2(ty - from.y, tx - from.x);
  b.owner = null;
  b.x = from.x + Math.cos(ang) * 16;
  b.y = from.y + Math.sin(ang) * 16;
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.z = through ? 4 : 0;
  b.vz = through ? 55 : 0;
  b.header = false;
  b.passTarget = target.id;
  b.shotBy = null;
  b.lastPasser = from.id;
  b.lastTouch = from.team;
  b.offsideCheck = { receiver: target.id, offside: isOffsidePosition(state, target) };
  from.face = ang;
  if (from.team === 0) state.tutorialEvents.pass = true;
  if (sound) sound.kick(0.35);
  pushEvent(state, through ? `${state.teams[from.team].name} slide a through ball…` : `${state.teams[from.team].name} keep the ball moving.`);
}

export function shootBall(state, from, power, aimOffset, curve, sound) {
  const b = state.ball;
  const gx = goalXFor(state, from.team);
  const err = from.team === 1 ? (state.rng() - 0.5) * state.diff.shotErr * 2 : 0;
  const ty = clamp(PITCH.h / 2 + aimOffset * 95 + err, PITCH.goalY0 - 46, PITCH.goalY1 + 46);
  const ang = Math.atan2(ty - from.y, gx - from.x);
  const speed = 430 + power * 520;
  b.owner = null;
  b.x = from.x + Math.cos(ang) * 17;
  b.y = from.y + Math.sin(ang) * 17;
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.z = 2;
  b.vz = 60 + power * 190;
  b.curve = clamp(curve, -1, 1) * (0.4 + power * 0.6);
  b.shotBy = from.team;
  b.header = false;
  b.passTarget = null;
  b.offsideCheck = null;
  b.lastTouch = from.team;
  state.lastShooter = from.id;
  // The defending keeper reads the shot with an error that grows for corner-bound strikes.
  const keeper = state.players.find((p) => p.team !== from.team && p.role === "GK");
  if (keeper) {
    const cornerFactor = Math.abs(aimOffset) * 46;
    const baseErr = from.team === 0 ? 52 : 52 * (1.35 - state.diff.gkReach);
    keeper.predErr = (state.rng() - 0.5) * 2 * (baseErr + cornerFactor);
  }
  state.stats.shots[from.team] += 1;
  const onTarget = ty > PITCH.goalY0 && ty < PITCH.goalY1;
  if (onTarget) state.stats.target[from.team] += 1;
  state.momentum = clamp(state.momentum + (from.team === 0 ? 0.22 : -0.22), -1, 1);
  if (from.team === 0) state.tutorialEvents.shot = true;
  const distGoal = Math.abs(gx - from.x);
  if (distGoal < 330) { pushCommentary(state, "chance", state.teams[from.team].name); exciteCrowd(state, 0.18); }
  from.face = ang;
  if (sound) sound.kick(0.4 + power * 0.6);
  pushEvent(state, `${state.teams[from.team].name} shoot!`);
}

export function attemptTackle(state, defender, sound) {
  const b = state.ball;
  if (b.owner === null) return false;
  const carrier = playerById(state, b.owner);
  if (!carrier || carrier.team === defender.team) return false;
  const d = dist(defender.x, defender.y, carrier.x, carrier.y);
  if (d > 34 || (defender.tackleCd || 0) > 0) return false;
  defender.tackleCd = 0.55;
  const behind = Math.cos(carrier.face) * (defender.x - carrier.x) + Math.sin(carrier.face) * (defender.y - carrier.y) < -6;
  const skill = defender.team === 1 ? state.diff.tackle : 0.52;
  const success = state.rng() < skill * (behind ? 0.62 : 1) * (0.55 + defender.stamina * 0.45);
  const foulChance = behind ? 0.42 : 0.13;
  if (!success && state.rng() < foulChance) {
    // Advantage rule: if the fouled side keeps a promising attack alive,
    // the referee waves play on instead of stopping the move.
    const inBox = inPenaltyBox(state, carrier.x, carrier.y, defender.team);
    const support = state.players.some((p) => p.team === carrier.team && p.id !== carrier.id && p.onPitch && !p.sentOff && dist(p.x, p.y, b.x, b.y) < 85);
    if (!inBox && support && state.rng() < 0.72) {
      state.stats.fouls[defender.team] += 1;
      adjustRating(state, defender, -0.15);
      const mate = nearestPlayer(state, carrier.team, b.x + (attacksRight(state, carrier.team) ? 60 : -60), b.y, true);
      b.owner = null;
      if (mate) {
        const ang = Math.atan2(mate.y - b.y, mate.x - b.x);
        b.vx = Math.cos(ang) * 300; b.vy = Math.sin(ang) * 300;
        b.passTarget = mate.id; b.lastPasser = carrier.id;
      }
      state.advantageT = 2;
      pushEvent(state, "Advantage played — the attack rolls on!");
      pushCommentary(state, "advantage");
      state.testFlags.advantage = true;
      if (sound) sound.whistle(1);
      return true;
    }
    awardFoul(state, defender, carrier, sound);
    return true;
  }
  if (success) {
    b.owner = defender.id;
    b.lastTouch = defender.team;
    notePossessionChange(state, defender.team);
    carrier.vx *= 0.4; carrier.vy *= 0.4;
    adjustRating(state, defender, 0.15);
    if (defender.team === 0) { state.controlled = defender.id; state.tutorialEvents.tackle = true; }
    pushEvent(state, `Clean tackle by ${state.teams[defender.team].name} #${defender.num}!`);
    state.testFlags.tackle = true;
    if (sound) sound.kick(0.25);
    return true;
  }
  pushEvent(state, `${state.teams[defender.team].name} #${defender.num} lunges and misses.`);
  return true;
}

export function aiDecide(state, dt, sound) {
  const b = state.ball;
  if (b.owner === null) return;
  const carrier = playerById(state, b.owner);
  if (!carrier || carrier.team !== 1) return;
  carrier.react -= dt;
  if (carrier.react > 0) return;
  carrier.react = state.diff.reaction + state.rng() * 0.2;
  const gx = goalXFor(state, 1);
  const distGoal = Math.abs(gx - carrier.x);
  const pressure = nearestOpponentDist(state, carrier);
  const tempo = tacticOf(state, 1).tempo;
  carrier.shotCooldown = Math.max(0, (carrier.shotCooldown || 0) - 0.3);
  if (distGoal < 195 || (distGoal < 325 && carrier.shotCooldown <= 0 && state.rng() < 0.42 * tempo)) {
    carrier.shotCooldown = 3;
    shootBall(state, carrier, 0.42 + state.rng() * 0.5, (state.rng() - 0.5) * 1.5, (state.rng() - 0.5) * 0.8, sound);
    return;
  }
  if (pressure < 100 || (state.rng() < 0.22 && distGoal > 380)) {
    const through = state.rng() < 0.4;
    const target = bestPassTarget(state, carrier, through);
    if (target) kickPass(state, carrier, target, sound, through);
  }
}

export function aiTackles(state, dt, sound) {
  const b = state.ball;
  if (b.owner === null) return;
  const carrier = playerById(state, b.owner);
  if (!carrier) return;
  const defendingTeam = 1 - carrier.team;
  for (const p of state.players) {
    if (p.team !== defendingTeam || !p.onPitch || p.sentOff) continue;
    if (p.team === 0 && p.id === state.controlled) continue; // the human tackles for themselves
    const range = p.role === "GK" ? 36 : 30;
    const rate = dt * 2.4 * adaptivePress(state, defendingTeam);
    if (dist(p.x, p.y, carrier.x, carrier.y) < range && state.rng() < rate) {
      attemptTackle(state, p, sound);
      return;
    }
  }
}
