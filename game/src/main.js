// Floodlight Final II entry point: fixed-step loop, human controls,
// attract mode and screen flow. Simulation lives in physics/ai/rules;
// this file wires them to input and rendering. The title screen runs a
// live AI-vs-AI demo behind the title, so the first frame is already a
// full-pitch attack with both goals, the scorebug and the clock in view.

import { MATCH, PITCH, clamp, dist } from "./config.js";
import { createAudio } from "./audio.js";
import { createInput } from "./input.js";
import { attemptTackle, ballCrossedGoalLine, ballOutOfBounds, ballOwner, integratePlayer, kickPass, kickShot, movePlayerToward, separatePlayers, stepBall } from "./physics.js";
import { bestPassOption, chooseSwitchTarget, thinkTeam } from "./ai.js";
import { advanceClock, afterCelebration, armOffsideWatch, checkOffsideOnCollect, handleOutOfBounds, makeSubstitution, onFoul, onGoal, resolveAdvantage, stepShootout, takeRestart } from "./rules.js";
import { createRenderer } from "./render.js";
import { makeRng, seedFromQuery, shotFromQuery } from "./rng.js";
import { stageShot } from "./shots.js";
import { createCup, createMatch, loadSettings, playerById, saveSettings, say, simulateOtherCupTies, teamPlayers } from "./state.js";

const canvas = document.getElementById("game");
const statusEl = document.getElementById("status");
const settings = loadSettings();
const audio = createAudio();
audio.setMuted(settings.muted);
const input = createInput(canvas);
const renderer = createRenderer(canvas);
renderer.resize();
window.addEventListener("resize", () => renderer.resize());

const rng = makeRng(seedFromQuery(window.location.search));
const shotMode = shotFromQuery(window.location.search);

const view = { screen: "title", settings };
let cup = settings.cup ? createCup(rng) : null;
let match = newMatch(0);

function newMatch(cupRound) {
  const m = createMatch(settings, rng, cupRound);
  m.rng = rng;
  m.cup = cup;
  m.halfSeconds = settings.halfSeconds;
  m.difficulty = settings.difficulty;
  m.night = settings.night;
  m.rain = settings.rain;
  return m;
}

function startAttract() {
  match.attract = true;
  match.phase = "play";
  match.gameMinutes = 12;
  match.score = [1, 1];
  // Nudge the demo into open play so the title frame is a live attack.
  const carrier = teamPlayers(match, 0).find((p) => p.index === 9);
  if (carrier) {
    carrier.x = 64;
    carrier.y = 26;
    match.ball.owner = carrier.id;
    match.ball.x = carrier.x + 1;
    match.ball.y = carrier.y;
    match.ball.lastTouchTeam = 0;
    match.ball.lastTouchPlayer = carrier.id;
  }
  say(match, "Live demo: Harbor City press forward under the floodlights.", 6);
}

if (shotMode) {
  view.screen = shotMode === "end" ? "fulltime" : "play";
  stageShot(match, shotMode);
  if (shotMode === "goal") renderer.burstConfetti();
  if (shotMode === "end") match.cup = cup;
  // Screenshot staging uses a fixed aim so the shot preview dots render.
  input.state.aimX = window.innerWidth * 0.92;
  input.state.aimY = window.innerHeight * 0.46;
} else {
  startAttract();
}

function startMatch() {
  audio.unlock();
  audio.whistle(1);
  match = newMatch(cup ? cup.round : 0);
  match.attract = false;
  match.phase = "restart";
  match.restartTimer = 0.9;
  view.screen = "play";
  say(match, "Kick-off! Harbor City in teal attack left to right.", 4);
  announce("Match started. Harbor City versus Ember Town.");
}

function nextMatch() {
  if (cup && cup.playerAlive && !cup.champion) {
    cup.round = Math.min(cup.round + 1, 2);
    startMatch();
    say(match, "Cup " + cup.roundNames[cup.round] + ": Harbor City face " + cup.bracket[cup.round][0].away + ".", 5);
    return;
  }
  cup = settings.cup ? createCup(rng) : null;
  startMatch();
}

