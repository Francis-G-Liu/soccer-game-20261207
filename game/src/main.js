// Harbourlight Cup main loop: boots the game, wires the screens, steps the match and draws each frame.
import { PITCH, TEAMS, TIMING } from "./config.js";
import { createMatch, resetKickoff, onPitchPlayers } from "./state.js";
import { initInput, pollInput, consumeEdges, input, slideArmed } from "./input.js";
import { movePlayerToward, separatePlayers, updateBall, kickBall, dist } from "./physics.js";
import { doPass, doShoot, tryTackle, executeSetpiece, onGoal, onOutOfBounds, endPeriod, startSecondHalf, finishMatch, tryGainPossession, showBanner, nearestPlayer } from "./rules.js";
import { updateAI, pickActivePlayer } from "./ai.js";
import { cameraView, drawScene, snapshotFrame } from "./render.js";
import { show, hide, updateScorebar, updateBanner, refreshStatsPanel, refreshSubs, fillEndScreen, updatePensUi, setPower } from "./hud.js";
import { sfx, unlockAudio, setMuted, isMuted } from "./audio.js";
import { stageShot, runAutotest } from "./shots.js";

const canvas = document.getElementById("pitch");
const g = canvas.getContext("2d");
const params = new URLSearchParams(location.search);

let match = createMatch({ mode: "quick", difficulty: 1, playerTeam: 0, opponentTeam: 4, seed: 20261207 });
match.titleMode = true;
resetKickoff(match, 0);
let lastOpts = { mode: "quick", difficulty: 1, playerTeam: 0, opponentTeam: 4, seed: 20261207 };
let setup = { team: 0, diff: 1, mode: "quick" };
let endShown = false;
let statsTimer = 0;
let frameCount = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener("resize", resize);
resize();

function cupOpponent(playerTeam, round) {
  const pool = TEAMS.map((_, i) => i).filter((i) => i !== playerTeam);
  return pool[(round * 2 + 1) % pool.length];
}

function startMatch(opts) {
  lastOpts = { ...opts };
  const round = opts.cupRound || 0;
  const difficulty = opts.mode === "cup" ? Math.min(2, opts.difficulty + round) : opts.difficulty;
  match = createMatch({ ...opts, difficulty, cupRound: round });
  match.titleMode = false;
  match.autoHuman = !!opts.autoHuman;
  resetKickoff(match, 0);
  endShown = false;
  hide("title-screen"); hide("end-screen"); hide("pause-screen"); hide("subs-screen");
  show("scorebar");
  updateScorebar(match);
  showBanner(match, opts.mode === "cup" ? ["Quarter-final", "Semi-final", "Final"][round] : "Kick Off",
    TEAMS[match.teamIdx[0]].name + " vs " + TEAMS[match.teamIdx[1]].name);
  sfx.whistle(1);
}

function toTitle() {
  match = createMatch({ mode: "quick", difficulty: 1, playerTeam: setup.team, opponentTeam: cupOpponent(setup.team, 0), seed: 20261207 });
  match.titleMode = true;
  resetKickoff(match, 0);
  hide("scorebar"); hide("end-screen"); hide("pause-screen"); hide("subs-screen"); hide("stats-panel");
  show("title-screen");
  endShown = false;
}

function setPaused(p) {
  if (match.titleMode || match.phase === "fulltime") return;
  match.paused = p;
  if (p) {
    document.getElementById("pause-info").textContent =
      TEAMS[match.teamIdx[0]].name + " " + match.score[0] + " – " + match.score[1] + " " + TEAMS[match.teamIdx[1]].name;
    show("pause-screen");
  } else {
    hide("pause-screen"); hide("subs-screen");
  }
}

function skipReplay() {
  if (match.phase !== "replay") return;
  finishReplay();
}

function finishReplay() {
  hide("replay-tag");
  if (match.golden && match.winner !== null && match.winner !== undefined) {
    finishMatch(match, match.winner);
    return;
  }
  const conceded = match.scorer ? 1 - match.scorer.team : 1;
  resetKickoff(match, conceded);
}

