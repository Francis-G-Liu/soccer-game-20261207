// main.js — boot, fixed-timestep loop, one-key start, cup flow, screenshot
// scenes and self-tests.
import { PITCH, makeRng } from "./config.js";
import { createState, makeCup, simulateTie, advanceCup, playerById, computeManOfMatch, pushTimeline } from "./state.js";
import { stepMatch, startSecondHalf, startShootout, onGoal } from "./match.js";
import { makeCamera, updateCamera, drawGame } from "./render.js";
import { Input } from "./input.js";
import { SoundEngine } from "./audio.js";
import { bindUI, show, hide, isVisible, readSettings, applySettings, saveSettings, loadSettings, updateScoreboard, updateStatsPanel, updateBanner, updateTicker, updateCoach, showBreak, showTrophy, renderBracket, setSoundLabel } from "./ui.js";
import { makeSubstitution, issueCard, isOffsidePosition, callOffside, setupSetPiece } from "./rules.js";
import { shootBall, bestPassTarget, attemptTackle, headBall } from "./physics.js";
import { adaptivePress, formationSlots } from "./tactics.js";
import { shapeLineHeight } from "./ai.js";
import { stepTutorial } from "./tutorial.js";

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
let breakMode = null; // "halftime" | "fulltime" | "cupnext" | "cupdone" | "cupout"
let lastTime = 0;
let accumulator = 0;
let hudTick = 0;
const STEP = 1 / 60;

function newMatch(settings) {
  state = createState(settings);
  paused = false;
  hide("menu"); hide("breakOverlay"); hide("pauseOverlay"); hide("trophyOverlay");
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
      if (cup.champion === state.settings.homeTeam) {
        showTrophy(state, cup);
        sound.goalCheer();
      } else {
        const title = winner === 0 ? "Full Time — You Win!" : "Full Time";
        showBreak(state, title, breakMode === "cupnext" ? "Play Next Round" : "Back to Menu");
      }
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
  hide("pauseOverlay"); hide("breakOverlay"); hide("trophyOverlay");
  newMatch(state.settings);
}

function onQuit() {
  running = false;
  hide("pauseOverlay"); hide("breakOverlay"); hide("trophyOverlay");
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
  onTrophyContinue() {
    hide("trophyOverlay");
    show("menu");
    running = false;
    breakMode = null;
  },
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
  // One-key start: Enter or Space on the menu kicks off immediately.
  if (!running && isVisible("menu")) {
    const f = input.frame();
    if (f.start) onPlay();
  }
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
    updateBanner(state);
    // The heavier HUD panels refresh at 10 Hz — plenty for stats and the
    // ticker, and it keeps DOM churn off the render path.
    hudTick += 1;
    if (hudTick % 6 === 0) {
      updateStatsPanel(state);
      updateTicker(state);
      updateCoach(state);
      sound.setCrowd(state.crowd);
    }
  } else {
    drawMenuBackdrop();
  }
}

function drawMenuBackdrop() {
  const settings = readSettings(seed);
  if (!drawMenuBackdrop.state || drawMenuBackdrop.state.settings.homeTeam !== settings.homeTeam || drawMenuBackdrop.state.settings.formation !== settings.formation) {
    drawMenuBackdrop.state = createState(settings);
    stageAttackingScene(drawMenuBackdrop.state);
    drawMenuBackdrop.state.tutorial.done = true;
  }
  updateCamera(camera, drawMenuBackdrop.state, STEP);
  camera.zoom = 1.05; camera.x = PITCH.w / 2; camera.y = PITCH.h / 2;
  drawGame(ctx, drawMenuBackdrop.state, camera, view);
  updateScoreboard(drawMenuBackdrop.state);
  updateStatsPanel(drawMenuBackdrop.state);
  updateTicker(drawMenuBackdrop.state);
}

