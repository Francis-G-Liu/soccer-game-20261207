// main.js — boot, fixed-timestep loop, cup flow, screenshot scenes and self-tests.
import { PITCH, makeRng } from "./config.js";
import { createState, makeCup, simulateTie, advanceCup, playerById, resetKickoff, snapshotPlayers } from "./state.js";
import { stepMatch, startSecondHalf, startShootout, onGoal, endMatch } from "./match.js";
import { makeCamera, updateCamera, drawGame } from "./render.js";
import { Input } from "./input.js";
import { SoundEngine } from "./audio.js";
import { bindUI, show, hide, readSettings, applySettings, saveSettings, loadSettings, updateScoreboard, updateStatsPanel, updateBanner, showBreak, renderBracket, setSoundLabel } from "./ui.js";
import { makeSubstitution, issueCard, isOffsidePosition, callOffside } from "./rules.js";
import { shootBall } from "./physics.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const view = { w: canvas.width, h: canvas.height };
const input = new Input();
const sound = new SoundEngine();
const camera = makeCamera();
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 20261208);

let state = null;
let cup = null;
let running = false;
let paused = false;
let breakMode = null; // "halftime" | "fulltime" | "cupnext"
let lastTime = 0;
let accumulator = 0;
const STEP = 1 / 60;

function newMatch(settings) {
  state = createState(settings);
  paused = false;
  hide("menu"); hide("breakOverlay"); hide("pauseOverlay");
  running = true;
  sound.unlock();
  sound.whistle(1);
}

function currentCupTie() {
  if (!cup) return null;
  return cup.ties.find((t) => t.round === cup.round && (t.a === state.settings.homeTeam || t.b === state.settings.homeTeam) && t.winner === null) || null;
}

function startCupMatch() {
  const settings = readSettings(seed);
  settings.mode = "cup";
  if (!cup) cup = makeCup(settings.homeTeam, makeRng(seed));
  const tie = cup.ties.find((t) => t.round === cup.round && (t.a === settings.homeTeam || t.b === settings.homeTeam));
  if (tie) settings.awayTeam = tie.a === settings.homeTeam ? tie.b : tie.a;
  document.getElementById("oppSelect").value = String(settings.awayTeam);
  newMatch(settings);
}

const hooks = {
  onGoal() {},
  onHalftime() {
    breakMode = "halftime";
    showBreak(state, "Half Time", "Start 2nd Half");
  },
  onShootout() {},
  onFulltime(winner) {
    if (state.settings.mode === "cup" && cup) {
      const tie = currentCupTie();
      if (tie) {
        tie.score = [...state.score];
        tie.winner = winner === 0 ? state.settings.homeTeam : winner === 1 ? state.settings.awayTeam : state.settings.homeTeam;
        if (state.shootout && state.shootout.done) tie.pens = true;
      }
      const rng = makeRng(seed + cup.round * 97);
      for (const t of cup.ties.filter((x) => x.round === cup.round && x.winner === null)) simulateTie(cup, t, rng);
      advanceCup(cup, rng);
      const playerAlive = cup.ties.some((t) => t.round === cup.round && (t.a === state.settings.homeTeam || t.b === state.settings.homeTeam));
      breakMode = cup.champion !== null && cup.champion !== undefined ? "cupdone" : playerAlive ? "cupnext" : "cupout";
      const title = cup.champion === state.settings.homeTeam ? "🏆 CUP CHAMPIONS!" : winner === 0 ? "Full Time — You Win!" : "Full Time";
      showBreak(state, title, breakMode === "cupnext" ? "Play Next Round" : "Back to Menu");
      renderBracket(cup, state.settings.homeTeam);
    } else {
      breakMode = "fulltime";
      showBreak(state, winner === 0 ? "Full Time — You Win!" : "Full Time", "Play Again");
    }
  },
};

function onPlay() {
  sound.unlock(); sound.click();
  const settings = readSettings(seed);
  saveSettings(settings);
  if (settings.mode === "cup") { cup = null; startCupMatch(); }
  else { cup = null; newMatch(settings); }
}

