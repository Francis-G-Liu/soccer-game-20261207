// pitch.js — draws Verdant Derby's stadium: striped turf with full markings,
// two goals with nets, advertising boards, floodlit stands and a crowd that
// bounces when the ball crosses the line. Pure Canvas 2D, no image assets.

import { makeRng } from './rng.js';

export const PITCH = {
  x0: 110, y0: 82, x1: 1170, y1: 638,
  get w() { return this.x1 - this.x0; },
  get h() { return this.y1 - this.y0; },
  get cx() { return (this.x0 + this.x1) / 2; },
  get cy() { return (this.y0 + this.y1) / 2; },
};

export const GOAL = {
  mouthHalf: 56,   // half the goal width in pixels
  depth: 30,       // how deep the net box reaches behind the line
  postR: 4.5,
};

export function goalMouth(side) {
  // side: 'left' | 'right' — returns the mouth's y range and line x.
  return {
    x: side === 'left' ? PITCH.x0 : PITCH.x1,
    yTop: PITCH.cy - GOAL.mouthHalf,
    yBot: PITCH.cy + GOAL.mouthHalf,
  };
}

export function posts() {
  const l = goalMouth('left'), r = goalMouth('right');
  return [
    { x: l.x, y: l.yTop }, { x: l.x, y: l.yBot },
    { x: r.x, y: r.yTop }, { x: r.x, y: r.yBot },
  ];
}

const BOARDS = [
  'VERDANT COLA', 'HARBOR AIR', 'PIXEL MOTORS', 'DERBY BANK',
  'TURF & CO', 'NORTHLIGHT', 'COMET SPORTS', 'WOLFWEAR',
];

let crowdDots = null;

function buildCrowd(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const dots = [];
  const palette = ['#d8b26a', '#9fb7d9', '#c96f5a', '#7fb08a', '#e3e0d8', '#5a6f9e', '#b08ac9', '#d98ca6'];
  for (let row = 0; row < 3; row++) {
    for (let x = 70; x < 1215; x += 11) {
      dots.push({ x: x + rng() * 5, y: 16 + row * 13 + rng() * 4, c: palette[Math.floor(rng() * palette.length)], phase: rng() * Math.PI * 2, top: true });
      dots.push({ x: x + rng() * 5, y: 668 + row * 13 + rng() * 4, c: palette[Math.floor(rng() * palette.length)], phase: rng() * Math.PI * 2, top: false });
    }
  }
  return dots;
}

export function drawStadium(ctx, time, crowdExcitement, seed) {
  if (!crowdDots) crowdDots = buildCrowd(seed);
  // Night-sky backdrop and stands.
  const sky = ctx.createLinearGradient(0, 0, 0, 720);
  sky.addColorStop(0, '#0d1b2e');
  sky.addColorStop(0.5, '#10233a');
  sky.addColorStop(1, '#0a1626');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = '#16283f';
  ctx.fillRect(40, 6, 1200, 52);
  ctx.fillRect(40, 662, 1200, 52);
  ctx.fillStyle = '#1d3352';
  ctx.fillRect(40, 54, 1200, 4);
  ctx.fillRect(40, 662, 1200, 4);
  // Crowd dots bob gently; a goal makes the whole stand jump.
  for (const d of crowdDots) {
    const bounce = Math.sin(time * 2.2 + d.phase) * (1 + crowdExcitement * 4) * (0.4 + crowdExcitement);
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y + (d.top ? -bounce : bounce) * 0.6, 3.1, 0, Math.PI * 2);
    ctx.fill();
  }
  drawBoards(ctx);
  drawFloodlightGlow(ctx);
}