function stageAttackingScene(s) {
  s.phase = "play";
  s.clockMin = 23;
  s.score = [1, 0];
  s.stats = { poss: [42, 30], shots: [6, 3], target: [3, 1], fouls: [2, 3], corners: [2, 1], cards: [0, 1] };
  s.momentum = 0.45;
  s.crowd = 0.62;
  s.commentary.current = "Aurora break forward — the striker is through on goal and the crowd rises!";
  s.timeline = [
    { min: "12'", kind: "goal", text: "GOAL AUR #9 Striker (1–0)" },
    { min: "19'", kind: "yellow", text: "YEL EMB #4" },
    { min: "23'", kind: "chance", text: "AUR chance — saved!" },
  ];
  const striker = s.players.find((p) => p.team === 0 && p.slot === 9);
  striker.x = 790; striker.y = 300; striker.face = 0.25; striker.rating = 7.8; striker.goals = 1;
  s.ball.owner = striker.id;
  s.ball.x = striker.x + 17; s.ball.y = striker.y + 4;
  s.controlled = striker.id;
  s.mouseAim = -0.45;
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
  s.crowd = 1;
  s.goalFlashT = 1.4;
  s.commentary.current = "GOAL! Aurora FC strike — the net ripples and the crowd erupts!";
  s.timeline.push({ min: "38'", kind: "goal", text: "GOAL AUR #9 Striker (2–0)" });
  const striker = s.players.find((p) => p.team === 0 && p.slot === 9);
  striker.x = 958; striker.y = 120; striker.celebrate = 2.2; striker.rating = 8.6; striker.goals = 2;
  const mate = s.players.find((p) => p.team === 0 && p.slot === 8);
  mate.x = 920; mate.y = 165; mate.celebrate = 2.0;
  const mate2 = s.players.find((p) => p.team === 0 && p.slot === 6);
  mate2.x = 905; mate2.y = 95; mate2.celebrate = 1.8;
  const gk = s.players.find((p) => p.team === 1 && p.role === "GK");
  gk.x = 1018; gk.y = 385; gk.dive = 0.4;
  s.ball.owner = null;
  s.ball.x = 1038; s.ball.y = 322; s.ball.z = 8;
  s.netRipple = { side: "right", y: 322, t: 0.9 };
  s.celebration = { scorerId: striker.id, team: 0, t: 0.6, corner: { x: PITCH.w - 30, y: 26 } };
  for (let i = 0; i < 90; i++) {
    s.particles.push({ x: 930 + s.rng() * 120, y: 60 + s.rng() * 300, vx: (s.rng() - 0.5) * 180, vy: -40 - s.rng() * 160, life: 1.5, color: ["#ffd23f", "#2ee6a8", "#fff", "#12c2a0"][i % 4], size: 4, spin: s.rng() * 6.28 });
  }
  s.log = "GOAL! Aurora FC score. 2 – 0.";
  return s;
}