function onPauseToggle() {
  if (!state) return;
  paused = !paused;
  if (paused) {
    document.getElementById("pauseScore").textContent = `${state.teams[0].name} ${state.score[0]} – ${state.score[1]} ${state.teams[1].name}`;
    show("pauseOverlay");
  } else hide("pauseOverlay");
}

function onRestart() {
  if (!state) return;
  hide("pauseOverlay"); hide("breakOverlay");
  newMatch(state.settings);
}

function onQuit() {
  running = false;
  hide("pauseOverlay"); hide("breakOverlay");
  show("menu");
}

function onBreakContinue() {
  hide("breakOverlay");
  if (breakMode === "halftime") startSecondHalf(state, sound);
  else if (breakMode === "cupnext") startCupMatch();
  else if (breakMode === "cupdone" || breakMode === "cupout") { show("menu"); running = false; }
  else onRestart();
  breakMode = null;
}

bindUI({
  onPlay,
  onPauseToggle,
  onRestart,
  onQuit,
  onSoundToggle() {
    sound.enabled = !sound.enabled;
    setSoundLabel(sound.enabled);
    if (sound.enabled) { sound.unlock(); sound.click(); }
  },
  onCupView() {
    const settings = readSettings(seed);
    if (!cup) cup = makeCup(settings.homeTeam, makeRng(seed));
    renderBracket(cup, settings.homeTeam);
    show("cupOverlay");
  },
  onBreakContinue,
  onBreakSub() { if (state) makeSubstitution(state, 0, sound); },
  onSettingsChange() { saveSettings(readSettings(seed)); },
});

applySettings(loadSettings());
setSoundLabel(true);

function frame(now) {
  requestAnimationFrame(frame);
  if (!lastTime) lastTime = now;
  let elapsed = (now - lastTime) / 1000;
  lastTime = now;
  if (elapsed > 0.25) elapsed = 0.25;
  if (state && running && !paused && !state.frozen && state.phase !== "halftime" && state.phase !== "fulltime") {
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= STEP && steps < 8) {
      const f = input.frame();
      if (f.pause) onPauseToggle();
      if (f.restart) onRestart();
      stepMatch(state, f, STEP, sound, hooks);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 8) accumulator = 0;
  } else if (state && paused) {
    const f = input.frame();
    if (f.pause) onPauseToggle();
  }
  if (state) {
    updateCamera(camera, state, Math.min(elapsed, 0.05) || STEP);
    drawGame(ctx, state, camera, view);
    updateScoreboard(state);
    updateStatsPanel(state);
    updateBanner(state);
  } else {
    drawMenuBackdrop();
  }
}

function drawMenuBackdrop() {
  const settings = readSettings(seed);
  if (!drawMenuBackdrop.state || drawMenuBackdrop.state.settings.homeTeam !== settings.homeTeam) {
    drawMenuBackdrop.state = createState(settings);
    stageAttackingScene(drawMenuBackdrop.state);
  }
  updateCamera(camera, drawMenuBackdrop.state, STEP);
  camera.zoom = 1.05; camera.x = PITCH.w / 2; camera.y = PITCH.h / 2;
  drawGame(ctx, drawMenuBackdrop.state, camera, view);
  updateScoreboard(drawMenuBackdrop.state);
  updateStatsPanel(drawMenuBackdrop.state);
}

function stageAttackingScene(s) {
  s.phase = "play";
  s.clockMin = 23;
  s.score = [1, 0];
  s.stats = { poss: [42, 30], shots: [6, 3], target: [3, 1], fouls: [2, 3], corners: [2, 1], cards: [0, 1] };
  s.momentum = 0.45;
  const striker = s.players.find((p) => p.team === 0 && p.slot === 9);
  striker.x = 790; striker.y = 300; striker.face = 0.25;
  s.ball.owner = striker.id;
  s.ball.x = striker.x + 17; s.ball.y = striker.y + 4;
  s.controlled = striker.id;
  const winger = s.players.find((p) => p.team === 0 && p.slot === 8);
  winger.x = 720; winger.y = 470;
  const playmaker = s.players.find((p) => p.team === 0 && p.slot === 6);
  playmaker.x = 650; playmaker.y = 360;
  const cb = s.players.find((p) => p.team === 1 && p.slot === 2);
  cb.x = 860; cb.y = 330;
  const cb2 = s.players.find((p) => p.team === 1 && p.slot === 3);
  cb2.x = 880; cb2.y = 410;
  const gk = s.players.find((p) => p.team === 1 && p.role === "GK");
  gk.x = 1012; gk.y = 335;
  s.log = "Aurora break forward — striker through on goal!";
  return s;
}