function drawBoards(ctx) {
  const yTop = 60, yBot = 640, h = 20;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const bw = 1060 / 4;
  for (let i = 0; i < 4; i++) {
    const x = 110 + i * bw;
    ctx.fillStyle = i % 2 ? '#f2f4f6' : '#123a5e';
    ctx.fillRect(x, yTop, bw - 3, h);
    ctx.fillRect(x, yBot, bw - 3, h);
    ctx.fillStyle = i % 2 ? '#123a5e' : '#ffd94d';
    ctx.fillText(BOARDS[i], x + bw / 2 - 1, yTop + h / 2 + 1);
    ctx.fillText(BOARDS[i + 4], x + bw / 2 - 1, yBot + h / 2 + 1);
  }
}

function drawFloodlightGlow(ctx) {
  const glow = ctx.createRadialGradient(640, 360, 180, 640, 360, 780);
  glow.addColorStop(0, 'rgba(255,255,240,0.10)');
  glow.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 720);
}

export function drawPitch(ctx) {
  const { x0, y0, x1, y1, w, h, cx, cy } = PITCH;
  // Apron around the lines.
  ctx.fillStyle = '#2c7a3f';
  ctx.fillRect(x0 - 26, y0 - 26, w + 52, h + 52);
  // Mowing stripes.
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#35a04d' : '#2f9245';
    ctx.fillRect(x0 + (w / stripes) * i, y0, w / stripes + 1, h);
  }
  // Subtle worn patches near the centre and boxes.
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  ctx.beginPath(); ctx.ellipse(cx, cy, 150, 90, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x0 + 80, cy, 90, 120, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x1 - 80, cy, 90, 120, 0, 0, Math.PI * 2); ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x0, y0, w, h);
  // Halfway line and centre circle.
  line(ctx, cx, y0, cx, y1);
  ctx.beginPath(); ctx.arc(cx, cy, 78, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  // Boxes, spots and arcs at both ends.
  drawEndMarkings(ctx, x0, 1);
  drawEndMarkings(ctx, x1, -1);
  // Corner arcs.
  for (const [x, y, a] of [[x0, y0, 0], [x1, y0, Math.PI / 2], [x1, y1, Math.PI], [x0, y1, -Math.PI / 2]]) {
    ctx.beginPath(); ctx.arc(x, y, 14, a, a + Math.PI / 2); ctx.stroke();
  }
  drawGoal(ctx, 'left');
  drawGoal(ctx, 'right');
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function drawEndMarkings(ctx, lineX, dir) {
  const { y0, y1, cy } = PITCH;
  const boxW = 150, boxH = 300, sixW = 58, sixH = 170;
  ctx.strokeRect(dir > 0 ? lineX : lineX - boxW, cy - boxH / 2, boxW, boxH);
  ctx.strokeRect(dir > 0 ? lineX : lineX - sixW, cy - sixH / 2, sixW, sixH);
  const spotX = lineX + dir * 104;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(spotX, cy, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.arc(spotX, cy, 46, dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93, false);
  ctx.stroke();
  void y0; void y1;
}

export function drawGoal(ctx, side, netRipple = 0) {
  const m = goalMouth(side);
  const dir = side === 'left' ? -1 : 1;
  const backX = m.x + dir * GOAL.depth;
  // Net box.
  ctx.fillStyle = 'rgba(240,248,255,0.16)';
  ctx.fillRect(Math.min(m.x, backX), m.yTop, GOAL.depth, m.yBot - m.yTop);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const x = m.x + dir * (GOAL.depth / 4) * i + Math.sin(netRipple * 18 + i) * netRipple * 2;
    line(ctx, x, m.yTop, x, m.yBot);
  }
  for (let i = 1; i < 6; i++) {
    const y = m.yTop + ((m.yBot - m.yTop) / 6) * i;
    line(ctx, m.x, y, backX, y);
  }
  // Frame and posts.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(Math.min(m.x, backX), m.yTop, GOAL.depth, m.yBot - m.yTop);
  ctx.fillStyle = '#fff';
  for (const y of [m.yTop, m.yBot]) {
    ctx.beginPath(); ctx.arc(m.x, y, GOAL.postR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