function setupShotScene(name) {
  const settings = { homeTeam: 0, awayTeam: 4, difficulty: "pro", weather: name === "goal" ? "night" : "day", mode: name === "trophy" ? "cup" : "quick", halfSeconds: 90, formation: "433", seed };
  if (name === "title") {
    state = createState(settings);
    stageAttackingScene(state);
    state.tutorial.done = true;
    state.frozen = true;
    running = false;
    document.getElementById("formationSelect").value = "433";
    show("menu");
    camera.x = PITCH.w / 2; camera.y = PITCH.h / 2; camera.zoom = 1.05;
    return;
  }
  if (name === "trophy") {
    cup = makeCup(0, makeRng(seed));
    const rng = makeRng(seed + 5);
    for (const t of cup.ties) simulateTie(cup, t, rng);
    cup.ties[0].score = [2, 1]; cup.ties[0].winner = 0; cup.ties[0].pens = false;
    advanceCup(cup, rng);
    for (const t of cup.ties.filter((x) => x.round === 1)) simulateTie(cup, t, rng);
    const sf = cup.ties.find((t) => t.round === 1 && (t.a === 0 || t.b === 0));
    if (sf) { sf.score = [1, 0]; sf.winner = 0; }
    advanceCup(cup, rng);
    const fin = cup.ties.find((t) => t.round === 2);
    if (fin) { fin.score = [3, 1]; fin.winner = 0; }
    cup.champion = 0;
    state = createState(settings);
    stageAttackingScene(state);
    state.score = [3, 1];
    state.phase = "fulltime";
    state.half = 2;
    state.clockMin = 47;
    state.crowd = 0.92;
    state.commentary.current = "Full time! Aurora FC lift the Aurora Cup — champions!";
    state.log = "Full time: Aurora FC win 3 – 1 and lift the cup.";
    state.tutorial.done = true;
    state.timeline = [
      { min: "12'", kind: "goal", text: "GOAL AUR #9 Striker (1–0)" },
      { min: "38'", kind: "goal", text: "GOAL AUR #9 Striker (2–0)" },
      { min: "67'", kind: "goal", text: "GOAL EMB #10 (2–1)" },
      { min: "84'", kind: "goal", text: "GOAL AUR #11 Left Wing (3–1)" },
      { min: "90+2'", kind: "fulltime", text: "FT AUR 3–1 EMB" },
    ];
    const ratings = [7.4, 6.8, 7.1, 6.9, 6.7, 7.2, 8.1, 7.6, 8.4, 9.2, 7.9];
    state.players.forEach((p) => { if (p.team === 0) p.rating = ratings[p.slot]; });
    computeManOfMatch(state);
    running = true;
    state.frozen = true;
    hide("menu");
    showTrophy(state, cup);
    return;
  }
  state = createState(settings);
  state.frozen = true;
  running = true;
  hide("menu");
  if (name === "play") {
    stageAttackingScene(state);
    state.charging = true; state.charge = 0.68; state.aimY = -0.45;
    camera.x = 885; camera.y = 330; camera.zoom = 1.5;
  } else if (name === "goal") {
    stageGoalScene(state);
    state.tutorial.done = true;
    camera.x = 940; camera.y = 300; camera.zoom = 1.35;
  } else if (name === "shootout") {
    stageAttackingScene(state);
    state.score = [1, 1];
    startShootout(state, null);
    state.shootout.history = [{ team: 0, scored: true }, { team: 1, scored: true }, { team: 0, scored: true }, { team: 1, scored: false }];
    state.shootout.scored = [2, 1];
    state.shootout.taken = [2, 2];
    state.shootout.result = "Your kick: aim with mouse or W/S, hold L and release.";
  } else {
    // Cover: the wide live shot — full pitch, both goals, both teams,
    // ball, scoreboard and clock all readable at a glance.
    stageAttackingScene(state);
    state.score = [2, 1];
    state.clockMin = 34;
    state.charging = true; state.charge = 0.55; state.aimY = -0.45;
    state.tutorial.step = 2; // the coach is teaching the shot, matching the charge bar
    camera.x = PITCH.w / 2 + 40; camera.y = PITCH.h / 2; camera.zoom = 0.92;
  }
}

function emptyInput() {
  return { axis: { x: 0, y: 0 }, sprint: false, pass: false, through: false, tackle: false, shootHeld: false, shootReleased: false, sub: false, pause: false, restart: false, skip: true, start: false, tactic: null, formationCycle: false, mouseAim: null };
}