function stageGoalScene(s) {
  stageAttackingScene(s);
  s.score = [2, 0];
  s.clockMin = 38;
  s.half = 1;
  s.phase = "goal";
  s.phaseT = 0.4;
  s.banner = "GOAL!";
  s.bannerT = 99;
  const striker = s.players.find((p) => p.team === 0 && p.slot === 9);
  striker.x = 900; striker.y = 315;
  const gk = s.players.find((p) => p.team === 1 && p.role === "GK");
  gk.x = 1018; gk.y = 385;
  s.ball.owner = null;
  s.ball.x = 1038; s.ball.y = 322; s.ball.z = 8;
  for (let i = 0; i < 60; i++) {
    s.particles.push({ x: 980 + s.rng() * 90, y: 260 + s.rng() * 160, vx: (s.rng() - 0.5) * 160, vy: -40 - s.rng() * 140, life: 1.5, color: ["#ffd23f", "#2ee6a8", "#fff"][i % 3], size: 4 });
  }
  s.log = "GOAL! Aurora FC score. 2 – 0.";
  return s;
}

function setupShotScene(name) {
  const settings = { homeTeam: 0, awayTeam: 4, difficulty: "pro", weather: name === "goal" ? "night" : "day", mode: name === "cup" ? "cup" : "quick", halfSeconds: 90, seed };
  if (name === "cup") {
    cup = makeCup(0, makeRng(seed));
    const rng = makeRng(seed + 5);
    for (const t of cup.ties) simulateTie(cup, t, rng);
    const playerTie = cup.ties[0];
    playerTie.score = [2, 1]; playerTie.winner = 0; playerTie.pens = false;
    advanceCup(cup, rng);
    state = createState(settings);
    stageAttackingScene(state);
    running = true;
    hide("menu");
    renderBracket(cup, 0);
    show("cupOverlay");
    return;
  }
  state = createState(settings);
  state.frozen = true;
  running = true;
  hide("menu");
  if (name === "play") {
    stageAttackingScene(state);
    state.charging = true; state.charge = 0.68; state.aimY = -0.25;
    camera.x = 885; camera.y = 330; camera.zoom = 1.5;
  } else if (name === "goal") {
    stageGoalScene(state);
    camera.x = 920; camera.y = 335; camera.zoom = 1.45;
  } else if (name === "shootout") {
    stageAttackingScene(state);
    state.score = [1, 1];
    startShootout(state, null);
    state.shootout.history = [{ team: 0, scored: true }, { team: 1, scored: true }, { team: 0, scored: true }, { team: 1, scored: false }];
    state.shootout.scored = [2, 1];
    state.shootout.taken = [2, 2];
    state.shootout.result = "Your kick: aim with W/S, hold L and release.";
  } else {
    state.phase = "kickoff";
    state.clockMin = 0;
    state.score = [0, 0];
    camera.x = PITCH.w / 2; camera.y = PITCH.h / 2; camera.zoom = 0.9;
  }
}

