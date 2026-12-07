// hud.js — everything Verdant Derby draws over the pitch: the broadcast
// scoreboard with its match clock and half marker, the live stats panel
// (possession, shots, fouls, corners), the Comets roster with stamina bars,
// goal and restart banners, the replay tag, shot-power and stamina meters,
// the bending aim preview, the shootout scoreboard, touch buttons, and the
// title, pause and full-time panels with the cup bracket.

import { formatClock, formatMatchClock, clamp } from './rng.js';
import { DIFFICULTY } from './ai.js';
import { CUP_ROUNDS } from './cup.js';
import { TOUCH_BUTTONS } from './input.js';
import { PITCH, goalMouth } from './pitch.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, r = 12) {  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(10,18,30,0.92)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
}

// Pitch coordinates to screen coordinates through the broadcast camera.
function toScreen(world, x, y) {
  const c = world.camera;
  return { x: 640 + (x - c.x) * c.zoom, y: 360 + (y - c.y) * c.zoom };
}

export function drawScoreboard(ctx, world) {
  const w = 470, h = 56, x = 640 - w / 2, y = 6;
  panel(ctx, x, y, w, h);
  const home = world.teams.comets, away = world.teams.wolves;
  ctx.textBaseline = 'middle';
  // Team chips and names.
  ctx.fillStyle = home.shirt;
  roundRect(ctx, x + 12, y + 14, 38, 26, 6); ctx.fill();
  ctx.fillStyle = away.shirt;
  roundRect(ctx, x + w - 50, y + 14, 38, 26, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(home.short, x + 31, y + 28);
  ctx.fillText(away.short, x + w - 31, y + 28);
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(home.name, x + 58, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText(away.name, x + w - 58, y + 28);
  // Score and clock.
  ctx.textAlign = 'center';
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(`${world.score.comets} – ${world.score.wolves}`, 640, y + 20);
  ctx.font = `bold 13px ${FONT}`;
  const late = world.clock >= world.matchLength - 10 && world.state === 'play';
  ctx.fillStyle = late ? '#ff6b5e' : '#ffd94d';
  const phaseLabel = world.phase === 'pens' ? 'PENS'
    : world.phase === 'extra' ? 'GOLDEN GOAL'
      : world.half === 1 ? '1ST HALF' : '2ND HALF';
  ctx.fillText(`${formatMatchClock(world)} · ${phaseLabel}`, 640, y + 42);
  // Match progress sliver.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x + 10, y + h - 6, w - 20, 3, 2); ctx.fill();
  ctx.fillStyle = '#ffd94d';
  roundRect(ctx, x + 10, y + h - 6, (w - 20) * clamp(world.clock / world.matchLength, 0, 1), 3, 2); ctx.fill();
  // Cup round tag.
  if (world.mode === 'cup') {
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = '#ffd94d';
    ctx.textAlign = 'center';
    ctx.fillText(`🏆 CUP · ${CUP_ROUNDS[Math.min(world.cup.round, 2)].label.toUpperCase()}`, 640, y + h + 12);
  }
}

// Live match stats: possession bar, shots, fouls, corners, cards.
export function drawStatsPanel(ctx, world) {
  if (!world.showStats || world.state === 'title') return;
  const x = 12, y = 72, w = 196, h = 118;
  panel(ctx, x, y, w, h, 10);
  ctx.textBaseline = 'middle';
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'left';
  ctx.fillText('MATCH STATS', x + 10, y + 14);
  const possTotal = Math.max(1, world.stats.possession.comets + world.stats.possession.wolves);
  const possC = Math.round((world.stats.possession.comets / possTotal) * 100);
  // Possession bar.
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = '#0fb5a3';
  ctx.fillText(`${possC}%`, x + 10, y + 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ff7a86';
  ctx.fillText(`${100 - possC}%`, x + w - 10, y + 32);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eaf2ff';
  ctx.fillText('Possession', x + w / 2, y + 32);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x + 10, y + 42, w - 20, 6, 3); ctx.fill();
  ctx.fillStyle = '#0fb5a3';
  roundRect(ctx, x + 10, y + 42, (w - 20) * (possC / 100), 6, 3); ctx.fill();
  const rows = [
    ['Shots', world.stats.shots.comets, world.stats.shots.wolves],
    ['On target', world.stats.onTarget.comets, world.stats.onTarget.wolves],
    ['Fouls', world.stats.fouls.comets, world.stats.fouls.wolves],
    ['Corners', world.stats.corners.comets, world.stats.corners.wolves],
  ];
  ctx.font = `600 11.5px ${FONT}`;
  rows.forEach(([label, c, ww], i) => {
    const ry = y + 62 + i * 14;
    ctx.fillStyle = '#0fb5a3';
    ctx.textAlign = 'left';
    ctx.fillText(String(c), x + 10, ry);
    ctx.fillStyle = '#ff7a86';
    ctx.textAlign = 'right';
    ctx.fillText(String(ww), x + w - 10, ry);
    ctx.fillStyle = '#cfe0f4';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, ry);
  });
}

// The Comets roster: numbers, names, stamina/fatigue bars, card dots, and
// the bench with subs remaining. Press B to bring fresh legs on.
export function drawRosterPanel(ctx, world) {
  if (!world.showStats || world.state === 'title' || world.state === 'pens') return;
  const x = 1072, y = 72, w = 196;
  const rows = world.comets.filter((p) => p.active);
  const benchLeft = world.benchComets.filter((p) => !p.usedSub).length;
  const h = 34 + rows.length * 17 + 20;
  panel(ctx, x, y, w, h, 10);
  ctx.textBaseline = 'middle';
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'left';
  ctx.fillText('HARBOR COMETS', x + 10, y + 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`SUBS ${benchLeft} · B`, x + w - 10, y + 14);
  rows.forEach((p, i) => {
    const ry = y + 32 + i * 17;
    ctx.font = `600 11.5px ${FONT}`;
    ctx.fillStyle = p.controlled ? '#ffe14d' : '#eaf2ff';
    ctx.textAlign = 'left';
    ctx.fillText(`${p.number} ${p.name}`, x + 10, ry);
    ctx.fillStyle = '#9db8d8';
    ctx.fillText(p.role, x + 96, ry);
    if (p.yellows > 0) {
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(x + 122, ry - 5, 5, 8);
    }
    // Stamina bar (fatigue eats into the top end).
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, x + 132, ry - 3, 54, 6, 3); ctx.fill();
    ctx.fillStyle = p.stamina > 0.3 ? '#0fb5a3' : '#ff6b5e';
    roundRect(ctx, x + 132, ry - 3, 54 * clamp(p.stamina, 0, 1), 6, 3); ctx.fill();
  });
  ctx.font = `500 10.5px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'left';
  ctx.fillText('T hides panels', x + 10, y + h - 10);
}

export function drawBanner(ctx, world) {
  const b = world.banner;
  if (!b || b.t <= 0) return;
  const fade = clamp(Math.min(b.t / 0.25, (b.dur - b.t) / 0.3 + 0.2), 0, 1);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const scale = 1 + 0.12 * Math.sin(clamp(b.t / b.dur, 0, 1) * Math.PI);
  ctx.translate(640, 300);
  ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 16;
  ctx.font = `900 ${b.big ? 84 : 44}px ${FONT}`;
  ctx.fillStyle = b.color || '#ffffff';
  ctx.fillText(b.text, 0, 0);
  if (b.sub) {
    ctx.font = `600 24px ${FONT}`;
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText(b.sub, 0, b.big ? 58 : 36);
  }
  ctx.restore();
}

// The REPLAY tag that rides the goal celebration while the ghost re-flies.
export function drawReplayTag(ctx, world) {
  if (!world.replay || world.state !== 'goal') return;
  const x = 574, y = 70;
  panel(ctx, x, y, 132, 30, 8);
  ctx.fillStyle = '#ff6b5e';
  ctx.beginPath(); ctx.arc(x + 18, y + 15, 5, 0, Math.PI * 2); ctx.fill();
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = '#eaf2ff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('REPLAY', x + 30, y + 16);
}

export function drawMeters(ctx, world) {
  // Stamina for the controlled player, bottom right.
  const p = world.controlled;
  if (p && (world.state === 'play' || world.state === 'goal')) {
    const x = 1064, y = 596, w = 176;
    ctx.fillStyle = 'rgba(8,16,26,0.78)';
    roundRect(ctx, x - 10, y - 18, w + 20, 48, 9); ctx.fill();
    ctx.font = `600 11px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('SPRINT', x, y - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, x, y, w, 9, 5); ctx.fill();
    ctx.fillStyle = p.stamina > 0.25 ? '#0fb5a3' : '#ff6b5e';
    roundRect(ctx, x, y, w * clamp(p.stamina, 0, 1), 9, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText(`#${p.number} ${p.name} · ${p.role}`, x, y + 20);
  }
  // Shot power above the carrier while charging (through the camera).
  if (world.charge.active && p) {
    const s = toScreen(world, p.x, p.y);
    const w = 54, x = s.x - w / 2, y = s.y - 52;
    ctx.fillStyle = 'rgba(10,18,30,0.8)';
    roundRect(ctx, x, y, w, 8, 4); ctx.fill();
    const power = world.charge.power;
    ctx.fillStyle = power < 0.55 ? '#0fb5a3' : power < 0.82 ? '#ffd94d' : '#ff6b5e';
    roundRect(ctx, x, y, w * clamp(power, 0, 1), 8, 4); ctx.fill();
  }
}

