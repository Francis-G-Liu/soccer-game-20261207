// hud.js — everything Verdant Derby draws over the pitch: the broadcast
// scoreboard with its match clock, goal and restart banners, the shot-power
// and stamina meters, and the title, pause and full-time panels with their
// clickable buttons.

import { formatClock, clamp } from './rng.js';
import { DIFFICULTY } from './ai.js';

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

export function drawScoreboard(ctx, world) {
  const w = 430, h = 52, x = 640 - w / 2, y = 6;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(10,18,30,0.92)';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 12);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  // Team chips and names.
  ctx.fillStyle = '#0fb5a3';
  roundRect(ctx, x + 12, y + 13, 34, 24, 6); ctx.fill();
  ctx.fillStyle = '#c22f3d';
  roundRect(ctx, x + w - 46, y + 13, 34, 24, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('COM', x + 29, y + 26);
  ctx.fillText('WOL', x + w - 29, y + 26);
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('Harbor Comets', x + 54, y + 26);
  ctx.textAlign = 'right';
  ctx.fillText('Ember Wolves', x + w - 54, y + 26);
  // Score and clock.
  ctx.textAlign = 'center';
  ctx.font = `bold 25px ${FONT}`;
  ctx.fillText(`${world.score.comets} – ${world.score.wolves}`, 640, y + 19);
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = world.clock >= world.matchLength - 10 && world.state === 'play' ? '#ff6b5e' : '#ffd94d';
  ctx.fillText(formatClock(world.clock), 640, y + 38);
  // Match progress sliver.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, x + 10, y + h - 6, w - 20, 3, 2); ctx.fill();
  ctx.fillStyle = '#ffd94d';
  roundRect(ctx, x + 10, y + h - 6, (w - 20) * clamp(world.clock / world.matchLength, 0, 1), 3, 2); ctx.fill();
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
    ctx.fillText(`#${p.number} ${p.name}`, x, y + 20);
  }
  // Shot power above the carrier while charging.
  if (world.charge.active && p) {
    const w = 54, x = p.x - w / 2, y = p.y - 34;
    ctx.fillStyle = 'rgba(10,18,30,0.8)';
    roundRect(ctx, x, y, w, 8, 4); ctx.fill();
    const power = world.charge.power;
    ctx.fillStyle = power < 0.55 ? '#0fb5a3' : power < 0.82 ? '#ffd94d' : '#ff6b5e';
    roundRect(ctx, x, y, w * clamp(power, 0, 1), 8, 4); ctx.fill();
  }
}

