// main.js — Verdant Derby's entry point. Boots the canvas, runs the fixed-
// step match loop, routes menu clicks and keys between the title (mode and
// difficulty), pause and full-time panels, and renders the stadium through
// the broadcast camera: pitch, players, ball, replay ghost, then the HUD.
// Screenshot queries (?shot=play&seed=1) stage frozen scenes.

import { drawStadium, drawPitch, drawGoal, drawOffsideLine } from './pitch.js';
import { drawPlayer } from './players.js';
import { drawBall, drawReplayGhost } from './ball.js';
import { createWorld, startMatch, setDifficulty, setMode, stepMatch, stageShot, shootoutShoot } from './match.js';
import { applyCupOpponent, createCup } from './cup.js';
import {
  drawScoreboard, drawStatsPanel, drawRosterPanel, drawBanner, drawReplayTag,
  drawMeters, drawAim, drawControlsHint, drawShootout, drawTouchControls,
  drawTitle, drawPause, drawFullTime, drawParticles,
  titleButtons, pauseButtons, fulltimeButtons,
} from './hud.js';
import { attachInput, clearFrameInput, mouse, touch, wasPressed, pointInRect, VIEW_W, VIEW_H } from './input.js';
import { seedFromUrl, shotModeFromUrl } from './rng.js';
import { initAudio, playClick, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - VIEW_W * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - VIEW_H * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

attachInput(canvas);

const world = createWorld(seedFromUrl(), 'pro');
world.touchAim = false;
const shotMode = shotModeFromUrl();
if (shotMode) stageShot(world, shotMode);

const statusEl = document.getElementById('status');
function announce(text) { if (statusEl) statusEl.textContent = text; }
announce('Verdant Derby title screen. Choose a mode and difficulty, then kick off.');

function kickOffFromTitle() {
  if (world.mode === 'cup' && (world.cup.champion || world.cup.eliminated)) {
    world.cup = createCup();
  }
  startMatch(world);
  announce('Match started.');
}

function handleMenuInput() {
  if (wasPressed('m')) { initAudio(); toggleMute(); }
  if (mouse.clicked || wasPressed('enter')) initAudio();
  world.touchAim = touch.active && (touch.joyX !== 0 || touch.joyY !== 0);

  if (world.state === 'title') {
    if (wasPressed('1')) { setDifficulty(world, 'amateur'); playClick(); }
    if (wasPressed('2')) { setDifficulty(world, 'pro'); playClick(); }
    if (wasPressed('3')) { setDifficulty(world, 'legend'); playClick(); }
    if (wasPressed('c')) { setMode(world, world.mode === 'cup' ? 'exhibition' : 'cup'); playClick(); }
    if (wasPressed('enter')) { kickOffFromTitle(); return; }
    if (mouse.clicked) {
      for (const b of titleButtons()) {
        if (!pointInRect(mouse.x, mouse.y, b.rect)) continue;
        playClick();
        if (b.id === 'kickoff') kickOffFromTitle();
        else if (b.id.startsWith('mode-')) setMode(world, b.id.replace('mode-', ''));
        else setDifficulty(world, b.id.replace('diff-', ''));
      }
    }
    return;
  }

  if (world.state === 'pause') {
    if (wasPressed('p') || wasPressed('esc')) { world.state = world.pausedFrom ?? 'play'; return; }
    if (mouse.clicked) {
      for (const b of pauseButtons()) {
        if (!pointInRect(mouse.x, mouse.y, b.rect)) continue;
        playClick();
        if (b.id === 'resume') world.state = world.pausedFrom ?? 'play';
        else if (b.id === 'restart') startMatch(world);
        else { world.state = 'title'; stageShotTitle(world); }
      }
    }
    return;
  }

  if (world.state === 'fulltime') {
    if (wasPressed('enter')) { playAgain(); return; }
    if (mouse.clicked) {
      for (const b of fulltimeButtons(world)) {
        if (!pointInRect(mouse.x, mouse.y, b.rect)) continue;
        playClick();
        if (b.id === 'again') playAgain();
        else { world.state = 'title'; stageShotTitle(world); }
      }
    }
    return;
  }

  if (['play', 'kickoff', 'restart', 'goal', 'halftime', 'pens'].includes(world.state)
      && (wasPressed('p') || wasPressed('esc'))) {
    world.pausedFrom = world.state;
    world.state = 'pause';
  }
}

function playAgain() {
  if (world.mode === 'cup') {
    if (world.cupOutcome === 'champion' || world.cupOutcome === 'out') {
      world.cup = createCup();
    }
    applyCupOpponent(world);
  }
  startMatch(world);
  announce('Match started.');
}

function stageShotTitle(w) {
  // Back to a clean kickoff formation behind the title panel.
  const keepDifficulty = w.difficulty;
  const keepMode = w.mode;
  const keepCup = w.cup;
  const fresh = createWorld(w.seed, keepDifficulty);
  fresh.mode = keepMode;
  fresh.cup = keepCup;
  if (keepMode === 'cup') applyCupOpponent(fresh);
  w.comets = fresh.comets;
  w.wolves = fresh.wolves;
  w.benchComets = fresh.benchComets;
  w.benchWolves = fresh.benchWolves;
  w.players = fresh.players;
  w.ball = fresh.ball;
  w.teams = fresh.teams;
  w.score = fresh.score;
  w.clock = 0;
  w.half = 1;
  w.phase = 'first';
  w.scorers = [];
  w.banner = null;
  w.particles = [];
  w.pens = null;
  w.winner = null;
  w.controlled = fresh.controlled;
  w.state = 'title';
}

function render() {
  drawStadium(ctx, world.time, world.crowdExcitement, world.seed);
  // The broadcast camera: a gentle follow-and-zoom toward the ball. The
  // stadium backdrop stays put; the pitch layer breathes.
  const cam = world.camera;
  ctx.save();
  ctx.translate(640, 360);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawPitch(ctx);
  if (world.offsideFlash) drawOffsideLine(ctx, world.offsideFlash.x);
  if (world.netRipple.left > 0) drawGoal(ctx, 'left', world.netRipple.left);
  if (world.netRipple.right > 0) drawGoal(ctx, 'right', world.netRipple.right);
  drawAim(ctx, world);
  const sorted = [...world.players].filter((p) => p.active).sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    const showName = world.ball.owner === p || p.controlled;
    drawPlayer(ctx, p, world.teams[p.team], world.time, showName);
  }
  drawBall(ctx, world.ball);
  if (world.replay && world.state === 'goal') {
    const t01 = Math.min(1, world.replay.t / 1.4);
    drawReplayGhost(ctx, world.replay.trail, t01);
  }
  drawParticles(ctx, world.particles);
  ctx.restore();

  drawScoreboard(ctx, world);
  drawStatsPanel(ctx, world);
  drawRosterPanel(ctx, world);
  drawReplayTag(ctx, world);
  if (world.state === 'pens') drawShootout(ctx, world);
  drawBanner(ctx, world);
  drawMeters(ctx, world);
  drawControlsHint(ctx, world);
  drawTouchControls(ctx, touch);
  if (world.state === 'title') drawTitle(ctx, world);
  else if (world.state === 'pause') drawPause(ctx);
  else if (world.state === 'fulltime') drawFullTime(ctx, world);
}