// The aim preview: a dotted flight line that bends the way the shot will.
export function drawAim(ctx, world) {
  const p = world.controlled;
  if (!p || world.state !== 'play') return;
  const ball = world.ball;
  const hasBall = ball.owner === p;
  if (!hasBall) return;
  const { x: mx, y: my } = world.mouse;
  ctx.save();
  // Predict the bending flight from the carrier's sideways motion.
  const dx = mx - ball.x, dy = my - ball.y;
  const dl = Math.hypot(dx, dy) || 1;
  const dirx = dx / dl, diry = dy / dl;
  const cross = dirx * p.vy - diry * p.vx;
  const power = world.charge.active ? world.charge.power : 0.45;
  const curve = clamp(cross * 0.85, -240, 240) * power;
  const speed = world.charge.active ? 545 + power * 475 : 430;
  ctx.strokeStyle = 'rgba(255,225,77,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  let px = ball.x, py = ball.y, vx = dirx * speed, vy = diry * speed;
  const steps = world.charge.active ? 14 : 8;
  for (let i = 0; i < steps; i++) {
    const sp = Math.hypot(vx, vy) || 1;
    vx += (-vy / sp) * curve * 0.045;
    vy += (vx / sp) * curve * 0.045;
    px += vx * 0.045; py += vy * 0.045;
    ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // Highlight the teammate a pass would find.
  if (world.passTarget) {
    const t = world.passTarget;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(t.x, t.y + 8, 15, 6.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawControlsHint(ctx, world) {
  if (world.state !== 'play') return;
  ctx.fillStyle = 'rgba(8,16,26,0.72)';
  roundRect(ctx, 12, 682, 820, 24, 8); ctx.fill();
  ctx.font = `500 12.5px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillText('WASD move · Shift sprint · X / click pass · hold Space shoot (move sideways to bend it) · B sub · T stats · P pause', 22, 695);
}

// Touch joystick and buttons, shown once a touch has been seen.
export function drawTouchControls(ctx, touch) {
  if (!touch.active) return;
  ctx.save();
  if (touch.joyId !== null) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(touch.joyBaseX, touch.joyBaseY, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,225,77,0.75)';
    ctx.beginPath(); ctx.arc(touch.joyBaseX + touch.joyX * 52, touch.joyBaseY + touch.joyY * 52, 22, 0, Math.PI * 2); ctx.fill();
  }
  for (const b of TOUCH_BUTTONS) {
    ctx.fillStyle = touch.buttons[b.id] ? 'rgba(255,217,77,0.85)' : 'rgba(10,18,30,0.66)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = touch.buttons[b.id] ? '#3a2c00' : '#eaf2ff';
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x, b.y);
  }
  ctx.restore();
}

// The shootout scoreboard: five dots a side, the taker named, and the
// keeper's dive marker while the human keeps goal.
export function drawShootout(ctx, world) {
  const pens = world.pens;
  if (!pens) return;
  const w = 520, h = 92, x = 640 - w / 2, y = 70;
  panel(ctx, x, y, w, h, 12);
  ctx.textBaseline = 'middle';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = '#ffd94d';
  ctx.textAlign = 'center';
  ctx.fillText('PENALTY SHOOTOUT', 640, y + 18);
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillStyle = '#eaf2ff';
  ctx.fillText(`${world.teams.comets.short} ${pens.score.comets} – ${pens.score.wolves} ${world.teams.wolves.short}`, 640, y + 44);
  // Kick dots.
  for (const [teamId, dy] of [['comets', 64], ['wolves', 80]]) {
    const kicks = pens.kicks[teamId];
    const n = Math.max(5, kicks.length);
    for (let i = 0; i < n; i++) {
      const cx = 640 - (n - 1) * 13 + i * 26;
      ctx.beginPath();
      ctx.arc(cx, y + dy - 8, 6, 0, Math.PI * 2);
      if (i < kicks.length) ctx.fillStyle = kicks[i] ? '#0fb5a3' : '#ff6b5e';
      else ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fill();
    }
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = '#9db8d8';
    ctx.textAlign = 'right';
    ctx.fillText(world.teams[teamId].short, 640 - n * 13 - 8, y + dy - 8);
  }
  // Instruction line.
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = '#cfe0f4';
  ctx.textAlign = 'center';
  const line = pens.phase === 'aim'
    ? (pens.turn === 'comets'
      ? `${pens.shooter.name} to shoot — mouse aims, hold Space to charge`
      : `${pens.shooter.name} shoots — move the mouse to your dive spot, click to commit`)
    : pens.phase === 'flight' ? '…' : '';
  if (line) ctx.fillText(line, 640, y + h + 18);
  // Aim marker on the goal mouth (through the camera).
  if (pens.phase === 'aim') {
    const m = goalMouth('right');
    const aimY = clamp(pens.turn === 'comets' ? pens.aimY : pens.diveY, m.yTop - 20, m.yBot + 20);
    const s = toScreen(world, PITCH.x1 - 4, aimY);
    ctx.strokeStyle = pens.turn === 'comets' ? '#ffe14d' : '#7fe8da';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x - 12, s.y);
    ctx.lineTo(s.x + 12, s.y);
    ctx.stroke();
  }
  // Charge meter for the human taker.
  if (world.charge.active && pens.shooter) {
    const s = toScreen(world, pens.shooter.x, pens.shooter.y);
    const bw = 60;
    ctx.fillStyle = 'rgba(10,18,30,0.8)';
    roundRect(ctx, s.x - bw / 2, s.y - 36, bw, 8, 4); ctx.fill();
    const power = world.charge.power;
    ctx.fillStyle = power < 0.55 ? '#0fb5a3' : power < 0.82 ? '#ffd94d' : '#ff6b5e';
    roundRect(ctx, s.x - bw / 2, s.y - 36, bw * clamp(power, 0, 1), 8, 4); ctx.fill();
  }
}

function drawButton(ctx, rect, label, opts = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fillStyle = opts.primary ? '#0fb5a3' : opts.selected ? '#ffd94d' : 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = opts.primary ? '#0a8a7c' : 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.stroke();
  ctx.fillStyle = opts.primary ? '#04231f' : opts.selected ? '#3a2c00' : '#eaf2ff';
  ctx.font = `bold ${opts.primary ? 21 : 16}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
}

export function titleButtons() {
  const modes = [
    { id: 'mode-exhibition', label: 'Exhibition', rect: { x: 445, y: 398, w: 190, h: 36 } },
    { id: 'mode-cup', label: '🏆 Cup Run', rect: { x: 645, y: 398, w: 190, h: 36 } },
  ];
  const diffs = ['amateur', 'pro', 'legend'].map((id, i) => ({
    id: `diff-${id}`, label: DIFFICULTY[id].label,
    rect: { x: 445 + i * 135, y: 462, w: 125, h: 36 },
  }));
  return [...modes, ...diffs, { id: 'kickoff', label: 'KICK OFF', rect: { x: 525, y: 512, w: 230, h: 50 } }];
}

// The cup bracket: three rounds, results so far, the next opponent lit up.
export function drawCupBracket(ctx, world, cx, topY, compact = false) {
  const w = compact ? 420 : 460;
  const x = cx - w / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('🏆 VERDANT CUP', cx, topY);
  CUP_ROUNDS.forEach((round, i) => {
    const y = topY + 22 + i * (compact ? 20 : 24);
    const result = world.cup.results[i];
    const isNext = world.mode === 'cup' && i === world.cup.round && !result;
    ctx.font = `600 ${compact ? 12 : 13.5}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = isNext ? '#ffe14d' : '#9db8d8';
    ctx.fillText(round.label, x, y);
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText(`Harbor Comets v ${round.opponent.name}`, x + 110, y);
    ctx.textAlign = 'right';
    if (result) {
      ctx.fillStyle = result.won ? '#0fb5a3' : '#ff7a86';
      const pensText = result.pens ? ` (${result.pens.comets}–${result.pens.wolves} pens)` : '';
      ctx.fillText(`${result.comets}–${result.wolves}${pensText} ${result.won ? '✓' : '✗'}`, x + w, y);
    } else if (isNext) {
      ctx.fillStyle = '#ffe14d';
      ctx.fillText('NEXT ▸', x + w, y);
    } else {
      ctx.fillStyle = '#5a6f8e';
      ctx.fillText('—', x + w, y);
    }
  });
  if (world.cup.champion) {
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillStyle = '#ffd94d';
    ctx.textAlign = 'center';
    ctx.fillText('🏆 COMETS LIFT THE CUP!', cx, topY + 22 + 3 * (compact ? 20 : 24) + 6);
  }
}

export function drawTitle(ctx, world) {
  ctx.fillStyle = 'rgba(6,12,20,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
  const px = 320, py = 40, pw = 640, ph = 640;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 24;
  roundRect(ctx, px, py, pw, ph, 20);
  ctx.fillStyle = 'rgba(9,20,34,0.94)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, px, py, pw, ph, 20);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 50px ${FONT}`;
  ctx.fillStyle = '#0fb5a3';
  ctx.fillText('VERDANT', 640, py + 46);
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('DERBY', 640, py + 98);
  ctx.font = `500 16px ${FONT}`;
  ctx.fillStyle = '#cfe0f4';
  ctx.fillText('Seven-a-side soccer · two halves, golden goal, penalties · cup run', 640, py + 134);

  // The fixture.
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillStyle = '#0fb5a3';
  ctx.textAlign = 'right';
  ctx.fillText(world.teams.comets.name, 612, py + 166);
  ctx.fillStyle = '#eaf2ff';
  ctx.textAlign = 'center';
  ctx.fillText('vs', 640, py + 166);
  ctx.fillStyle = '#ff7a86';
  ctx.textAlign = 'left';
  ctx.fillText(world.teams.wolves.name, 668, py + 166);
  ctx.font = `500 13.5px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'center';
  ctx.fillText('You steer the Comets · attack right in the 1st half, left in the 2nd', 640, py + 190);

  // Controls, two columns.
  const controls = [
    ['Move', 'WASD / arrows / touch'], ['Sprint', 'Shift (stamina)'],
    ['Pass', 'X or click — mouse aims'], ['Shoot', 'Hold Space, release'],
    ['Bend it', 'Move sideways as you shoot'], ['Tackle', 'X / Space / click'],
    ['Sub', 'B (fresh legs)'], ['Switch', 'Q (auto too)'],
    ['Stats', 'T'], ['Pause', 'P or Esc'],
  ];
  controls.forEach(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 372 + col * 288, y = py + 222 + row * 23;
    ctx.textAlign = 'left';
    ctx.font = `600 13px ${FONT}`;
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(k, x, y);
    ctx.font = `500 13px ${FONT}`;
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText(v, x + 72, y);
  });

  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'center';
  ctx.fillText('MODE', 640, 386);
  ctx.fillText('DIFFICULTY', 640, 450);

  for (const b of titleButtons()) {
    const selected = b.id === `diff-${world.difficulty}` || b.id === `mode-${world.mode}`;
    drawButton(ctx, b.rect, b.label, { primary: b.id === 'kickoff', selected });
  }
  ctx.font = `500 12.5px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.fillText('or press Enter · fouls, offside, cards and subs are all live', 640, 582);
  if (world.mode === 'cup') drawCupBracket(ctx, world, 640, 604, true);
}

export function pauseButtons() {
  return [
    { id: 'resume', label: 'Resume', rect: { x: 545, y: 330, w: 190, h: 44 } },
    { id: 'restart', label: 'Restart match', rect: { x: 545, y: 388, w: 190, h: 44 } },
    { id: 'quit', label: 'Back to title', rect: { x: 545, y: 446, w: 190, h: 44 } },
  ];
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(6,12,20,0.6)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillStyle = '#eaf2ff';
  ctx.fillText('PAUSED', 640, 272);
  for (const b of pauseButtons()) drawButton(ctx, b.rect, b.label, { primary: b.id === 'resume' });
}

export function fulltimeButtons(world) {
  const primary = world?.mode === 'cup'
    ? (world.cupOutcome === 'advance' ? 'Next round ▸' : world.cupOutcome === 'champion' ? '🏆 New cup' : 'New cup run')
    : 'Play again';
  return [
    { id: 'again', label: primary, rect: { x: 460, y: 580, w: 180, h: 46 } },
    { id: 'title', label: 'Title screen', rect: { x: 652, y: 580, w: 180, h: 46 } },
  ];
}

export function drawFullTime(ctx, world) {
  ctx.fillStyle = 'rgba(6,12,20,0.58)';
  ctx.fillRect(0, 0, 1280, 720);
  const px = 340, py = 84, pw = 600, ph = 560;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 24;
  roundRect(ctx, px, py, pw, ph, 20);
  ctx.fillStyle = 'rgba(9,20,34,0.95)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, px, py, pw, ph, 20);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 38px ${FONT}`;
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(world.pens ? 'FULL TIME · PENS' : 'FULL TIME', 640, py + 44);
  ctx.font = `900 50px ${FONT}`;
  ctx.fillStyle = '#eaf2ff';
  ctx.fillText(`${world.teams.comets.short} ${world.score.comets} – ${world.score.wolves} ${world.teams.wolves.short}`, 640, py + 98);
  ctx.font = `600 18px ${FONT}`;
  let verdict;
  if (world.pens) {
    verdict = world.winner === 'comets'
      ? `Comets win the shootout ${world.pens.score.comets}–${world.pens.score.wolves}!`
      : `${world.teams.wolves.name} win the shootout ${world.pens.score.wolves}–${world.pens.score.comets}.`;
  } else if (world.winner === 'comets') verdict = 'The Comets take the derby!';
  else if (world.winner === 'wolves') verdict = `${world.teams.wolves.name} take the derby.`;
  else verdict = 'Honours even at the Verdant.';
  if (world.cupOutcome === 'champion') verdict = '🏆 THE COMETS LIFT THE VERDANT CUP!';
  else if (world.cupOutcome === 'advance') verdict = `Comets advance to the ${CUP_ROUNDS[world.cup.round].label}!`;
  else if (world.cupOutcome === 'out') verdict = 'The cup run ends here.';
  ctx.fillStyle = world.winner === 'comets' ? '#0fb5a3' : '#cfe0f4';
  ctx.fillText(verdict, 640, py + 138);

  // Scorers.
  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.fillText('SCORERS', 640, py + 168);
  ctx.font = `500 14.5px ${FONT}`;
  if (world.scorers.length === 0) {
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText('No goals — a defensive masterclass.', 640, py + 192);
  } else {
    world.scorers.slice(0, 5).forEach((s, i) => {
      ctx.fillStyle = s.team === 'comets' ? '#0fb5a3' : '#ff7a86';
      ctx.fillText(`${s.name} (${s.team === 'comets' ? world.teams.comets.short : world.teams.wolves.short}) ${formatClock(s.at)}${s.ownGoal ? ' OG' : ''}`, 640, py + 192 + i * 20);
    });
  }

  // Match stats, two columns of numbers around centred labels.
  const statsY = py + 300;
  const possTotal = Math.max(1, world.stats.possession.comets + world.stats.possession.wolves);
  const possC = Math.round((world.stats.possession.comets / possTotal) * 100);
  const rows = [
    ['Shots', world.stats.shots.comets, world.stats.shots.wolves],
    ['On target', world.stats.onTarget.comets, world.stats.onTarget.wolves],
    ['Possession', `${possC}%`, `${100 - possC}%`],
    ['Fouls · Cards', `${world.stats.fouls.comets} · ${world.stats.cards.comets}`, `${world.stats.fouls.wolves} · ${world.stats.cards.wolves}`],
    ['Corners · Offsides', `${world.stats.corners.comets} · ${world.stats.offsides.comets}`, `${world.stats.corners.wolves} · ${world.stats.offsides.wolves}`],
  ];
  ctx.font = `600 14.5px ${FONT}`;
  rows.forEach(([label, c, w], i) => {
    const y = statsY + i * 23;
    ctx.fillStyle = '#9db8d8';
    ctx.fillText(label, 640, y);
    ctx.fillStyle = '#0fb5a3';
    ctx.fillText(String(c), 492, y);
    ctx.fillStyle = '#ff7a86';
    ctx.fillText(String(w), 788, y);
  });

  if (world.mode === 'cup') drawCupBracket(ctx, world, 640, py + 416, true);

  for (const b of fulltimeButtons(world)) drawButton(ctx, b.rect, b.label, { primary: b.id === 'again' });
}

export function drawParticles(ctx, particles) {
  for (const pt of particles) {
    ctx.save();
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.fillStyle = pt.color;
    ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
    ctx.restore();
  }
}