function humanControl(dt) {
  const active = match.active;
  if (!active) return;
  const sprinting = input.sprint && active.stamina > 0.2;
  const tx = active.x + input.mx * 12;
  const ty = active.y + input.my * 12;
  movePlayerToward(active, tx, ty, dt, sprinting ? 1.28 : 1.0);
  if (sprinting && (input.mx || input.my)) active.stamina = Math.max(0.15, active.stamina - dt * 0.05);
  const b = match.ball;
  if (b.owner === active) {
    if (input.passPressed) { doPass(match, active, input.mx, input.my, false); match.charging = false; }
    else if (input.throughPressed) { doPass(match, active, input.mx, input.my, true); match.charging = false; }
    else if (input.shoot) {
      match.charging = true;
      match.charge = Math.min(1, match.charge + dt * 1.5);
      match.chargeCurl = Math.max(-1, Math.min(1, match.chargeCurl + input.my * dt * 2.4 * match.attackDir[active.team]));
    } else if (input.shootReleased && match.charging) {
      doShoot(match, active, Math.max(0.15, match.charge), match.chargeCurl, input.my);
      match.charging = false; match.charge = 0; match.chargeCurl = 0;
    }
  } else {
    match.charging = false; match.charge = 0;
    if (input.tacklePressed && b.owner && b.owner.team !== active.team) {
      tryTackle(match, active, slideArmed);
    }
  }
  setPower(match.charge, match.charging);
}

function stepPlay(dt) {
  match.clock += dt;
  const b = match.ball;
  if (b.owner) match.stats[b.owner.team].possession += dt;
  match.active = match.autoHuman ? null : pickActivePlayer(match);
  updateAI(match, dt);
  if (!match.autoHuman) humanControl(dt);
  separatePlayers([...onPitchPlayers(match, 0), ...onPitchPlayers(match, 1)]);
  const events = updateBall(match, dt);
  // Possession gains: intended receiver first, then everyone by distance.
  if (!b.owner) {
    const candidates = [...onPitchPlayers(match, 0), ...onPitchPlayers(match, 1)]
      .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
    if (b.intended) candidates.unshift(b.intended);
    for (const p of candidates) {
      if (tryGainPossession(match, p)) break;
    }
  }
  for (const ev of events) {
    if (match.phase !== "play" && match.phase !== "penalty") break;
    if (ev.type === "goal") {
      const scorerTeam = match.attackDir[0] > 0 ? (ev.side === 1 ? 0 : 1) : (ev.side === 1 ? 1 : 0);
      onGoal(match, scorerTeam);
    } else if (ev.type === "out-goalline" || ev.type === "out-touchline") {
      if (match.phase === "penalty") { match.phase = "play"; match.setpiece = null; onOutOfBounds(match, ev); }
      else onOutOfBounds(match, ev);
    }
  }
  if (match.phase === "play" && match.clock >= match.periodLength) endPeriod(match);
}

function stepSetpiece(dt) {
  match.phaseT += dt;
  const sp = match.setpiece;
  if (!sp) { match.phase = "play"; return; }
  const taker = sp.taker;
  updateAI(match, dt);
  if (taker) movePlayerToward(taker, match.ball.x - match.attackDir[sp.team] * 1.1, match.ball.y, dt, 1.05);
  const ready = taker && dist(taker.x, taker.y, match.ball.x, match.ball.y) < 2.4 && match.phaseT > 0.7;
  if (!ready) return;
  if (sp.team === match.humanTeam && !match.autoHuman) {
    if (input.passPressed) executeSetpiece(match, input.mx, input.my, null, 0);
    else if (input.shootReleased || input.throughPressed) {
      const power = sp.kind === "freekick" ? 0.75 : null;
      executeSetpiece(match, input.mx, input.my, power, input.my * 0.8);
    }
  } else if (match.phaseT > 1.5) {
    const shootIt = sp.kind === "freekick" && dist(match.ball.x, match.ball.y, match.attackDir[sp.team] > 0 ? PITCH.width : 0, PITCH.height / 2) < 26;
    executeSetpiece(match, match.attackDir[sp.team], 0, shootIt ? 0.7 : null, 0);
  }
}

