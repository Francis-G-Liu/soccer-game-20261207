// Aurora Cup Soccer — entry point: menus, cup bracket, settings,
// the fixed-timestep loop and the bridge between input, match and render.
import { TEAMS, FORMATIONS, DIFFICULTY, TACTICS, WEATHERS, VIEW, clamp } from './config.js';
import { createMatch, stepMatch, startShootout } from './match.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { makeCamera, updateCamera, drawScene, screenToWorld } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const sound = new SoundBank();
const cam = makeCamera();

const saved = JSON.parse(localStorage.getItem('aurora-cup-settings') || '{}');
const settings = {
  team: saved.team ?? 0, difficulty: saved.difficulty || 'pro', formation: saved.formation || '4-4-2',
  tactic: saved.tactic || 'balanced', weather: saved.weather || 'night', matchMinutes: saved.matchMinutes || 4,
  sound: saved.sound !== false, mode: 'friendly',
};
function persist() { localStorage.setItem('aurora-cup-settings', JSON.stringify(settings)); }

let state = null;
let screen = 'menu'; // menu | match | cup | result
let paused = false;
let cup = null;
let lastTs = 0, acc = 0, elapsed = 0;
const STEP = 1 / 60;

function weatherObj() { return WEATHERS.find((w) => w.id === settings.weather) || WEATHERS[1]; }

function newMatch(awayIdx, knockout) {
  const home = TEAMS[settings.team];
  const away = TEAMS[awayIdx ?? ((settings.team + 1 + Math.floor(Math.random() * (TEAMS.length - 1))) % TEAMS.length)];
  state = createMatch({
    home, away, difficulty: settings.difficulty, formation: settings.formation, tactic: settings.tactic,
    weather: settings.weather, weatherObj: weatherObj(), matchMinutes: settings.matchMinutes,
    knockout: !!knockout, seed: (Date.now() % 100000) + 7, cup: cup ? { round: cup.round } : null,
  });
  cam.x = 0; cam.y = 0; paused = false;
  screen = 'match';
  showPanel(null);
  sound.ensure(); sound.whistle();
}

function startCup() {
  const others = TEAMS.map((t, i) => i).filter((i) => i !== settings.team);
  cup = { round: 0, opponents: [others[0], others[2], others[4]], results: [], champion: false };
  newMatch(cup.opponents[0], true);
}

function onMatchEnd() {
  screen = 'result';
  const won = state.winner && state.winner.idx === 0;
  if (cup) {
    cup.results.push({ round: cup.round, score: `${state.teams[0].score}–${state.teams[1].score}`, won });
    if (won && cup.round < 2) { cup.round++; }
    else if (won) cup.champion = true;
  }
  renderResult(won);
  showPanel('result');
}

function drainEvents() {
  if (!state) return;
  for (const e of state.events) {
    if (!settings.sound) continue;
    if (e.type === 'kick') sound.kick(e.power);
    else if (e.type === 'whistle') sound.whistle(e.long);
    else if (e.type === 'goal') sound.roar();
    else if (e.type === 'post') sound.post();
    else if (e.type === 'card') sound.card();
    else if (e.type === 'save') sound.crowdLevel(0.8);
  }
  state.events.length = 0;
  if (settings.sound) sound.crowdLevel(state.crowdHeat);
}

function attractStep(dtReal) {
  // Menu backdrop: a live AI-vs-AI exhibition match behind the panels.
  if (!state) {
    state = createMatch({
      home: TEAMS[settings.team], away: TEAMS[(settings.team + 1) % TEAMS.length],
      difficulty: settings.difficulty, formation: settings.formation, tactic: settings.tactic,
      weather: settings.weather, weatherObj: weatherObj(), matchMinutes: 6, knockout: false, seed: 4242,
    });
  }
  acc += dtReal;
  while (acc >= STEP) {
    stepMatch(state, input, STEP);
    acc -= STEP;
    input.endFrame();
    if (state.ended) { state = null; acc = 0; break; }
  }
  if (state) { state.events.length = 0; updateCamera(cam, state.ball, dtReal); }
}

function frame(ts) {
  requestAnimationFrame(frame);
  const dtReal = Math.min(0.1, (ts - lastTs) / 1000 || 0);
  lastTs = ts; elapsed += dtReal;
  if ((screen === 'menu' || screen === 'cup') && !paused) attractStep(dtReal);
  if (screen === 'match' && state && !paused) {
    acc += dtReal;
    while (acc >= STEP) {
      const w = screenToWorld(cam, input.mouse.x, input.mouse.y);
      state.aimWorldY = clamp(w.y, -20, 20);
      stepMatch(state, input, STEP);
      acc -= STEP;
      if (input.hit('p', 'escape')) { paused = true; showPanel('pause'); }
      input.endFrame();
      if (state.ended) { onMatchEnd(); break; }
    }
    drainEvents();
    updateCamera(cam, state.ball, dtReal);
  } else if (state) {
    updateCamera(cam, state.ball, dtReal * 0.4);
    input.endFrame();
  }
  if (state) drawScene(ctx, cam, state, elapsed, input);
  else drawMenuBackdrop();
}

