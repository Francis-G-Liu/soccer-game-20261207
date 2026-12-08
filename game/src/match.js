// match.js — match flow: halves, stoppage time, golden goal, shootout, goals and replay.
import { PITCH, clamp } from "./config.js";
import { playerById, nearestPlayer, resetKickoff, snapshotPlayers, pushEvent, showBanner, attacksRight } from "./state.js";
import { updateAI, moveToward } from "./ai.js";
import { integratePlayers, stepBall, kickPass, shootBall, bestPassTarget, attemptTackle, aiDecide, aiTackles, dribbleBall } from "./physics.js";
import { makeSubstitution } from "./rules.js";

export function stepMatch(state, input, dt, sound, hooks) {
  if (state.bannerT > 0) state.bannerT -= dt;
  state.momentum *= 0.998;
  updateParticles(state, dt);
  switch (state.phase) {
    case "kickoff": return stepKickoff(state, input, dt, sound);
    case "play": return stepPlay(state, input, dt, sound, hooks);
    case "setpiece": return stepSetPiece(state, input, dt, sound);
    case "goal": return stepGoal(state, input, dt, sound);
    case "replay": return stepReplay(state, input, dt, sound);
    case "shootout": return stepShootout(state, input, dt, sound, hooks);
    case "halftime": case "fulltime": return;
    default: return;
  }
}

function advanceClock(state, dt) {
  const rate = 45 / state.settings.halfSeconds;
  state.clockMin += dt * rate;
  if (state.ball.owner !== null) {
    const owner = playerById(state, state.ball.owner);
    if (owner) state.stats.poss[owner.team] += dt;
  }
}

function clockExpired(state) {
  return state.clockMin >= 45 + state.stoppage;
}

function stepKickoff(state, input, dt, sound) {
  state.phaseT += dt;
  updateAI(state, dt, state.controlled);
  integratePlayers(state, dt);
  dribbleBall(state);
  const owner = playerById(state, state.ball.owner);
  const ready = state.phaseT > 0.7;
  if (owner && owner.team === 0 && ready && (input.pass || input.through || state.phaseT > 4)) {
    state.phase = "play";
    const target = bestPassTarget(state, owner, false);
    if (target) kickPass(state, owner, target, sound, false);
    if (sound) sound.whistle(1);
  } else if (owner && owner.team === 1 && ready) {
    state.phase = "play";
    const target = bestPassTarget(state, owner, false);
    if (target) kickPass(state, owner, target, sound, false);
    if (sound) sound.whistle(1);
  }
}

function stepPlay(state, input, dt, sound, hooks) {
  advanceClock(state, dt);
  recordReplayFrame(state);
  handlePlayerControl(state, input, dt, sound);
  updateAI(state, dt, state.controlled);
  aiDecide(state, dt, sound);
  aiTackles(state, dt, sound);
  integratePlayers(state, dt);
  stepBall(state, dt, sound, (team) => onGoal(state, team, sound, hooks));
  if (state.phase !== "play") return;
  if (input.sub) makeSubstitution(state, 0, sound);
  if (clockExpired(state)) endPeriod(state, sound, hooks);
}

function handlePlayerControl(state, input, dt, sound) {
  const b = state.ball;
  const owner = b.owner !== null ? playerById(state, b.owner) : null;
  if (owner && owner.team === 0) state.controlled = owner.id;
  if (!owner || owner.team !== 0) {
    const near = nearestPlayer(state, 0, b.x, b.y, true);
    if (near && (!owner || owner.team === 1)) state.controlled = near.id;
  }
  const me = playerById(state, state.controlled);
  if (!me || !me.onPitch) return;
  const { axis } = input;
  const moving = Math.hypot(axis.x, axis.y) > 0.12;
  if (moving) {
    const sprintFactor = input.sprint && me.stamina > 0.15 ? 1.38 : 1;
    const speed = me.baseSpeed * (0.62 + 0.38 * me.stamina) * sprintFactor;
    me.vx = axis.x * speed;
    me.vy = axis.y * speed;
    me.face = Math.atan2(axis.y, axis.x);
    if (input.sprint) me.stamina = clamp(me.stamina - dt * 0.05, 0.12, 1);
  } else { me.vx *= 0.75; me.vy *= 0.75; }

  const iHaveBall = owner && owner.id === me.id;
  if (iHaveBall) {
    if (input.pass) {
      const target = bestPassTarget(state, me, false);
      if (target) kickPass(state, me, target, sound, false);
    } else if (input.through) {
      const target = bestPassTarget(state, me, true);
      if (target) kickPass(state, me, target, sound, true);
    }
    if (input.shootHeld) {
      state.charging = true;
      state.charge = clamp(state.charge + dt * 1.7, 0, 1);
      state.aimY = clamp(state.aimY + axis.y * dt * 2.4, -1, 1);
    }
    if (input.shootReleased && state.charging) {
      const curve = axis.x * (attacksRight(state, 0) ? 1 : -1);
      shootBall(state, me, Math.max(0.18, state.charge), state.aimY, curve, sound);
      state.charging = false; state.charge = 0; state.aimY = 0;
    }
  } else {
    state.charging = false; state.charge = 0;
    if (input.tackle) {
      if (owner && owner.team === 1) attemptTackle(state, me, sound);
      else {
        const near = nearestPlayer(state, 0, b.x, b.y, true);
        if (near) state.controlled = near.id;
      }
    }
  }
}