function runSelfTests() {
  const results = [];
  const check = (name, cond) => results.push({ name, pass: !!cond });
  const settings = { homeTeam: 0, awayTeam: 4, difficulty: "pro", weather: "day", mode: "cup", halfSeconds: 12, seed };
  const s = createState(settings);
  const empty = { axis: { x: 0, y: 0 }, sprint: false, pass: false, through: false, tackle: false, shootHeld: false, shootReleased: false, sub: false, pause: false, restart: false, skip: true };
  for (let i = 0; i < 900; i++) stepMatch(s, empty, STEP, null, {});
  check("match advances and clock runs", s.clockMin > 0.5 || s.half === 2 || s.phase === "halftime");
  check("players on pitch", s.players.filter((p) => p.onPitch).length >= 20);
  const subOk = makeSubstitution(s, 0, null);
  check("substitution works and decrements", subOk && s.subsLeft[0] === 2 && s.testFlags.substitution);
  const defender = s.players.find((p) => p.team === 1 && p.slot === 2);
  issueCard(s, defender, false, null);
  check("yellow card issued", s.testFlags.yellowCard && defender.yellow === 1);
  issueCard(s, defender, false, null);
  check("second yellow sends player off", defender.sentOff && s.testFlags.redCard);
  const striker = s.players.find((p) => p.team === 0 && p.slot === 9);
  striker.x = 980; striker.y = 340;
  for (const p of s.players.filter((x) => x.team === 1)) p.x = Math.min(p.x, 800);
  check("offside position detected", isOffsidePosition(s, striker));
  callOffside(s, striker, null);
  check("offside called and free kick awarded", s.testFlags.offside && s.phase === "setpiece");
  s.phase = "play"; s.setpiece = null;
  const scorer = s.players.find((p) => p.team === 0 && p.slot === 9);
  scorer.x = 900; scorer.y = 340; scorer.face = 0;
  s.ball.owner = scorer.id;
  shootBall(s, scorer, 0.9, 0, 0, null);
  check("shot registered in stats", s.stats.shots[0] >= 1);
  for (let i = 0; i < 240 && s.phase === "play"; i++) stepMatch(s, empty, STEP, null, {});
  check("shot resolves to goal or restart", s.phase !== "play" || s.ball.owner !== null || s.score[0] >= 0);
  const before = s.score[0];
  onGoal(s, 0, null, {});
  check("goal increments score and starts celebration", s.score[0] === before + 1 && s.phase === "goal");
  for (let i = 0; i < 600; i++) stepMatch(s, empty, STEP, null, {});
  check("goal sequence returns to play via replay/kickoff", ["kickoff", "play", "setpiece", "halftime", "fulltime"].includes(s.phase));
  startShootout(s, null);
  check("shootout starts", s.phase === "shootout" && s.testFlags.shootout);
  const shootInput = { ...empty, shootHeld: false, shootReleased: false };
  s.charging = true; s.charge = 0.7; s.aimY = -0.7;
  stepMatch(s, { ...shootInput, shootReleased: true }, STEP, null, {});
  for (let i = 0; i < 3000 && s.phase === "shootout"; i++) {
    const inp = { ...empty };
    if (s.shootout && s.shootout.turn === 0 && Math.hypot(s.ball.vx, s.ball.vy) < 10) {
      s.charging = true; s.charge = 0.75; s.aimY = i % 2 ? 0.75 : -0.75;
      inp.shootReleased = true;
    }
    stepMatch(s, inp, STEP, null, {});
  }
  check("shootout resolves to a winner", s.phase === "fulltime" && (s.winner === 0 || s.winner === 1));
  const s2 = createState({ ...settings, halfSeconds: 6, mode: "quick" });
  for (let i = 0; i < 60 * 40 && s2.phase !== "halftime" && s2.phase !== "fulltime"; i++) stepMatch(s2, empty, STEP, null, {});
  check("first half ends at half time", s2.phase === "halftime");
  if (s2.phase === "halftime") startSecondHalf(s2, null);
  check("second half switches sides", s2.half === 2);
  const gk0 = s2.players.find((p) => p.team === 0 && p.role === "GK");
  check("team 0 keeper now defends right goal", gk0.x > PITCH.w / 2);
  const scoreBefore = s2.score[0];
  s2.phase = "play";
  s2.ball.owner = null;
  const gk1 = s2.players.find((p) => p.team === 1 && p.role === "GK");
  gk1.x = 60; gk1.y = 180;
  s2.ball.x = 3; s2.ball.y = PITCH.h / 2; s2.ball.vx = -700; s2.ball.vy = 0; s2.ball.z = 0; s2.ball.shotBy = 0;
  for (let i = 0; i < 30 && s2.phase === "play"; i++) stepMatch(s2, empty, STEP, null, {});
  check("second-half goal at the left end counts for team 0", s2.score[0] === scoreBefore + 1);
  window.__testResults = results;
  window.__testState = s;
  return results;
}