function drawMenuBackdrop() {
  const w = weatherObj();
  ctx.fillStyle = w.sky; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = w.grassB; ctx.fillRect(0, 150, VIEW.w, VIEW.h - 150);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
  ctx.strokeRect(90, 190, VIEW.w - 180, VIEW.h - 260);
  ctx.beginPath(); ctx.moveTo(VIEW.w / 2, 190); ctx.lineTo(VIEW.w / 2, VIEW.h - 70); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(VIEW.w / 2, VIEW.h / 2 + 60, 110, 60, 0, 0, Math.PI * 2); ctx.stroke();
}

// ---------- DOM panels ----------
const panels = { menu: document.getElementById('menu'), pause: document.getElementById('pause'), result: document.getElementById('result'), cup: document.getElementById('cup'), help: document.getElementById('help') };
function showPanel(name) {
  for (const [k, el] of Object.entries(panels)) el.style.display = k === name ? 'flex' : 'none';
}
function el(id) { return document.getElementById(id); }

function refreshMenu() {
  el('team-name').textContent = TEAMS[settings.team].name;
  el('team-kit').style.background = TEAMS[settings.team].shirt;
  el('team-rating').textContent = `Rating ${TEAMS[settings.team].rating}`;
  el('diff-label').textContent = DIFFICULTY[settings.difficulty].label;
  el('formation-label').textContent = settings.formation;
  el('tactic-label').textContent = TACTICS[settings.tactic].label;
  el('weather-label').textContent = weatherObj().label;
  el('length-label').textContent = `${settings.matchMinutes} min match`;
  el('sound-label').textContent = settings.sound ? 'Sound: On' : 'Sound: Off';
  persist();
}

function cycle(key, values) {
  const i = values.indexOf(settings[key]);
  settings[key] = values[(i + 1) % values.length];
  sound.ensure(); sound.ui(); refreshMenu();
}

el('team-prev').onclick = () => { settings.team = (settings.team + TEAMS.length - 1) % TEAMS.length; sound.ensure(); sound.ui(); refreshMenu(); };
el('team-next').onclick = () => { settings.team = (settings.team + 1) % TEAMS.length; sound.ensure(); sound.ui(); refreshMenu(); };
el('diff-btn').onclick = () => cycle('difficulty', Object.keys(DIFFICULTY));
el('formation-btn').onclick = () => cycle('formation', Object.keys(FORMATIONS));
el('tactic-btn').onclick = () => cycle('tactic', Object.keys(TACTICS));
el('weather-btn').onclick = () => cycle('weather', WEATHERS.map((w) => w.id));
el('length-btn').onclick = () => cycle('matchMinutes', [2, 4, 6]);
el('sound-btn').onclick = () => { settings.sound = !settings.sound; sound.enabled = settings.sound; refreshMenu(); };
el('play-btn').onclick = () => { cup = null; newMatch(null, false); };
el('cup-btn').onclick = () => { renderCup(); showPanel('cup'); screen = 'cup'; };
el('cup-start').onclick = () => startCup();
el('cup-back').onclick = () => { showPanel('menu'); screen = 'menu'; };
el('help-btn').onclick = () => showPanel('help');
el('help-back').onclick = () => showPanel('menu');
el('resume-btn').onclick = () => { paused = false; showPanel(null); };
el('restart-btn').onclick = () => { paused = false; newMatch(state ? state.teams[1].def === TEAMS[settings.team] ? 1 : TEAMS.indexOf(state.teams[1].def) : null, !!cup); };
el('quit-btn').onclick = () => { paused = false; screen = 'menu'; state = null; showPanel('menu'); };
el('result-menu').onclick = () => { screen = 'menu'; state = null; cup = null; showPanel('menu'); };
el('result-next').onclick = () => {
  if (cup && !cup.champion && cup.results[cup.results.length - 1]?.won) newMatch(cup.opponents[cup.round], true);
  else if (cup) { renderCup(); showPanel('cup'); screen = 'cup'; }
  else newMatch(null, false);
};

function renderCup() {
  const rounds = ['Quarter-final', 'Semi-final', 'FINAL'];
  const names = cup ? cup.opponents : [1, 3, 5].map((i) => (settings.team + i) % TEAMS.length);
  el('cup-bracket').innerHTML = rounds.map((r, i) => {
    const res = cup?.results[i];
    const opp = TEAMS[names[i]];
    const status = res ? (res.won ? `Won ${res.score}` : `Lost ${res.score}`) : i === (cup?.round ?? 0) ? 'Up next' : 'Locked';
    return `<div class="cup-row ${res?.won ? 'won' : ''}"><span class="cup-round">${r}</span><span class="cup-vs">${TEAMS[settings.team].short} vs ${opp.short} — ${opp.name}</span><span class="cup-status">${status}</span></div>`;
  }).join('') + (cup?.champion ? '<div class="cup-champion">🏆 GOLD CUP CHAMPIONS 🏆</div>' : '');
}