function stepSetPiece(state, input, dt, sound) {
  state.phaseT += dt;
  advanceClock(state, dt);
  updateAI(state, dt, state.controlled);
  integratePlayers(state, dt);
  const sp = state.setpiece;
  if (!sp) { state.phase = "play"; return; }
  const taker = sp.kind === "goalkick"
    ? state.players.find((p) => p.team === sp.team && p.role === "GK")
    : nearestPlayer(state, sp.team, sp.x, sp.y, true);
  if (taker) {
    taker.x = sp.x - (attacksRight(state, sp.team) ? 15 : -15);
    taker.y = sp.y;
    taker.vx = 0; taker.vy = 0;
    taker.face = attacksRight(state, sp.team) ? 0 : Math.PI;
  }
  state.ball.x = sp.x; state.ball.y = sp.y;
  const aiTakes = sp.team === 1 && state.phaseT > 1.4;
  const playerTakes = sp.team === 0 && (input.pass || input.through || input.shootReleased || state.phaseT > 9);
  if (!aiTakes && !playerTakes) return;
  state.phase = "play";
  state.setpiece = null;
  if (!taker) return;
  state.ball.owner = taker.id;
  if (sp.kind === "penalty") {
    const aim = sp.team === 0 ? input.axis.y : (state.rng() - 0.5) * 1.4;
    shootBall(state, taker, 0.72, aim, 0, sound);
    state.testFlags.penaltyTaken = true;
  } else if (sp.kind === "corner") {
    const target = state.players.filter((p) => p.team === sp.team && p.role === "ST")[0];
    if (target) { target.x = attacksRight(state, sp.team) ? PITCH.w - 90 : 90; target.y = PITCH.h / 2; kickPass(state, taker, target, sound, false); }
  } else if (sp.kind === "freekick" && input.shootReleased && sp.team === 0) {
    shootBall(state, taker, 0.65, input.axis.y, input.axis.x * 0.6, sound);
  } else {
    const target = bestPassTarget(state, taker, sp.kind === "goalkick");
    if (target) kickPass(state, taker, target, sound, sp.kind === "goalkick");
  }
  if (sound) sound.whistle(1);
}

export function onGoal(state, team, sound, hooks) {
  state.score[team] += 1;
  (state.goalLog = state.goalLog || []).push({ team, shotBy: state.ball.shotBy, owner: state.ball.owner, lastTouch: state.ball.lastTouch });
  state.momentum = team === 0 ? 0.85 : -0.85;
  state.phase = "goal";
  state.phaseT = 0;
  state.testFlags.goal = true;
  showBanner(state, team === 0 ? "GOAL!" : "GOAL — " + state.teams[team].short, 2.2);
  pushEvent(state, `GOAL! ${state.teams[team].name} score. ${state.score[0]} – ${state.score[1]}.`);
  if (sound) { sound.goalCheer(); sound.whistle(1); }
  spawnConfetti(state, team);
  if (hooks && hooks.onGoal) hooks.onGoal(team);
}

function stepGoal(state, input, dt, sound) {
  state.phaseT += dt;
  integratePlayers(state, dt);
  if (state.phaseT > 1.5) {
    state.phase = "replay";
    state.replayIdx = Math.max(0, state.replayBuf.length - 260);
    state.phaseT = 0;
  }
}

function stepReplay(state, input, dt, sound) {
  state.phaseT += dt;
  state.replayIdx += dt * 42;
  const frame = state.replayBuf[Math.floor(state.replayIdx)];
  if (frame) applyReplayFrame(state, frame);
  if (input.skip || state.replayIdx >= state.replayBuf.length - 1 || state.phaseT > 6) {
    finishGoalSequence(state, sound);
  }
}

function finishGoalSequence(state, sound) {
  if (state.goldenGoal) { endMatch(state, sound); return; }
  snapshotPlayers(state);
  const conceding = state.score[0] > state.score[1] ? 1 : state.score[1] > state.score[0] ? 0 : state.kickoffTeam;
  resetKickoff(state, conceding);
  if (clockExpired(state)) endPeriod(state, sound, null);
}