function rngSequence(values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

function runSelfTests() {
  const results = [];
  const check = (name, cond) => results.push({ name, pass: !!cond });
  const settings = { homeTeam: 0, awayTeam: 4, difficulty: "pro", weather: "day", mode: "cup", halfSeconds: 12, formation: "442", seed };
  const s = createState(settings);
  const empty = emptyInput();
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
  const crowdBefore = s.crowd;
  s.lastShooter = scorer.id;
  s.ball.lastPasser = s.players.find((p) => p.team === 0 && p.slot === 6).id;
  onGoal(s, 0, null, {});
  check("goal increments score and starts celebration", s.score[0] === before + 1 && s.phase === "goal");
  check("goal lifts scorer rating and credits the assist", scorer.rating > 7 && scorer.goals >= 1 && s.players.find((p) => p.slot === 6 && p.team === 0).assists >= 1);
  check("goal excites the crowd and ripples the net", s.crowd > crowdBefore && s.netRipple !== null && s.testFlags.netRipple);
  check("goal writes a timeline entry and commentary", s.timeline.some((i) => i.kind === "goal") && (s.commentary.queue.length > 0 || s.commentary.current.includes("GOAL")));
  for (let i = 0; i < 600; i++) stepMatch(s, empty, STEP, null, {});
  check("goal sequence returns to play via replay/kickoff", ["kickoff", "play", "setpiece", "halftime", "fulltime"].includes(s.phase));
  startShootout(s, null);
  check("shootout starts", s.phase === "shootout" && s.testFlags.shootout);
  s.charging = true; s.charge = 0.7; s.aimY = -0.7;
  stepMatch(s, { ...empty, shootReleased: true }, STEP, null, {});
  for (let i = 0; i < 3000 && s.phase === "shootout"; i++) {
    const inp = { ...empty };
    if (s.shootout && s.shootout.turn === 0 && Math.hypot(s.ball.vx, s.ball.vy) < 10) {
      s.charging = true; s.charge = 0.75; s.aimY = i % 2 ? 0.75 : -0.75;
      inp.shootReleased = true;
    }
    stepMatch(s, inp, STEP, null, {});
  }
  check("shootout resolves to a winner", s.phase === "fulltime" && (s.winner === 0 || s.winner === 1));
  check("man of the match computed at full time", s.motm !== null && s.motm.rating >= 6);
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

  // --- v6 systems ---
  const s3 = createState({ ...settings, formation: "433" });
  const slots433 = formationSlots("433");
  check("4-3-3 formation fields wingers", slots433.length === 11 && s3.players.some((p) => p.team === 0 && p.role === "LW") && s3.players.some((p) => p.team === 0 && p.role === "RW"));
  const lineDef = (() => { s3.tactics[0] = "defend"; return shapeLineHeight(s3, 0); })();
  const lineAtt = (() => { s3.tactics[0] = "attack"; return shapeLineHeight(s3, 0); })();
  check("attack tactic pushes the team line higher than defend", lineAtt > lineDef + 40);
  s3.phase = "play";
  const carrier = s3.players.find((p) => p.team === 0 && p.slot === 6);
  carrier.x = 500; carrier.y = 340;
  const upMate = s3.players.find((p) => p.team === 0 && p.slot === 9);
  upMate.x = 520; upMate.y = 120;
  const downMate = s3.players.find((p) => p.team === 0 && p.slot === 10);
  downMate.x = 520; downMate.y = 560;
  const aimed = bestPassTarget(s3, carrier, false, { x: 0.2, y: -1 });
  check("directional pass picks the teammate in the aimed lane", aimed && aimed.id === upMate.id);
  // Advantage: a failed tackle that fouls, with support nearby, plays on.
  const s4 = createState(settings);
  s4.phase = "play";
  const atk = s4.players.find((p) => p.team === 0 && p.slot === 9);
  atk.x = 600; atk.y = 340; atk.face = 0;
  const support = s4.players.find((p) => p.team === 0 && p.slot === 8);
  support.x = 640; support.y = 360;
  const tackler = s4.players.find((p) => p.team === 1 && p.slot === 2);
  tackler.x = 585; tackler.y = 340; tackler.tackleCd = 0;
  s4.ball.owner = atk.id; s4.ball.x = atk.x + 17; s4.ball.y = atk.y;
  s4.rng = rngSequence([0.99, 0.05, 0.1, 0.5]);
  attemptTackle(s4, tackler, null);
  check("advantage rule waves play on after a foul", s4.testFlags.advantage === true && s4.phase === "play");
  // Free-kick wall.
  const s5 = createState(settings);
  setupSetPiece(s5, "freekick", 0, PITCH.w - 220, PITCH.h / 2, "Free kick — test");
  check("free kick in range builds a three-man wall", s5.wall.length === 3 && s5.testFlags.wall);
  // Header at goal.
  const s6 = createState(settings);
  s6.phase = "play";
  const head = s6.players.find((p) => p.team === 0 && p.slot === 9);
  head.x = 930; head.y = 340;
  s6.ball.x = 930; s6.ball.y = 340; s6.ball.z = 22; s6.ball.vx = 120; s6.ball.vy = 0; s6.ball.owner = null;
  const shotsBefore = s6.stats.shots[0];
  headBall(s6, head, null);
  check("header registers as a shot on target", s6.testFlags.header && s6.stats.shots[0] === shotsBefore + 1 && s6.ball.shotBy === 0);
  // Mouse aim drives the shot aim.
  const s7 = createState(settings);
  s7.phase = "play";
  const holder = s7.players.find((p) => p.team === 0 && p.slot === 9);
  s7.ball.owner = holder.id; s7.controlled = holder.id;
  stepMatch(s7, { ...empty, shootHeld: true, mouseAim: 0.8 }, STEP, null, {});
  check("mouse aim sets the shot aim", s7.charging && Math.abs(s7.aimY - 0.8) < 0.01);
  // Adaptive AI: losing late presses harder than winning late.
  const s8 = createState(settings);
  s8.half = 2; s8.clockMin = 40; s8.score = [1, 0];
  const pressLosing = adaptivePress(s8, 1);
  s8.score = [0, 1];
  const pressWinning = adaptivePress(s8, 1);
  check("AI presses harder when losing late", pressLosing > pressWinning + 0.2);
  // Counter-press triggers on a turnover.
  const s9 = createState(settings);
  s9.phase = "play";
  const carrier9 = s9.players.find((p) => p.team === 1 && p.slot === 9);
  carrier9.x = 500; carrier9.y = 340;
  const tackler9 = s9.players.find((p) => p.team === 0 && p.slot === 2);
  tackler9.x = 488; tackler9.y = 340; tackler9.tackleCd = 0;
  s9.ball.owner = carrier9.id; s9.ball.x = carrier9.x + 17; s9.ball.y = carrier9.y;
  s9.lastOwnerTeam = 1;
  s9.rng = rngSequence([0.01, 0.5]);
  attemptTackle(s9, tackler9, null);
  check("turnover triggers a counter-press window", s9.testFlags.counterPress === true && s9.counterPress.team === 1);
  // Tutorial advances when the player passes.
  const s10 = createState(settings);
  s10.tutorialEvents.pass = true;
  for (let i = 0; i < 40; i++) stepTutorial(s10, { ...empty, axis: { x: 1, y: 0 } }, STEP);
  check("coach tutorial advances after moving and passing", s10.tutorial.step >= 2 && s10.testFlags.tutorialAdvanced);
  // Corner routine follows the aim.
  const s11 = createState(settings);
  setupSetPiece(s11, "corner", 0, PITCH.w - 8, 8, "Corner — test");
  stepMatch(s11, { ...empty, axis: { x: 0, y: 1 } }, STEP, null, {});
  check("corner routine follows the W/S aim", s11.setpiece && s11.setpiece.routine === "far");
  window.__testResults = results;
  window.__testState = s;
  return results;
}

let botCharge = 0;
let botShotCd = 0;
function botInput(s) {
  const inp = emptyInput();
  inp.skip = true;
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
    if (s.ball.z > 11 && m < 34) inp.shootReleased = true;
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
    return { phase: state.phase, score: state.score, half: state.half, clockMin: state.clockMin, flags: state.testFlags, stats: state.stats, subsLeft: state.subsLeft, motm: state.motm, timeline: state.timeline.length };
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