function renderResult(won) {
  const [a, b] = state.teams;
  el('result-title').textContent = cup?.champion ? '🏆 GOLD CUP CHAMPIONS!' : won ? 'VICTORY!' : state.winner ? 'FULL TIME' : 'DRAW';
  el('result-score').textContent = `${a.def.name} ${a.score} – ${b.score} ${b.def.name}`;
  const poss = a.stats.possession + b.stats.possession || 1;
  el('result-stats').innerHTML = [
    ['Possession', `${Math.round(a.stats.possession / poss * 100)}%`, `${Math.round(b.stats.possession / poss * 100)}%`],
    ['Shots', a.stats.shots, b.stats.shots], ['On target', a.stats.onTarget, b.stats.onTarget],
    ['Fouls', a.stats.fouls, b.stats.fouls], ['Corners', a.stats.corners, b.stats.corners],
  ].map((r) => `<div class="stat-row"><span>${r[1]}</span><span class="stat-name">${r[0]}</span><span>${r[2]}</span></div>`).join('');
  el('result-next').textContent = cup ? (cup.champion ? 'View the bracket' : won ? 'Next round' : 'Cup run over — view bracket') : 'Play again';
  if (cup) renderCup();
}

window.addEventListener('keydown', (e) => {
  if (screen === 'menu' && (e.key === 'Enter' || e.key === ' ')) { cup = null; newMatch(null, false); }
  if (screen === 'match' && paused && (e.key === 'p' || e.key === 'Escape')) { paused = false; showPanel(null); }
  sound.ensure();
});

// Test / screenshot hooks: drive real gameplay states for validation captures.
window.AURORA = {
  start: (opts = {}) => { Object.assign(settings, opts); cup = null; newMatch(opts.away ?? 1, !!opts.knockout); return 'started'; },
  startCup: () => { startCup(); return 'cup'; },
  state: () => state ? { phase: state.phase, score: [state.teams[0].score, state.teams[1].score], clock: state.clock, half: state.half, ended: state.ended, winner: state.winner?.def.short || null, ball: { x: state.ball.x, y: state.ball.y } } : null,
  forceGoal: () => {
    if (!state) return 'no match';
    state.phase = 'play'; state.setpiece = null;
    const fw = state.teams[0].players[9];
    const gk = state.teams[1].players[0];
    gk.x = 50.5; gk.y = -3.6; // keeper drawn to the near post
    fw.x = 36; fw.y = 3.4; state.ball.x = 36.6; state.ball.y = 3.4; state.ball.z = 0;
    state.ball.vx = 31; state.ball.vy = -0.5; state.ball.vz = 1.6; state.ball.owner = null;
    state.ball.shotBy = fw; state.ball.shotTeam = state.teams[0]; state.teams[0].stats.shots++;
    state.controlled = fw;
    return 'shot away';
  },
  stagePlay: () => {
    if (!state) return 'no match';
    state.phase = 'play'; state.setpiece = null; state.clock = 38; state.half = 1;
    const spots = [
      [0, 9, 18, -3], [0, 10, 26, 9], [0, 7, 8, 6], [0, 8, 12, -11], [0, 6, -2, -2], [0, 5, -8, 14],
      [1, 3, 30, 2], [1, 4, 34, -8], [1, 6, 22, 12], [1, 7, 14, -5], [1, 9, 4, -14],
    ];
    for (const [ti, pi, x, y] of spots) { const p = state.teams[ti].players[pi]; p.x = x; p.y = y; }
    const carrier = state.teams[0].players[9];
    state.ball.owner = carrier; state.ball.x = carrier.x + 0.6; state.ball.y = carrier.y; state.ball.z = 0;
    state.controlled = carrier;
    state.teams[0].score = 1; state.teams[1].score = 1;
    state.teams[0].stats.shots = 7; state.teams[1].stats.shots = 5;
    state.teams[0].stats.onTarget = 3; state.teams[1].stats.onTarget = 2;
    state.teams[0].stats.possession = 140; state.teams[1].stats.possession = 110;
    return 'staged';
  },
  fastForward: (seconds) => {
    if (!state) return 'no match';
    const steps = Math.floor(seconds * 60);
    for (let i = 0; i < steps && !state.ended; i++) { stepMatch(state, input, STEP); }
    drainEvents();
    if (state.ended && screen === 'match') onMatchEnd();
    return window.AURORA.state();
  },
  toShootout: () => { if (state) { state.teams[0].score = 1; state.teams[1].score = 1; startShootout(state); } return 'shootout'; },
  showCup: () => { if (!cup) { cup = { round: 1, opponents: [1, 3, 5].map((i) => (settings.team + i) % TEAMS.length), results: [{ round: 0, score: '2–1', won: true }], champion: false }; } if (state) { state.banner = ''; state.bannerT = 0; } renderCup(); showPanel('cup'); screen = 'cup'; return 'cup shown'; },
  showResult: () => { if (state) { state.teams[0].score = 2; state.teams[1].score = 1; state.winner = state.teams[0]; state.ended = true; onMatchEnd(); } return 'result'; },
  setClock: (mins) => { if (state) state.clock = mins; return 'clock set'; },
};

refreshMenu();
showPanel('menu');
requestAnimationFrame(frame);