function endPeriod(state, sound, hooks) {
  if (sound) sound.whistle(state.half === 1 ? 2 : 3);
  if (state.half === 1) {
    state.phase = "halftime";
    snapshotPlayers(state);
    showBanner(state, "HALF TIME", 2);
    pushEvent(state, `Half time: ${state.score[0]} – ${state.score[1]}. Teams switch sides.`);
    if (hooks && hooks.onHalftime) hooks.onHalftime();
    return;
  }
  if (state.score[0] === state.score[1] && !state.goldenGoal && state.settings.mode === "cup") {
    state.goldenGoal = true;
    state.clockMin = 0;
    state.stoppage = 5;
    state.half = 2;
    snapshotPlayers(state);
    resetKickoff(state, 0);
    state.phase = "play";
    showBanner(state, "GOLDEN GOAL", 2.2);
    pushEvent(state, "Level at full time — golden-goal extra time. Next goal wins!");
    state.testFlags.goldenGoal = true;
    return;
  }
  if (state.score[0] === state.score[1] && state.goldenGoal) {
    startShootout(state, sound);
    if (hooks && hooks.onShootout) hooks.onShootout();
    return;
  }
  if (state.score[0] === state.score[1] && state.settings.mode === "quick") {
    state.goldenGoal = true;
    state.clockMin = 0;
    state.stoppage = 5;
    snapshotPlayers(state);
    resetKickoff(state, 0);
    state.phase = "play";
    showBanner(state, "GOLDEN GOAL", 2.2);
    pushEvent(state, "Level at full time — golden-goal extra time. Next goal wins!");
    state.testFlags.goldenGoal = true;
    return;
  }
  endMatch(state, sound, hooks);
}

export function startSecondHalf(state, sound) {
  state.half = 2;
  state.clockMin = 0;
  state.stoppage = 1 + Math.floor(state.rng() * 3);
  snapshotPlayers(state);
  resetKickoff(state, 1);
  state.phase = "kickoff";
  showBanner(state, "2ND HALF", 1.6);
  pushEvent(state, "Second half — sides switched.");
  if (sound) sound.whistle(1);
}

export function endMatch(state, sound, hooks) {
  state.phase = "fulltime";
  const winner = state.score[0] > state.score[1] ? 0 : state.score[1] > state.score[0] ? 1 : -1;
  state.winner = winner;
  showBanner(state, winner === 0 ? "FULL TIME — YOU WIN!" : winner === 1 ? "FULL TIME" : "FULL TIME — DRAW", 3);
  pushEvent(state, winner >= 0 ? `Full time: ${state.teams[winner].name} win ${state.score[0]} – ${state.score[1]}.` : `Full time: draw ${state.score[0]} – ${state.score[1]}.`);
  if (sound) sound.whistle(3);
  if (hooks && hooks.onFulltime) hooks.onFulltime(winner);
}

export function startShootout(state, sound) {
  state.phase = "shootout";
  state.shootout = { round: 0, turn: 0, taken: [0, 0], scored: [0, 0], history: [], anim: 0, result: "", done: false };
  showBanner(state, "PENALTY SHOOTOUT", 2.2);
  pushEvent(state, "Still level — penalty shootout. Best of five.");
  state.testFlags.shootout = true;
  setupShootoutKick(state);
  if (sound) sound.whistle(1);
}

function setupShootoutKick(state) {
  const so = state.shootout;
  const team = so.turn;
  const spotX = PITCH.w - 110;
  state.ball.x = spotX; state.ball.y = PITCH.h / 2; state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.owner = null;
  const shooter = state.players.find((p) => p.team === team && p.slot === 9);
  const keeper = state.players.find((p) => p.team === 1 - team && p.role === "GK");
  if (shooter) { shooter.x = spotX - 22; shooter.y = PITCH.h / 2; shooter.face = 0; }
  if (keeper) { keeper.x = PITCH.w - 16; keeper.y = PITCH.h / 2; keeper.face = Math.PI; }
  so.anim = 0;
  so.result = team === 0 ? "Your kick: aim with W/S, hold L and release." : `${state.teams[1].name} to kick…`;
}