export function drawAim(ctx, world) {
  const p = world.controlled;
  if (!p || world.state !== 'play') return;
  const ball = world.ball;
  const hasBall = ball.owner === p;
  if (!hasBall) return;
  const { x: mx, y: my } = world.mouse;
  // Dashed aim line from the ball toward the mouse.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,225,77,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(ball.x + (mx - ball.x) * 0.32, ball.y + (my - ball.y) * 0.32);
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
  roundRect(ctx, 12, 682, 596, 24, 8); ctx.fill();
  ctx.font = `500 12.5px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillText('WASD move · Shift sprint · X / click pass · hold Space shoot · tackle when defending · P pause', 22, 695);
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
  const diffs = ['amateur', 'pro', 'legend'].map((id, i) => ({
    id: `diff-${id}`, label: DIFFICULTY[id].label,
    rect: { x: 445 + i * 135, y: 440, w: 125, h: 38 },
  }));
  return [...diffs, { id: 'kickoff', label: 'KICK OFF', rect: { x: 525, y: 494, w: 230, h: 52 } }];
}

export function drawTitle(ctx, world) {
  ctx.fillStyle = 'rgba(6,12,20,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
  const px = 330, py = 78, pw = 620, ph = 562;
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
  ctx.font = `900 56px ${FONT}`;
  ctx.fillStyle = '#0fb5a3';
  ctx.fillText('VERDANT', 640, py + 56);
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('DERBY', 640, py + 114);
  ctx.font = `500 17px ${FONT}`;
  ctx.fillStyle = '#cfe0f4';
  ctx.fillText('Seven-a-side soccer under the floodlights · 3-minute matches', 640, py + 154);

  // The fixture.
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillStyle = '#0fb5a3';
  ctx.textAlign = 'right';
  ctx.fillText('Harbor Comets', 612, py + 192);
  ctx.fillStyle = '#eaf2ff';
  ctx.textAlign = 'center';
  ctx.fillText('vs', 640, py + 192);
  ctx.fillStyle = '#ff7a86';
  ctx.textAlign = 'left';
  ctx.fillText('Ember Wolves', 668, py + 192);
  ctx.font = `500 14px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'center';
  ctx.fillText('You steer the Comets and attack to the right →', 640, py + 218);

  // Controls, two columns.
  const controls = [
    ['Move', 'WASD / arrows'], ['Sprint', 'Shift (stamina)'],
    ['Pass', 'X or click — mouse aims'], ['Shoot', 'Hold Space, release'],
    ['Tackle', 'X / Space / click'], ['Switch', 'Q (auto too)'],
    ['Pause', 'P or Esc'], ['Mute', 'M'],
  ];
  controls.forEach(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 386 + col * 282, y = py + 254 + row * 25;
    ctx.textAlign = 'left';
    ctx.font = `600 13.5px ${FONT}`;
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(k, x, y);
    ctx.font = `500 13.5px ${FONT}`;
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText(v, x + 76, y);
  });

  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.textAlign = 'center';
  ctx.fillText('DIFFICULTY', 640, 424);

  for (const b of titleButtons()) {
    const selected = b.id === `diff-${world.difficulty}`;
    drawButton(ctx, b.rect, b.label, { primary: b.id === 'kickoff', selected });
  }
  ctx.font = `500 13px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.fillText('or press Enter', 640, 566);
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

export function fulltimeButtons() {
  return [
    { id: 'again', label: 'Play again', rect: { x: 470, y: 548, w: 160, h: 46 } },
    { id: 'title', label: 'Title screen', rect: { x: 650, y: 548, w: 160, h: 46 } },
  ];
}

export function drawFullTime(ctx, world) {
  ctx.fillStyle = 'rgba(6,12,20,0.58)';
  ctx.fillRect(0, 0, 1280, 720);
  const px = 360, py = 128, pw = 560, ph = 486;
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
  ctx.font = `900 40px ${FONT}`;
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('FULL TIME', 640, py + 52);
  ctx.font = `900 54px ${FONT}`;
  ctx.fillStyle = '#eaf2ff';
  ctx.fillText(`COM ${world.score.comets} – ${world.score.wolves} WOL`, 640, py + 112);
  ctx.font = `600 19px ${FONT}`;
  const verdict = world.score.comets > world.score.wolves
    ? 'The Comets take the derby!'
    : world.score.comets < world.score.wolves
      ? 'The Wolves take the derby.'
      : 'Honours even at the Verdant.';
  ctx.fillStyle = world.score.comets > world.score.wolves ? '#0fb5a3' : '#cfe0f4';
  ctx.fillText(verdict, 640, py + 152);

  // Scorers.
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = '#9db8d8';
  ctx.fillText('SCORERS', 640, py + 192);
  ctx.font = `500 15px ${FONT}`;
  if (world.scorers.length === 0) {
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText('No goals — a defensive masterclass.', 640, py + 220);
  } else {
    world.scorers.slice(0, 6).forEach((s, i) => {
      ctx.fillStyle = s.team === 'comets' ? '#0fb5a3' : '#ff7a86';
      ctx.fillText(`${s.name} (${s.team === 'comets' ? 'COM' : 'WOL'}) ${formatClock(s.at)}`, 640, py + 220 + i * 22);
    });
  }

  // Match stats.
  const statsY = py + 330;
  const possTotal = Math.max(1, world.stats.possession.comets + world.stats.possession.wolves);
  const possC = Math.round((world.stats.possession.comets / possTotal) * 100);
  const rows = [
    ['Shots', world.stats.shots.comets, world.stats.shots.wolves],
    ['On target', world.stats.onTarget.comets, world.stats.onTarget.wolves],
    ['Possession', `${possC}%`, `${100 - possC}%`],
  ];
  ctx.font = `600 15px ${FONT}`;
  rows.forEach(([label, c, w], i) => {
    const y = statsY + i * 26;
    ctx.fillStyle = '#9db8d8';
    ctx.fillText(label, 640, y);
    ctx.fillStyle = '#0fb5a3';
    ctx.fillText(String(c), 500, y);
    ctx.fillStyle = '#ff7a86';
    ctx.fillText(String(w), 780, y);
  });

  for (const b of fulltimeButtons()) drawButton(ctx, b.rect, b.label, { primary: b.id === 'again' });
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
