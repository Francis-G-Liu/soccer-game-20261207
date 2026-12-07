// main.js — Verdant Derby's entry point. Boots the canvas, runs the fixed-
// step match loop, routes menu clicks and keys between the title, pause and
// full-time panels, and renders the stadium, pitch, players, ball and HUD
// each frame. Screenshot queries (?shot=play&seed=1) stage frozen scenes.

import { drawStadium, drawPitch, drawGoal } from './pitch.js';
import { drawPlayer, TEAMS } from './players.js';
import { drawBall } from './ball.js';
import { createWorld, startMatch, setDifficulty, stepMatch, stageShot } from './match.js';
import { drawScoreboard, drawBanner, drawMeters, drawAim, drawControlsHint, drawTitle, drawPause, drawFullTime, drawParticles, titleButtons, pauseButtons, fulltimeButtons } from './hud.js';
import { attachInput, clearFrameInput, mouse, wasPressed, pointInRect, VIEW_W, VIEW_H } from './input.js';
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
const shotMode = shotModeFromUrl();
if (shotMode) stageShot(world, shotMode);

const statusEl = document.getElementById('status');
function announce(text) { if (statusEl) statusEl.textContent = text; }
announce('Verdant Derby title screen. Choose a difficulty and kick off.');

function handleMenuInput() {
  if (wasPressed('m')) { initAudio(); toggleMute(); }
  if (mouse.clicked || wasPressed('enter')) initAudio();

  if (world.state === 'title') {
    if (wasPressed('1')) { setDifficulty(world, 'amateur'); playClick(); }
    if (wasPressed('2')) { setDifficulty(world, 'pro'); playClick(); }
    if (wasPressed('3')) { setDifficulty(world, 'legend'); playClick(); }
    if (wasPressed('enter')) { startMatch(world); announce('Match started.'); return; }
    if (mouse.clicked) {
      for (const b of titleButtons()) {
        if (!pointInRect(mouse.x, mouse.y, b.rect)) continue;
        playClick();
        if (b.id === 'kickoff') { startMatch(world); announce('Match started.'); }
        else setDifficulty(world, b.id.replace('diff-', ''));
      }
    }
    return;
  }

  if (world.state === 'pause') {
    if (wasPressed('p') || wasPressed('esc')) { world.state = 'play'; return; }
    if (mouse.clicked) {
      for (const b of pauseButtons()) {
        if (!pointInRect(mouse.x, mouse.y, b.rect)) continue;
        playClick();
        if (b.id === 'resume') world.state = 'play';
        else if (b.id === 'restart') startMatch(world);
        else { world.state = 'title'; stageShotTitle(world); }
      }
    }
    return;
  }

  if (world.state === 'fulltime') {
    if (wasPressed('enter')) { startMatch(world); return; }
    if (mouse.clicked) {
      for (const b of fulltimeButtons()) {
        if (!pointInRect(mouse.x, mouse.y, b.rect)) continue;
        playClick();
        if (b.id === 'again') startMatch(world);
        else { world.state = 'title'; stageShotTitle(world); }
      }
    }
    return;
  }

  if ((world.state === 'play' || world.state === 'kickoff' || world.state === 'restart' || world.state === 'goal')
      && (wasPressed('p') || wasPressed('esc'))) {
    world.state = 'pause';
  }
}

function stageShotTitle(w) {
  // Back to a clean kickoff formation behind the title panel.
  const keepDifficulty = w.difficulty;
  const fresh = createWorld(w.seed, keepDifficulty);
  w.comets = fresh.comets;
  w.wolves = fresh.wolves;
  w.players = fresh.players;
  w.ball = fresh.ball;
  w.score = fresh.score;
  w.clock = 0;
  w.scorers = [];
  w.banner = null;
  w.particles = [];
  w.controlled = fresh.controlled;
  w.state = 'title';
}

function render() {
  drawStadium(ctx, world.time, world.crowdExcitement, world.seed);
  drawPitch(ctx);
  if (world.netRipple.left > 0) drawGoal(ctx, 'left', world.netRipple.left);
  if (world.netRipple.right > 0) drawGoal(ctx, 'right', world.netRipple.right);
  drawAim(ctx, world);
  const sorted = [...world.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, p, TEAMS[p.team], world.time);
  drawBall(ctx, world.ball);
  drawParticles(ctx, world.particles);
  drawScoreboard(ctx, world);
  drawBanner(ctx, world);
  drawMeters(ctx, world);
  drawControlsHint(ctx, world);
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
// without waiting for frames, and read back the state that matters.
window.VD = {
  world,
  start: () => startMatch(world),
  step: (seconds) => {
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i++) stepMatch(world, STEP);
  },
  snapshot: () => ({
    state: world.state,
    score: { ...world.score },
    clock: Math.round(world.clock * 10) / 10,
    ball: { x: Math.round(world.ball.x), y: Math.round(world.ball.y), owner: world.ball.owner ? world.ball.owner.name : null },
    controlled: world.controlled ? world.controlled.name : null,
    scorers: world.scorers.map((s) => `${s.name} ${s.team}`),
    shots: { ...world.stats.shots },
  }),
};