function stepShootout(state, input, dt, sound, hooks) {
  const so = state.shootout;
  if (!so || so.done) return;
  so.anim += dt;
  const b = state.ball;
  if (b.owner === null && Math.hypot(b.vx, b.vy) > 10) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.z = Math.max(0, b.z + (b.vz || 0) * dt); b.vz = (b.vz || 0) - 300 * dt;
    const keeper = state.players.find((p) => p.team === 1 - so.turn && p.role === "GK");
    if (keeper) keeper.y += ((so.keeperY ?? PITCH.h / 2) - keeper.y) * Math.min(1, dt * 9);
    if (b.x > PITCH.w + 8) return resolveShootoutKick(state, true, sound, hooks);
    if (keeper && Math.hypot(b.x - keeper.x, b.y - keeper.y) < 26 && b.x > PITCH.w - 60) return resolveShootoutKick(state, false, sound, hooks);
    if (b.x > PITCH.w - 4 && (b.y < PITCH.goalY0 || b.y > PITCH.goalY1)) return resolveShootoutKick(state, false, sound, hooks);
    return;
  }
  if (so.turn === 0) {
    if (input.shootHeld) { state.charging = true; state.charge = clamp(state.charge + dt * 1.6, 0, 1); state.aimY = clamp(state.aimY + input.axis.y * dt * 2.2, -1, 1); }
    if (input.shootReleased && state.charging) {
      takeShootoutKick(state, state.aimY, state.charge, sound);
      state.charging = false; state.charge = 0; state.aimY = 0;
    }
  } else if (so.anim > 1.1) {
    takeShootoutKick(state, (state.rng() - 0.5) * 1.5, 0.5 + state.rng() * 0.4, sound);
  }
}

function takeShootoutKick(state, aimY, power, sound) {
  const so = state.shootout;
  const b = state.ball;
  const ty = PITCH.h / 2 + aimY * 92;
  const ang = Math.atan2(ty - b.y, PITCH.w - b.x);
  const speed = 560 + power * 380;
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.vz = 70;
  b.shotBy = so.turn;
  const keeperGuess = [-0.8, 0, 0.8][Math.floor(state.rng() * 3)];
  so.keeperY = PITCH.h / 2 + keeperGuess * 70;
  if (sound) sound.kick(0.7);
}

function resolveShootoutKick(state, scored, sound, hooks) {
  const so = state.shootout;
  so.taken[so.turn] += 1;
  if (scored) so.scored[so.turn] += 1;
  so.history.push({ team: so.turn, scored });
  so.result = scored ? "Scored!" : "Saved / missed!";
  showBanner(state, scored ? "SCORED!" : "NO GOAL!", 1.2);
  if (sound) scored ? sound.goalCheer() : sound.whistle(1);
  const remaining = (t) => 5 - so.taken[t];
  const decided = (so.scored[0] > so.scored[1] + remaining(1)) || (so.scored[1] > so.scored[0] + remaining(0)) ||
    (so.taken[0] >= 5 && so.taken[1] >= 5 && so.scored[0] !== so.scored[1] && so.taken[0] === so.taken[1]);
  state.ball.vx = 0; state.ball.vy = 0;
  if (decided) {
    so.done = true;
    state.winner = so.scored[0] > so.scored[1] ? 0 : 1;
    state.testFlags.shootoutDone = true;
    endMatch(state, sound, hooks);
    return;
  }
  so.turn = 1 - so.turn;
  if (so.turn === 0) so.round += 1;
  setTimeout(() => {}, 0);
  setupShootoutKick(state);
}

function recordReplayFrame(state) {
  const frame = {
    ball: { x: state.ball.x, y: state.ball.y, z: state.ball.z },
    players: state.players.map((p) => ({ x: p.x, y: p.y, face: p.face })),
    score: [...state.score],
  };
  state.replayBuf.push(frame);
  if (state.replayBuf.length > 420) state.replayBuf.shift();
}

function applyReplayFrame(state, frame) {
  state.ball.x = frame.ball.x; state.ball.y = frame.ball.y; state.ball.z = frame.ball.z;
  frame.players.forEach((fp, i) => {
    const p = state.players[i];
    if (p) { p.x = fp.x; p.y = fp.y; p.face = fp.face; }
  });
}

function spawnConfetti(state, team) {
  const gx = team === 0 ? (attacksRight(state, 0) ? PITCH.w : 0) : (attacksRight(state, 1) ? PITCH.w : 0);
  for (let i = 0; i < 90; i++) {
    state.particles.push({
      x: gx + (state.rng() - 0.5) * 120, y: PITCH.h / 2 + (state.rng() - 0.5) * 160,
      vx: (state.rng() - 0.5) * 240, vy: -60 - state.rng() * 220,
      life: 1.6 + state.rng(), color: ["#ffd23f", "#2ee6a8", "#ffffff", "#ff6b35"][i % 4], size: 3 + state.rng() * 4,
    });
  }
}

function updateParticles(state, dt) {
  for (const pt of state.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 190 * dt; pt.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}