const STEP = 1 / 120;
let accumulator = 0;
let lastTime = performance.now();
let firstFrameDone = false;

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min((now - lastTime) / 1000, 0.12);
  lastTime = now;
  if (!world.shotFreeze) {
    handleMenuInput();
    if (world.state !== 'pause') {
      world.frameId++;
      accumulator += elapsed;
      let guard = 0;
      while (accumulator >= STEP && guard < 16) {
        stepMatch(world, STEP);
        accumulator -= STEP;
        guard++;
      }
      if (guard >= 16) accumulator = 0;
    }
    clearFrameInput();
  } else {
    // Frozen screenshot scenes still breathe: crowd shimmer and confetti.
    world.time += elapsed;
  }
  render();
  if (!firstFrameDone) {
    firstFrameDone = true;
    window.__vdReady = true;
  }
}
requestAnimationFrame(frame);

// A small handle for automated checks: start a match, step the simulation
// without waiting for frames, drive the shootout, and read back the state
// that matters.
window.VD = {
  world,
  start: () => startMatch(world),
  setMode: (m) => setMode(world, m),
  step: (seconds) => {
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i++) stepMatch(world, STEP);
  },
  pensShoot: (aimY, power) => shootoutShoot(world, aimY, power),
  pensDive: (y) => { if (world.pens) { world.pens.diveY = y; world.pens.diveCommitted = true; mouse.y = y; } },
  snapshot: () => ({
    state: world.state,
    phase: world.phase,
    half: world.half,
    mode: world.mode,
    score: { ...world.score },
    clock: Math.round(world.clock * 10) / 10,
    ball: { x: Math.round(world.ball.x), y: Math.round(world.ball.y), owner: world.ball.owner ? world.ball.owner.name : null },
    controlled: world.controlled ? world.controlled.name : null,
    scorers: world.scorers.map((s) => `${s.name} ${s.team}`),
    shots: { ...world.stats.shots },
    fouls: { ...world.stats.fouls },
    cards: { ...world.stats.cards },
    subs: { ...world.stats.subs },
    active: { comets: world.comets.filter((p) => p.active).length, wolves: world.wolves.filter((p) => p.active).length },
    pens: world.pens ? { score: { ...world.pens.score }, phase: world.pens.phase, turn: world.pens.turn } : null,
    winner: world.winner,
    cup: world.mode === 'cup' ? { round: world.cup.round, outcome: world.cupOutcome, results: world.cup.results.length } : null,
  }),
};