function stepPenalty(dt) {
  match.phaseT += dt;
  const sp = match.setpiece;
  if (!sp) { match.phase = "play"; return; }
  const shooter = sp.taker, gk = sp.gk;
  const gx = match.attackDir[sp.team] > 0 ? PITCH.width : 0;
  const dir = match.attackDir[sp.team];
  if (shooter) movePlayerToward(shooter, match.ball.x - dir * 1.4, match.ball.y, dt, 0.9);
  if (gk) movePlayerToward(gk, gx - dir * 0.6, PITCH.height / 2, dt, 1.1);
  if (sp.aimed) { stepPlay(dt); return; }
  if (sp.team === match.humanTeam && !match.autoHuman) {
    match.penAim = { x: input.mx, y: input.my };
    if (input.shootReleased || input.passPressed) {
      sp.aimed = true;
      const ty = PITCH.height / 2 + input.my * PITCH.goalHalf * 0.85;
      match.ball.owner = shooter;
      match.ball.shotTeam = sp.team; match.ball.shotBy = shooter;
      kickBall(match, shooter, gx + dir - shooter.x, ty - shooter.y, 0.85, Math.max(0, -input.mx) * 0.4, 0);
      if (gk) { gk.diveT = 0.6; gk.diveDir = match.rng() < 0.5 ? -1 : 1; gk.y += gk.diveDir * (match.rng() < 0.45 ? Math.sign(ty - gk.y) * 1.8 : 0); }
      match.stats[sp.team].shots++;
      sfx.kick(0.8);
    }
  } else if (match.phaseT > 1.6) {
    sp.aimed = true;
    const side = match.rng() < 0.5 ? -1 : 1;
    const ty = PITCH.height / 2 + side * PITCH.goalHalf * (0.55 + match.rng() * 0.35);
    match.ball.owner = shooter;
    match.ball.shotTeam = sp.team; match.ball.shotBy = shooter;
    kickBall(match, shooter, gx + dir - shooter.x, ty - shooter.y, 0.85, 0.15, 0);
    if (gk) {
      const dive = (input.mx < -0.3 ? -1 : input.mx > 0.3 ? 1 : (match.rng() < 0.5 ? -1 : 1));
      gk.diveT = 0.6; gk.diveDir = dive;
      if (Math.sign(ty - PITCH.height / 2) === dive) gk.y = ty + (match.rng() - 0.5) * 1.2;
    }
    match.stats[sp.team].shots++;
    sfx.kick(0.8);
  }
}

function pensDecided(match) {
  const taken = [match.pensTaken[0].length, match.pensTaken[1].length];
  const score = match.pensScore;
  const rounds = 5;
  if (taken[0] < rounds || taken[1] < rounds) {
    const rem0 = rounds - taken[0], rem1 = rounds - taken[1];
    if (score[0] > score[1] + rem1) return 0;
    if (score[1] > score[0] + rem0) return 1;
    return null;
  }
  if (taken[0] === taken[1] && score[0] !== score[1]) return score[0] > score[1] ? 0 : 1;
  return null;
}

function stepPens(dt) {
  const pens = match.pens;
  if (!pens) return;
  pens.t += dt;
  const team = pens.turn;
  const gx = match.attackDir[team] > 0 ? PITCH.width : 0;
  const dir = match.attackDir[team];
  const shooter = nearestPlayer(match, team, gx - dir * PITCH.spot, PITCH.height / 2, null);
  const gk = onPitchPlayers(match, 1 - team).find((p) => p.role === "GK");
  // Stage the kick: shooter on the spot, keeper on the line, everyone else at halfway.
  for (const t of [0, 1]) {
    for (const p of onPitchPlayers(match, t)) {
      if (p === shooter) movePlayerToward(p, gx - dir * (PITCH.spot + 1.4), PITCH.height / 2, dt, 1.2);
      else if (p === gk) movePlayerToward(p, gx - dir * 0.6, PITCH.height / 2, dt, 1.2);
      else movePlayerToward(p, PITCH.width / 2 + (t === 0 ? -3 : 3), 8 + p.num * 2.2, dt, 0.8);
    }
  }
  if (pens.state === "aim") {
    match.ball.x = gx - dir * PITCH.spot;
    match.ball.y = PITCH.height / 2;
    match.ball.vx = 0; match.ball.vy = 0; match.ball.owner = null;
    if (team === match.humanTeam && !match.autoHuman) {
      pens.aim = { x: input.mx, y: input.my };
      if (input.shootReleased || input.passPressed) takePenKick(match, shooter, gk, pens.aim);
    } else if (pens.t > 1.7) {
      const aim = { x: (match.rng() - 0.5), y: (match.rng() < 0.5 ? -1 : 1) * (0.5 + match.rng() * 0.45) };
      takePenKick(match, shooter, gk, aim);
    }
  } else if (pens.state === "flight") {
    const events = updateBall(match, dt);
    let resolved = null;
    for (const ev of events) {
      if (ev.type === "goal") resolved = true;
      if (ev.type === "out-goalline" || ev.type === "out-touchline") resolved = false;
    }
    if (gk && tryGainPossession(match, gk)) resolved = false;
    if (resolved === null && pens.t > 2.2) resolved = false;
    if (resolved !== null) {
      match.pensTaken[team].push(resolved);
      if (resolved) { match.pensScore[team]++; sfx.goal(); } else sfx.save();
      pens.result = resolved ? "Scored!" : "No goal!";
      showBanner(match, resolved ? "SCORED" : "MISSED", TEAMS[match.teamIdx[team]].name);
      pens.state = "pause"; pens.t = 0;
      const winner = pensDecided(match);
      if (winner !== null) { finishMatch(match, winner); return; }
      pens.turn = 1 - team;
    }
  } else if (pens.state === "pause") {
    if (pens.t > 1.4) { pens.state = "aim"; pens.t = 0; pens.aim = { x: 0, y: 0 }; }
  }
}