function onFullTime(finished) {
  view.screen = "fulltime";
  if (cup && finished.cup === cup) {
    const playerScore = finished.shootout && finished.shootout.done
      ? [finished.shootout.kicks[0].reduce((a, b) => a + b, 0) + finished.score[0], finished.shootout.kicks[1].reduce((a, b) => a + b, 0) + finished.score[1]]
      : finished.score.slice();
    if (playerScore[0] === playerScore[1]) playerScore[0] += 1;
    simulateOtherCupTies(cup, rng, playerScore);
  }
  announce("Full time. Harbor City " + finished.score[0] + ", Ember Town " + finished.score[1] + ".");
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function humanStep(dt, keys) {
  const controlled = playerById(match, match.controlledId);
  if (!controlled || controlled.sentOff || !controlled.onPitch) {
    const replacement = chooseSwitchTarget(match, match.humanTeam);
    if (replacement) match.controlledId = replacement.id;
    return;
  }
  const owner = ballOwner(match);
  const iHaveBall = owner !== null && owner.id === controlled.id;
  if (keys.switchPressed && !iHaveBall) {
    const target = chooseSwitchTarget(match, match.humanTeam);
    if (target) match.controlledId = target.id;
  }
  if (keys.pressPressed) {
    match.pressCall = 2.4;
    say(match, "Press! Two shirts hunt the ball.", 2.2);
  }
  if (keys.subPressed) makeSubstitution(match, match.humanTeam, audio);
  if (match.pressCall > 0) match.pressCall -= dt;

  const moveLen = Math.hypot(keys.moveX, keys.moveY);
  if (moveLen > 0.05) {
    const tx = controlled.x + keys.moveX * 6;
    const ty = controlled.y + keys.moveY * 6;
    movePlayerToward(controlled, tx, ty, dt, 1, keys.sprint);
    controlled.face = Math.atan2(keys.moveY, keys.moveX);
  } else {
    controlled.vx *= 0.82;
    controlled.vy *= 0.82;
  }

  if (iHaveBall) {
    if (keys.passPressed) humanPass(controlled, keys, false);
    else if (keys.throughPressed) humanPass(controlled, keys, true);
    if (keys.shootHeld) {
      match.chargeActive = true;
      match.charge = clamp(match.charge + dt * 1.5, 0, 1);
    }
    if (input.consumeShootRelease() && match.chargeActive) {
      humanShoot(controlled, keys);
      match.chargeActive = false;
      match.charge = 0;
    }
  } else {
    match.chargeActive = false;
    match.charge = 0;
    input.consumeShootRelease();
    if (keys.tacklePressed && owner && owner.team !== match.humanTeam) {
      attemptTackle(match, controlled, audio, (offender, victim, fromBehind) => onFoul(match, offender, victim, fromBehind, audio));
    }
  }
}

function aimPoint(keys) {
  if (keys.aimX !== null && keys.aimY !== null) return renderer.screenToPitch(keys.aimX, keys.aimY);
  return null;
}

function humanPass(carrier, keys, through) {
  const dir = match.attackDir[carrier.team];
  const aim = aimPoint(keys);
  let target = null;
  let tx = 0;
  let ty = 0;
  if (aim && keys.mousePass !== undefined && dist(carrier.x, carrier.y, aim.x, aim.y) > 3) {
    tx = aim.x;
    ty = aim.y;
    target = teamPlayers(match, carrier.team)
      .filter((p) => p.id !== carrier.id)
      .sort((a, b) => dist(a.x, a.y, tx, ty) - dist(b.x, b.y, tx, ty))[0];
  } else {
    const mates = teamPlayers(match, carrier.team).filter((p) => p.id !== carrier.id && p.role !== "GK");
    const moveLen = Math.hypot(keys.moveX, keys.moveY);
    let bestScore = -Infinity;
    for (const mate of mates) {
      const dx = mate.x - carrier.x;
      const dy = mate.y - carrier.y;
      const d = Math.hypot(dx, dy);
      if (d < 2 || d > 48) continue;
      const align = moveLen > 0.1 ? (dx * keys.moveX + dy * keys.moveY) / d : (dx * dir) / d;
      const score = align * 12 - d * 0.12 + (through ? dx * dir * 0.2 : 0);
      if (score > bestScore) {
        bestScore = score;
        target = mate;
      }
    }
    if (!target) target = bestPassOption(match, carrier, 0.85);
    if (!target) return;
    tx = target.x + target.vx * 0.35 + (through ? dir * 6.5 : 0);
    ty = target.y + target.vy * 0.35;
  }
  armOffsideWatch(match, carrier, tx);
  kickPass(match, carrier, clamp(tx, 1, PITCH.length - 1), clamp(ty, 1, PITCH.width - 1), through ? 16 : 13.5, 0);
  audio.pass();
  if (target) match.controlledId = target.id;
  say(match, through ? "Slipped through for the runner!" : "Moved on quickly. Keep the tempo high.", 2.4);
}

function humanShoot(carrier, keys) {
  const gx = match.attackDir[carrier.team] > 0 ? PITCH.length : 0;
  const aim = aimPoint(keys);
  let aimY = PITCH.width / 2 + keys.moveY * 3.2;
  if (aim) aimY = clamp(aim.y, PITCH.width / 2 - 4.2, PITCH.width / 2 + 4.2);
  const curve = clamp((PITCH.width / 2 - aimY) * 0.16 + keys.moveX * 0.08, -0.75, 0.75);
  kickShot(match, carrier, gx, aimY, 0.35 + match.charge * 0.65, curve);
  audio.kick(0.5 + match.charge * 0.5);
  say(match, match.charge > 0.75 ? "Rocket of a shot — watch the keeper stretch!" : "Shot away, bending toward the corner!", 2.8);
}

function recordReplayFrame() {
  match.replay.push({
    players: match.players.map((p) => ({ x: p.x, y: p.y, face: p.face })),
    ball: { x: match.ball.x, y: match.ball.y, z: match.ball.z, spin: match.ball.spin, owner: match.ball.owner },
  });
  if (match.replay.length > 420) match.replay.shift();
}

let commentaryCooldown = 0;
function idleCommentary() {
  commentaryCooldown -= 1 / 60;
  if (commentaryCooldown > 0) return;
  commentaryCooldown = 9;
  const lines = [
    "Patient build-up. The midfield triangle keeps the ball moving.",
    "The press is set. One loose touch and they pounce.",
    "Width on both flanks stretches the back four.",
    "Stamina is telling now. Fresh legs could swing this.",
    "Hold Space and watch the dotted arc — bend it beyond the dive.",
    "The keeper is reading the shot early tonight.",
  ];
  say(match, lines[Math.floor(rng.next() * lines.length) % lines.length], 4.5);
}

function stepCrowd(dt) {
  // Energy decays toward a lively baseline; goals and shots spike it.
  match.crowdEnergy = clamp(match.crowdEnergy + (0.38 - match.crowdEnergy) * dt * 0.12, 0.1, 1);
  match.crowdWave += dt * (2.2 + match.crowdEnergy * 4.5);
  if (match.ball.shotBy !== null) match.crowdEnergy = clamp(match.crowdEnergy + dt * 0.8, 0, 1);
  audio.setCrowd(match.crowdEnergy);
}

function stepMatch(dt, providedKeys) {
  const keys = providedKeys || input.poll();
  if (keys.mutePressed) {
    settings.muted = !settings.muted;
    audio.setMuted(settings.muted);
    saveSettings(settings);
  }
  if (keys.weatherPressed && view.screen === "play") {
    settings.night = !settings.night;
    match.night = settings.night;
    saveSettings(settings);
    say(match, settings.night ? "Floodlights on. Night match atmosphere." : "Daylight football now.", 3);
  }
  if (keys.pausePressed && view.screen === "play") match.paused = !match.paused;
  if (match.paused) return;
  match.elapsed += dt;
  stepCrowd(dt);
  if (match.messageTimer > 0) match.messageTimer -= dt;
  if (match.commentaryTimer > 0) match.commentaryTimer -= dt;
  else if (match.phase === "play") idleCommentary();

  if (match.phase === "shootout") {
    stepShootout(match, dt, audio, onFullTime);
    return;
  }
  if (match.phase === "celebrate") {
    match.celebrateTimer -= dt;
    if (match.replayMode) {
      // Replay runs at slow motion, then hands over to the celebration.
      match.replayMode.timer += dt * MATCH.replaySpeed;
      if (match.replayMode.timer * 60 >= match.replayMode.frames.length) match.replayMode = null;
    }
    for (const p of match.players) {
      if (p.celebrate > 0) {
        p.celebrate -= dt;
        p.y += Math.sin(match.elapsed * 8 + p.index) * dt * 0.6;
      }
    }
    stepBall(match, dt, audio);
    if (match.celebrateTimer <= 0) afterCelebration(match, audio, onFullTime);
    return;
  }
  if (match.phase === "fulltime") return;

  advanceClock(match, dt, audio, onFullTime);
  if (match.phase === "fulltime" || match.phase === "shootout") return;
  resolveAdvantage(match, audio);

  if (match.phase === "restart") {
    match.restartTimer -= dt;
    const humanRestart = !match.attract && match.restart && match.restart.team === match.humanTeam;
    if (humanRestart && (keys.passPressed || keys.throughPressed)) {
      takeRestart(match, audio);
    } else if (match.restartTimer <= 0) {
      takeRestart(match, audio);
    }
    for (const p of match.players) integratePlayer(p, dt);
    return;
  }

  if (match.attract) {
    thinkTeam(match, 0, dt, audio, null);
    thinkTeam(match, 1, dt, audio, null);
  } else {
    humanStep(dt, keys);
    thinkTeam(match, 0, dt, audio, match.controlledId);
    thinkTeam(match, 1, dt, audio, match.controlledId);
  }
  for (const p of match.players) integratePlayer(p, dt);
  separatePlayers(match);

  const prevOwner = match.ball.owner;
  stepBall(match, dt, audio);
  const newOwner = ballOwner(match);
  if (newOwner && prevOwner === null) {
    if (checkOffsideOnCollect(match, newOwner, audio)) return;
    if (!match.attract && newOwner.team === match.humanTeam && newOwner.role !== "GK") match.controlledId = newOwner.id;
  }
  if (newOwner) {
    match.stats[newOwner.team].possession += dt;
    match.momentum = clamp(match.momentum + (newOwner.team === 0 ? dt * 0.008 : -dt * 0.008), -1, 1);
  }
  const crossed = ballCrossedGoalLine(match);
  if (crossed !== null) {
    const leftGoalScorer = match.attackDir[0] > 0 ? 1 : 0;
    const scoringTeam = crossed === 1 ? leftGoalScorer : 1 - leftGoalScorer;
    onGoal(match, scoringTeam, audio);
    renderer.burstConfetti();
    announce("Goal. Harbor City " + match.score[0] + ", Ember Town " + match.score[1] + ".");
    if (match.attract) match.celebrateTimer = Math.min(match.celebrateTimer, 4);
    return;
  }
  const out = ballOutOfBounds(match);
  if (out) handleOutOfBounds(match, out, audio);
  recordReplayFrame();
}

function handleScreenKeys(keys) {
  if (view.screen === "title") {
    if (keys.confirmPressed) startMatch();
    return;
  }
  if (view.screen === "settings") {
    if (keys.confirmPressed) startMatch();
    if (keys.pausePressed) view.screen = "title";
    return;
  }
  if (view.screen === "fulltime") {
    if (keys.confirmPressed) nextMatch();
  }
}

window.addEventListener("keydown", (event) => {
  if (event.code === "KeyS" && view.screen === "title") {
    view.screen = "settings";
    audio.ui();
    return;
  }
  if (view.screen !== "settings") return;
  if (event.code === "Digit1") settings.difficulty = "rookie";
  else if (event.code === "Digit2") settings.difficulty = "pro";
  else if (event.code === "Digit3") settings.difficulty = "legend";
  else if (event.code === "KeyH") {
    const options = [60, 120, 180, 300];
    const idx = options.indexOf(settings.halfSeconds);
    settings.halfSeconds = options[(idx + 1) % options.length];
  } else if (event.code === "KeyN") settings.night = !settings.night;
  else if (event.code === "KeyR") settings.rain = !settings.rain;
  else if (event.code === "KeyC") {
    settings.cup = !settings.cup;
    cup = settings.cup ? createCup(rng) : null;
  } else if (event.code === "KeyM") {
    settings.muted = !settings.muted;
    audio.setMuted(settings.muted);
  } else return;
  saveSettings(settings);
  match = newMatch(cup ? cup.round : 0);
  startAttract();
  audio.ui();
});

canvas.addEventListener("mousedown", () => {
  audio.unlock();
  if (view.screen === "title") startMatch();
  else if (view.screen === "fulltime") nextMatch();
});
canvas.addEventListener("touchstart", () => {
  audio.unlock();
  if (view.screen === "title") startMatch();
  else if (view.screen === "fulltime") nextMatch();
}, { passive: true });

function heldOnlyKeys(keys) {
  return {
    ...keys,
    passPressed: false,
    throughPressed: false,
    tacklePressed: false,
    pressPressed: false,
    switchPressed: false,
    subPressed: false,
    confirmPressed: false,
    pausePressed: false,
    mutePressed: false,
    weatherPressed: false,
  };
}

const STEP = 1 / 60;
let lastTime = performance.now();
let accumulator = 0;
function frame(now) {
  const frameDt = Math.min((now - lastTime) / 1000, 0.12);
  lastTime = now;
  const keys = input.poll();
  if (shotMode) {
    renderer.draw(match, input.state, view, 1 / 60);
    requestAnimationFrame(frame);
    return;
  }
  if (view.screen === "title") {
    // Attract mode: the demo match runs behind the title.
    accumulator += frameDt;
    let guard = 0;
    while (accumulator >= STEP && guard < 5) {
      stepMatch(STEP, heldOnlyKeys(keys));
      accumulator -= STEP;
      guard += 1;
      if (match.phase === "fulltime") {
        match = newMatch(cup ? cup.round : 0);
        startAttract();
        break;
      }
    }
    if (keys.confirmPressed) startMatch();
  } else if (view.screen === "play") {
    accumulator += frameDt;
    let guard = 0;
    let firstStep = true;
    while (accumulator >= STEP && guard < 5) {
      stepMatch(STEP, firstStep ? keys : heldOnlyKeys(keys));
      firstStep = false;
      accumulator -= STEP;
      guard += 1;
      if (view.screen !== "play") break;
    }
  } else {
    handleScreenKeys(keys);
    accumulator = 0;
  }
  renderer.draw(match, input.state, view, frameDt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.SOCCER = {
  version: "v10",
  get match() {
    return match;
  },
  get view() {
    return view;
  },
  start() {
    startMatch();
  },
  step(frames) {
    const n = frames || 1;
    for (let i = 0; i < n; i++) stepMatch(STEP);
  },
  forceGoal(team) {
    match.ball.x = match.attackDir[team] > 0 ? PITCH.length + 1 : -1;
    match.ball.y = PITCH.width / 2;
    match.ball.owner = null;
    match.ball.lastTouchTeam = team;
    const scorer = teamPlayers(match, team).find((p) => p.role === "ST");
    if (scorer) match.ball.lastTouchPlayer = scorer.id;
    onGoal(match, team, audio);
    renderer.burstConfetti();
  },
  forceFoul() {
    const owner = ballOwner(match) || teamPlayers(match, 0).find((p) => p.role === "CM");
    if (owner && match.ball.owner === null) {
      match.ball.owner = owner.id;
      match.ball.x = owner.x;
      match.ball.y = owner.y;
    }
    const offender = teamPlayers(match, 1 - owner.team).find((p) => p.role === "CB");
    onFoul(match, offender, owner, true, audio);
  },
  forceOffside() {
    const striker = teamPlayers(match, 0).find((p) => p.role === "ST");
    const dir = match.attackDir[0];
    striker.x = dir > 0 ? PITCH.length - 4 : 4;
    striker.y = PITCH.width / 2;
    match.ball.offsideWatch = { team: 0, line: (dir > 0 ? PITCH.length - 12 : 12) * dir, passX: striker.x * dir - 5, targetX: striker.x * dir };
    match.ball.owner = null;
    match.ball.x = striker.x;
    match.ball.y = striker.y;
    match.ball.lastTouchTeam = 0;
    checkOffsideOnCollect(match, striker, audio);
  },
  forcePenalty() {
    const owner = teamPlayers(match, 0).find((p) => p.role === "ST");
    const dir = match.attackDir[0];
    owner.x = dir > 0 ? PITCH.length - 8 : 8;
    owner.y = PITCH.width / 2;
    match.ball.owner = owner.id;
    const offender = teamPlayers(match, 1).find((p) => p.role === "CB");
    onFoul(match, offender, owner, false, audio);
  },
  forceShootout() {
    match.score = [1, 1];
    match.period = 3;
    match.gameMinutes = 90 + MATCH.extraTimeMinutes;
    advanceClock(match, 0.1, audio, onFullTime);
  },
  sub() {
    return makeSubstitution(match, 0, audio);
  },
  setClock(gameMinutes) {
    match.gameMinutes = gameMinutes;
    match.stoppage = 0;
    match.stoppageRolled = true;
  },
  setPeriod(period) {
    match.period = period;
  },
  tieScore() {
    match.score = [1, 1];
  },
  summary() {
    return {
      phase: match.phase,
      screen: view.screen,
      period: match.period,
      gameMinutes: match.gameMinutes,
      score: match.score.slice(),
      ballOwner: match.ball.owner,
      controlledId: match.controlledId,
      restart: match.restart ? match.restart.type : null,
      shootout: match.shootout ? { kicks: match.shootout.kicks, done: match.shootout.done } : null,
      winner: match.winner,
      subsUsed: match.subsUsed.slice(),
      sentOff: match.players.filter((p) => p.sentOff).length,
      saves: [match.stats[0].saves, match.stats[1].saves],
      replayActive: match.replayMode !== null,
      cup: cup ? { round: cup.round, playerAlive: cup.playerAlive, champion: cup.champion } : null,
    };
  },
};