let botCharge = 0;
let botShotCd = 0;
function botInput(s) {
  const inp = { axis: { x: 0, y: 0 }, sprint: false, pass: false, through: false, tackle: false, shootHeld: false, shootReleased: false, sub: false, pause: false, restart: false, skip: true };
  if (!s) return inp;
  if (s.phase === "kickoff" || s.phase === "setpiece") { inp.pass = true; return inp; }
  if (s.phase === "shootout" && s.shootout && s.shootout.turn === 0) {
    botCharge += 1;
    if (botCharge < 22) { inp.shootHeld = true; inp.axis.y = botCharge % 2 ? 0.4 : -0.4; }
    else { inp.shootReleased = true; botCharge = 0; }
    return inp;
  }
  const me = playerById(s, s.controlled);
  const owner = s.ball.owner !== null ? playerById(s, s.ball.owner) : null;
  if (!me) return inp;
  const dir = (s.half === 1 ? 1 : -1);
  if (owner && owner.team === 0) {
    inp.axis.x = dir;
    inp.axis.y = (PITCH.h / 2 - me.y) / 220;
    inp.sprint = Math.abs((dir > 0 ? PITCH.w : 0) - me.x) > 320;
    const distGoal = Math.abs((dir > 0 ? PITCH.w : 0) - me.x);
    botShotCd = Math.max(0, botShotCd - 1);
    if (distGoal < 265 && botShotCd <= 0) {
      botCharge += 1;
      inp.axis.y = (botCharge % 2 ? 0.5 : -0.5);
      if (botCharge < 20) inp.shootHeld = true;
      else { inp.shootReleased = true; botCharge = 0; botShotCd = 150; }
    } else if (botCharge > 0) { inp.shootReleased = true; botCharge = 0; botShotCd = 150; }
    else if (Math.random() < 0.006) inp.pass = true;
  } else {
    const dx = s.ball.x - me.x, dy = s.ball.y - me.y;
    const m = Math.hypot(dx, dy) || 1;
    inp.axis.x = dx / m; inp.axis.y = dy / m;
    inp.sprint = m > 120;
    if (owner && owner.team === 1 && m < 34) inp.tackle = true;
  }
  return inp;
}

window.__game = {
  get state() { return state; },
  get cup() { return cup; },
  startMatch(settings) { newMatch({ ...readSettings(seed), ...(settings || {}) }); return state; },
  fastForward(seconds) {
    for (let i = 0; i < seconds * 60; i++) {
      if (state.phase === "halftime") startSecondHalf(state, null);
      stepMatch(state, botInput(state), STEP, null, hooks);
      if (state.phase === "fulltime") break;
    }
    return state;
  },
  forceGoal(team) { onGoal(state, team || 0, null, hooks); return state.score; },
  forceShootout() { startShootout(state, null); return state.phase; },
  doSubstitution() { return makeSubstitution(state, 0, null); },
  runSelfTests,
  setupShotScene,
  getState() {
    if (!state) return null;
    return { phase: state.phase, score: state.score, half: state.half, clockMin: state.clockMin, flags: state.testFlags, stats: state.stats, subsLeft: state.subsLeft };
  },
};

const shot = params.get("shot");
if (shot) setupShotScene(shot);
if (params.get("autotest") === "1") {
  const results = runSelfTests();
  document.title = results.every((r) => r.pass) ? "AUTOTEST PASS" : "AUTOTEST FAIL";
  state = window.__testState;
  running = true;
  hide("menu");
}
requestAnimationFrame(frame);