function takePenKick(match, shooter, gk, aim) {
  const pens = match.pens;
  const team = pens.turn;
  const gx = match.attackDir[team] > 0 ? PITCH.width : 0;
  const dir = match.attackDir[team];
  const ty = PITCH.height / 2 + aim.y * PITCH.goalHalf * 0.92;
  match.ball.owner = shooter;
  match.ball.shotTeam = team; match.ball.shotBy = shooter;
  kickBall(match, shooter, gx + dir - shooter.x, ty - shooter.y, 0.8, Math.max(0, -aim.x) * 0.35, 0);
  if (gk) {
    let dive;
    if (team !== match.humanTeam && !match.autoHuman) dive = input.mx < -0.3 ? -1 : input.mx > 0.3 ? 1 : 0;
    else dive = match.rng() < 0.4 ? Math.sign(ty - PITCH.height / 2) : (match.rng() < 0.5 ? -1 : 1);
    gk.diveT = 0.6; gk.diveDir = dive || 1;
    if (dive !== 0 && Math.sign(ty - PITCH.height / 2) === dive) gk.y = ty + (match.rng() - 0.5) * 1.4;
    else if (dive !== 0) gk.y = PITCH.height / 2 + dive * 2.4;
  }
  pens.state = "flight"; pens.t = 0;
  sfx.kick(0.8);
}

function step(dt) {
  match.time += dt;
  if (match.shotFreeze) return;
  if (match.titleMode) {
    // Idle backdrop: players hold their kickoff shape behind the title panel.
    updateAI(match, dt * 0.4);
    return;
  }
  if (match.paused) return;
  match.phaseT += dt;
  switch (match.phase) {
    case "kickoff": {
      updateAI(match, dt);
      if (match.phaseT > 1.1) {
        match.phase = "play";
        match.phaseT = 0;
        const fwds = onPitchPlayers(match, match.kickoffTeam).filter((p) => p.role === "ST");
        const taker = fwds[0] || nearestPlayer(match, match.kickoffTeam, match.ball.x, match.ball.y, null);
        if (taker) { match.ball.owner = taker; match.ball.lastTouch = match.kickoffTeam; }
        sfx.whistle(1);
      }
      break;
    }
    case "play": stepPlay(dt); break;
    case "setpiece": stepSetpiece(dt); break;
    case "penalty": stepPenalty(dt); break;
    case "goal": {
      updateAI(match, dt);
      updateBall(match, dt);
      if (match.phaseT > TIMING.bannerSeconds) {
        match.phase = "replay";
        match.replayT = 0;
        show("replay-tag");
      }
      break;
    }
    case "replay": {
      match.replayT += dt * 0.7;
      if (input.anyPressed || match.replayT > TIMING.replaySeconds) finishReplay();
      break;
    }
    case "halftime": {
      updateAI(match, dt);
      if (match.phaseT > 3) startSecondHalf(match);
      break;
    }
    case "pens": stepPens(dt); break;
    case "fulltime": {
      updateAI(match, dt);
      if (!endShown) {
        endShown = true;
        fillEndScreen(match);
        hide("scorebar");
        show("end-screen");
      }
      break;
    }
  }
  // Record replay frames during open play (about 30 per second, last 6 seconds kept).
  frameCount++;
  if (match.phase === "play" && frameCount % 2 === 0) {
    match.replayBuf.push(snapshotFrame(match));
    if (match.replayBuf.length > 200) match.replayBuf.shift();
  }
  for (const t of [0, 1]) for (const p of match.teams[t].players) if (p.diveT > 0) p.diveT -= dt;
}

function replayFrameAt() {
  const buf = match.replayBuf;
  if (!buf.length) return null;
  const idx = Math.min(buf.length - 1, Math.floor((match.replayT / TIMING.replaySeconds) * buf.length));
  return buf[Math.max(0, idx)];
}

let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  pollInput();
  if (input.mutePressed) setMuted(!isMuted());
  if (input.pausePressed) setPaused(!match.paused);
  if (input.statsPressed && !match.titleMode) {
    match.statsOpen = !match.statsOpen;
    if (match.statsOpen) { refreshStatsPanel(match); show("stats-panel"); } else hide("stats-panel");
  }
  step(dt);
  const view = cameraView(match, canvas, dt);
  drawScene(g, canvas, match, view, match.time, match.phase === "replay" ? replayFrameAt() : null);
  if (!match.titleMode) {
    updateScorebar(match);
    updatePensUi(match);
    if (match.statsOpen) {
      statsTimer += dt;
      if (statsTimer > 0.4) { statsTimer = 0; refreshStatsPanel(match); }
    }
  }
  updateBanner(match, match.shotFreeze ? 0 : dt);
  if (input.usingTouch) show("touch-ui");
  consumeEdges();
}

// ---- Screen wiring ----
function wireChoices(id, attr, apply) {
  const row = document.getElementById(id);
  row.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    unlockAudio(); sfx.click();
    for (const b of row.querySelectorAll("button")) b.classList.remove("selected");
    btn.classList.add("selected");
    apply(btn.dataset[attr]);
  });
}
wireChoices("team-choice", "team", (v) => { setup.team = Number(v); });
wireChoices("diff-choice", "diff", (v) => { setup.diff = Number(v); });
wireChoices("mode-choice", "mode", (v) => { setup.mode = v; });

document.getElementById("start-btn").addEventListener("click", () => {
  unlockAudio(); sfx.click();
  startMatch({ mode: setup.mode, difficulty: setup.diff, playerTeam: setup.team, opponentTeam: cupOpponent(setup.team, 0), cupRound: 0, seed: (Date.now() % 100000) + 7 });
});
document.getElementById("resume-btn").addEventListener("click", () => { sfx.click(); setPaused(false); });
document.getElementById("subs-btn").addEventListener("click", () => {
  sfx.click();
  hide("pause-screen");
  refreshSubs(match, () => {});
  show("subs-screen");
});
document.getElementById("subs-back-btn").addEventListener("click", () => { sfx.click(); hide("subs-screen"); show("pause-screen"); });
document.getElementById("restart-btn").addEventListener("click", () => { sfx.click(); startMatch({ ...lastOpts, seed: (Date.now() % 100000) + 11 }); });
document.getElementById("quit-btn").addEventListener("click", () => { sfx.click(); toTitle(); });
document.getElementById("end-rematch-btn").addEventListener("click", () => { sfx.click(); startMatch({ ...lastOpts, seed: (Date.now() % 100000) + 13 }); });
document.getElementById("end-title-btn").addEventListener("click", () => { sfx.click(); toTitle(); });
document.getElementById("end-next-btn").addEventListener("click", () => {
  sfx.click();
  if (match.mode === "cup" && match.winner === match.humanTeam && match.cupRound < 2) {
    const round = match.cupRound + 1;
    startMatch({ mode: "cup", difficulty: setup.diff, playerTeam: setup.team, opponentTeam: cupOpponent(setup.team, round), cupRound: round, seed: (Date.now() % 100000) + 17 });
  } else {
    toTitle();
  }
});

window.addEventListener("blur", () => { if (params.get("autotest") || params.get("shot")) return; if (!match.titleMode && !match.paused && match.phase !== "fulltime") setPaused(true); });
document.addEventListener("pointerdown", () => unlockAudio(), { once: true });

initInput(() => setPaused(!match.paused));

const api = {
  get match() { return match; },
  startMatch, step, skipReplay, setPaused,
};
window.__game = api;

if (params.get("shot")) {
  startMatch({ mode: "quick", difficulty: 1, playerTeam: 0, opponentTeam: 4, seed: 20261207 });
  stageShot(match, params.get("shot"));
  match.shotFreeze = true;
  if (params.get("shot") === "title") { hide("scorebar"); show("title-screen"); }
  if (params.get("shot") === "end") { fillEndScreen(match); hide("scorebar"); show("end-screen"); endShown = true; }
}
requestAnimationFrame(frame);
if (params.get("autotest")) {
  setTimeout(() => runAutotest(api), 300);
}
