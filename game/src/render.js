// Broadcast-style rendering: tilted pitch, crowd stands, kit figures,
// scoreboard, live stats, momentum bar and the commentary ticker.
import { PITCH, VIEW, clamp, lerp } from './config.js';
import { clockLabel } from './match.js';

export function makeCamera() { return { x: 0, y: 0 }; }
const SCALE = VIEW.w / VIEW.span;
const YSQUASH = 0.64;

export function worldToScreen(cam, x, y) {
  return { x: VIEW.w / 2 + (x - cam.x) * SCALE, y: VIEW.h * 0.54 + (y - cam.y) * SCALE * YSQUASH };
}
export function screenToWorld(cam, sx, sy) {
  return { x: cam.x + (sx - VIEW.w / 2) / SCALE, y: cam.y + (sy - VIEW.h * 0.54) / (SCALE * YSQUASH) };
}

export function updateCamera(cam, ball, dt) {
  const tx = clamp(ball.x * 0.82, -PITCH.w / 2 + VIEW.span / 2 - 6, PITCH.w / 2 - VIEW.span / 2 + 6);
  const ty = clamp(ball.y * 0.45, -10, 10);
  cam.x = lerp(cam.x, tx, Math.min(1, dt * 3.2));
  cam.y = lerp(cam.y, ty, Math.min(1, dt * 3.2));
}

function drawCrowd(ctx, s, t) {
  const w = s.opts.weatherObj;
  ctx.fillStyle = w.sky; ctx.fillRect(0, 0, VIEW.w, 92);
  ctx.fillStyle = '#10141f'; ctx.fillRect(0, VIEW.h - 46, VIEW.w, 46);
  const wave = Math.sin(t * 1.4) * 2;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 160; i++) {
      const x = (i * 8 + (row % 2) * 4) % VIEW.w;
      const bounce = Math.sin(t * 3 + i * 0.35 + row) * (1 + s.crowdHeat * 2.2) + (Math.sin(i * 0.12 - t * 2.2) > 0.86 ? -5 - s.crowdHeat * 3 : 0);
      ctx.fillStyle = ['#d9d9d9', '#e63b4e', '#2f7fe0', '#ffd23f', '#8b93a7'][(i * 7 + row * 3) % 5];
      ctx.globalAlpha = 0.55 + w.crowd * 0.45;
      ctx.fillRect(x, 14 + row * 17 + bounce + wave * 0.3, 4.5, 6);
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(8,10,18,0.85)'; ctx.fillRect(0, 84, VIEW.w, 22);
  ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('★ AURORA CUP ★  ·  PASS · PRESS · SHOOT  ·  ★ AURORA CUP ★', VIEW.w / 2, 100);
  if (w.light > 0) {
    const g = ctx.createRadialGradient(VIEW.w / 2, 300, 120, VIEW.w / 2, 380, 760);
    g.addColorStop(0, 'rgba(255,246,200,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  if (s.rain) {
    ctx.strokeStyle = 'rgba(190,220,255,0.4)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < 130; i++) { const x = (i * 97 + t * 420) % VIEW.w, y = (i * 61 + t * 560) % VIEW.h; ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 11); }
    ctx.stroke();
  }
}

function drawPitch(ctx, cam, s) {
  const w = s.opts.weatherObj;
  const tl = worldToScreen(cam, -PITCH.w / 2 - 4, -PITCH.h / 2 - 4);
  const br = worldToScreen(cam, PITCH.w / 2 + 4, PITCH.h / 2 + 4);
  ctx.fillStyle = w.grassB; ctx.fillRect(0, 106, VIEW.w, VIEW.h - 152);
  for (let i = 0; i < 14; i++) {
    const a = worldToScreen(cam, -PITCH.w / 2 + i * (PITCH.w / 14), -PITCH.h / 2 - 4);
    const b = worldToScreen(cam, -PITCH.w / 2 + (i + 1) * (PITCH.w / 14), PITCH.h / 2 + 4);
    ctx.fillStyle = i % 2 ? w.grassA : w.grassB;
    ctx.fillRect(a.x, 106, b.x - a.x, VIEW.h - 152);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 2.4;
  const line = (x1, y1, x2, y2) => { const a = worldToScreen(cam, x1, y1), b = worldToScreen(cam, x2, y2); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  const rect = (x1, y1, x2, y2) => { const a = worldToScreen(cam, x1, y1), b = worldToScreen(cam, x2, y2); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); };
  rect(-PITCH.w / 2, -PITCH.h / 2, PITCH.w / 2, PITCH.h / 2);
  line(0, -PITCH.h / 2, 0, PITCH.h / 2);
  const c = worldToScreen(cam, 0, 0);
  ctx.beginPath(); ctx.ellipse(c.x, c.y, PITCH.circle * SCALE, PITCH.circle * SCALE * YSQUASH, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(c.x, c.y, 3, 0, Math.PI * 2); ctx.fill();
  for (const dir of [-1, 1]) {
    rect(dir * (PITCH.w / 2 - PITCH.boxW), -PITCH.boxH / 2, dir * PITCH.w / 2, PITCH.boxH / 2);
    rect(dir * (PITCH.w / 2 - PITCH.sixW), -PITCH.sixH / 2, dir * PITCH.w / 2, PITCH.sixH / 2);
    const spot = worldToScreen(cam, dir * (PITCH.w / 2 - PITCH.spot), 0);
    ctx.beginPath(); ctx.arc(spot.x, spot.y, 3, 0, Math.PI * 2); ctx.fill();
    // goal frame + net
    const g1 = worldToScreen(cam, dir * PITCH.w / 2, -PITCH.goalW / 2), g2 = worldToScreen(cam, dir * PITCH.w / 2, PITCH.goalW / 2);
    const back = worldToScreen(cam, dir * (PITCH.w / 2 + 1.6), 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
    ctx.strokeRect(Math.min(g1.x, back.x), g1.y, Math.abs(back.x - g1.x), g2.y - g1.y);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.stroke();
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  }
  void tl; void br;
}

function drawPlayerFigure(ctx, cam, p, kit, controlled, t) {
  const pos = worldToScreen(cam, p.x, p.y);
  const depth = 1 + (p.y + PITCH.h / 2) / PITCH.h * 0.25;
  const h = 30 * depth, wdt = 13 * depth;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(pos.x, pos.y + 2, wdt * 0.75, 4.5 * depth, 0, 0, Math.PI * 2); ctx.fill();
  if (controlled) {
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(pos.x, pos.y + 2, wdt * 1.15, 6.5 * depth, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(pos.x - 5, pos.y - h - 12); ctx.lineTo(pos.x + 5, pos.y - h - 12); ctx.lineTo(pos.x, pos.y - h - 4); ctx.fill();
  }
  const run = Math.hypot(p.vx, p.vy) > 1 ? Math.sin(t * 11 + p.id * 2) * 3.2 * depth : 0;
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(pos.x - wdt / 2, pos.y - h * 0.42 + Math.abs(run) * 0.3, wdt * 0.42, h * 0.42);
  ctx.fillRect(pos.x + wdt * 0.08, pos.y - h * 0.42 + Math.abs(-run) * 0.3, wdt * 0.42, h * 0.42);
  ctx.fillStyle = kit.shirt;
  ctx.fillRect(pos.x - wdt / 2, pos.y - h, wdt, h * 0.58);
  ctx.fillStyle = kit.trim; ctx.fillRect(pos.x - wdt / 2, pos.y - h, wdt, 3.4 * depth);
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(pos.x, pos.y - h - 4.5 * depth, 4.6 * depth, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a1c10'; ctx.beginPath(); ctx.arc(pos.x, pos.y - h - 6 * depth, 4.4 * depth, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kit.trim; ctx.font = `bold ${Math.round(9 * depth)}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText(String(p.number), pos.x, pos.y - h * 0.62);
  if (p.kickAnim > 0) { ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pos.x, pos.y - 3, 9 * depth, 0.4, 2.4); ctx.stroke(); }
  // stamina pip for the controlled player
  if (controlled) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(pos.x - 12, pos.y - h - 20, 24, 4);
    ctx.fillStyle = p.stamina > 0.4 ? '#37e08b' : '#e63b4e'; ctx.fillRect(pos.x - 12, pos.y - h - 20, 24 * p.stamina, 4);
  }
}

function drawBall(ctx, cam, ball) {
  const pos = worldToScreen(cam, ball.x, ball.y);
  const zPx = ball.z * 9;
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(pos.x, pos.y + 2, 7 - Math.min(3, ball.z), 3, 0, 0, Math.PI * 2); ctx.fill();
  const r = 6.5 + ball.z * 0.7;
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(pos.x, pos.y - zPx, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#20242e';
  ctx.beginPath(); ctx.arc(pos.x, pos.y - zPx, r * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(pos.x - r * 0.55, pos.y - zPx + r * 0.4, r * 0.24, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(pos.x + r * 0.55, pos.y - zPx - r * 0.35, r * 0.24, 0, Math.PI * 2); ctx.fill();
}

function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(8,12,22,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.stroke();
}

function drawHUD(ctx, s, t) {
  const [a, b] = s.teams;
  panel(ctx, 16, 116, 430, 54);
  ctx.textAlign = 'left'; ctx.fillStyle = a.def.shirt; ctx.fillRect(28, 130, 14, 26);
  ctx.fillStyle = b.def.shirt; ctx.fillRect(414, 130, 14, 26);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText(`${a.def.short}  ${a.score} – ${b.score}  ${b.def.short}`, 52, 146);
  ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 17px system-ui, sans-serif';
  const phaseLabel = s.phase === 'shootout' ? 'SHOOTOUT' : s.goldenGoal ? 'GOLDEN GOAL' : s.half === 1 ? '1ST HALF' : '2ND HALF';
  ctx.fillText(`${clockLabel(s)}  ${phaseLabel}`, 52, 166);
  // live stats
  panel(ctx, VIEW.w - 252, 116, 236, 118);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.fillText('LIVE STATS', VIEW.w - 236, 136);
  ctx.font = '12.5px system-ui, sans-serif';
  const poss = a.stats.possession + b.stats.possession || 1;
  const rows = [
    ['Possession', `${Math.round(a.stats.possession / poss * 100)}%`, `${Math.round(b.stats.possession / poss * 100)}%`],
    ['Shots', a.stats.shots, b.stats.shots], ['On target', a.stats.onTarget, b.stats.onTarget],
    ['Fouls', a.stats.fouls, b.stats.fouls], ['Corners', a.stats.corners, b.stats.corners],
    ['Subs left', a.subsLeft, b.subsLeft],
  ];
  rows.forEach((r, i) => {
    const y = 156 + i * 13.5;
    ctx.fillStyle = '#aeb8cc'; ctx.fillText(r[0], VIEW.w - 236, y);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(String(r[1]), VIEW.w - 96, y); ctx.fillText(String(r[2]), VIEW.w - 30, y); ctx.textAlign = 'left';
  });
  // momentum bar
  panel(ctx, VIEW.w / 2 - 170, VIEW.h - 86, 340, 34);
  ctx.fillStyle = '#aeb8cc'; ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('MOMENTUM', VIEW.w / 2, VIEW.h - 70);
  ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(VIEW.w / 2 - 150, VIEW.h - 64, 300, 8);
  const mw = clamp(Math.abs(s.momentum), 0, 1) * 150;
  ctx.fillStyle = s.momentum >= 0 ? a.def.shirt : b.def.shirt;
  ctx.fillRect(s.momentum >= 0 ? VIEW.w / 2 : VIEW.w / 2 - mw, VIEW.h - 64, mw, 8);
  // commentary ticker
  panel(ctx, 16, VIEW.h - 86, 470, 34);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.fillText('LIVE', 28, VIEW.h - 63);
  ctx.fillStyle = '#fff'; ctx.font = '13px system-ui, sans-serif';
  const latest = s.commentary[0]?.text || '';
  ctx.fillText(latest.slice(0, 52), 66, VIEW.h - 63);
  // cards / subs strip
  ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#aeb8cc';
  const cards = s.teams.flatMap((tm) => tm.players.filter((p) => p.yellows > 0 || p.sentOff).map((p) => `${p.sentOff ? '🟥' : '🟨'} ${tm.def.short} #${p.number}`));
  if (cards.length) ctx.fillText(cards.join('   '), 16, 190);
  if (s.bannerT > 0) {
    ctx.globalAlpha = clamp(s.bannerT, 0, 1);
    ctx.font = 'bold 44px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(s.banner, VIEW.w / 2 + 3, 243);
    ctx.fillStyle = '#ffd23f'; ctx.fillText(s.banner, VIEW.w / 2, 240);
    ctx.globalAlpha = 1;
  }
  if (s.hintT > 0 && s.hint) {
    panel(ctx, VIEW.w / 2 - 330, VIEW.h - 132, 660, 30, 0.75);
    ctx.fillStyle = '#d9ecff'; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(s.hint, VIEW.w / 2, VIEW.h - 112);
  }
  if (s.phase === 'shootout' && s.shootout) drawShootoutHUD(ctx, s);
  if (s.setpiece?.kind === 'penalty') {
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Aim with W/S or mouse — press L / click to strike', VIEW.w / 2, 280);
  }
  void t;
}

function drawShootoutHUD(ctx, s) {
  const so = s.shootout;
  panel(ctx, VIEW.w / 2 - 220, 196, 440, 92, 0.9);
  ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('PENALTY SHOOTOUT', VIEW.w / 2, 222);
  s.teams.forEach((tm, i) => {
    const y = 246 + i * 22;
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(tm.def.short, VIEW.w / 2 - 190, y);
    for (let k = 0; k < 5; k++) {
      ctx.beginPath(); ctx.arc(VIEW.w / 2 - 120 + k * 30, y - 4, 8, 0, Math.PI * 2);
      const kick = so.kicks[i][k];
      ctx.fillStyle = kick === undefined ? 'rgba(255,255,255,0.2)' : kick ? '#37e08b' : '#e63b4e'; ctx.fill();
    }
  });
  if (so.result) { ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(so.result, VIEW.w / 2, 306); }
  else if (so.turn === s.humanIdx) { ctx.fillStyle = '#d9ecff'; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Aim with W/S — press L to shoot', VIEW.w / 2, 306); }
}

function drawAim(ctx, cam, s) {
  if (!s.charging || !s.ball.owner || s.ball.owner.team.idx !== s.humanIdx) return;
  const p = s.ball.owner;
  const from = worldToScreen(cam, s.ball.x, s.ball.y);
  const goalX = p.team.dir * PITCH.w / 2;
  const aimY = clamp(s.ball.y * 0.4 + (s.aimWorldY ?? 0) * 0.35, -4.2, 4.2);
  const to = worldToScreen(cam, goalX, aimY);
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
  ctx.beginPath(); ctx.moveTo(from.x, from.y - 4);
  ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 - 30 - s.charge * 40, to.x, to.y - 6); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(to.x, to.y - 6, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(from.x - 26, from.y - 46, 52, 7);
  ctx.fillStyle = s.charge > 0.8 ? '#e63b4e' : '#37e08b'; ctx.fillRect(from.x - 26, from.y - 46, 52 * s.charge, 7);
}

function drawCelebration(ctx, s, t) {
  if (s.phase !== 'goal') return;
  for (let i = 0; i < 90; i++) {
    const x = (i * 53 + t * 90) % VIEW.w, y = ((i * 97 + t * 190) % (VIEW.h - 120)) + 60;
    ctx.fillStyle = ['#ffd23f', '#e63b4e', '#2f7fe0', '#37e08b', '#ffffff'][i % 5];
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * 3 + i); ctx.fillRect(-4, -2, 8, 4); ctx.restore();
  }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(s.replay?.active ? 'REPLAY — press Enter to skip' : '', VIEW.w / 2, VIEW.h - 140);
}

export function drawTouchControls(ctx, input) {
  if (!input.touch.active && !('ontouchstart' in window)) return;
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(205, 518, 58, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(205 + input.touch.jx * 34, 518 + input.touch.jy * 34, 22, 0, Math.PI * 2); ctx.fill();
  const labels = ['PASS', 'SHOOT', 'THRU', 'TACKLE'];
  labels.forEach((label, i) => {
    const x = 854 + i * 122, y = 518;
    ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label, x, y + 4);
  });
  ctx.globalAlpha = 1;
}

export function drawScene(ctx, cam, s, t, input) {
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  drawCrowd(ctx, s, t);
  drawPitch(ctx, cam, s);
  const replayOn = s.phase === 'goal' && s.replay?.active && s.replay.frames.length > 4;
  if (replayOn) {
    s.replay.i = Math.min(s.replay.frames.length - 1, s.replay.i + 0.45);
    const f = s.replay.frames[Math.floor(s.replay.i)];
    const sorted = [...f.players].sort((a, b) => a.y - b.y);
    for (const fp of sorted) {
      if (fp.sentOff) continue;
      const tm = s.teams[fp.team];
      drawPlayerFigure(ctx, cam, { ...fp, vx: 0, vy: 0, id: fp.num, kickAnim: 0, stamina: 1 }, fp.num === 1 ? { ...tm.def, shirt: tm.def.gk } : tm.def, false, t);
    }
    drawBall(ctx, cam, f.ball);
    ctx.fillStyle = 'rgba(255,210,63,0.9)'; ctx.font = 'bold 16px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('◉ SLOW-MOTION REPLAY', 20, 206);
  } else {
    const all = s.teams.flatMap((tm) => tm.players.filter((p) => !p.sentOff).map((p) => ({ p, tm }))).sort((a, b) => a.p.y - b.p.y);
    for (const { p, tm } of all) {
      const kit = p.role === 'GK' ? { ...tm.def, shirt: tm.def.gk } : tm.def;
      drawPlayerFigure(ctx, cam, p, kit, p === s.controlled && s.phase === 'play', t);
    }
    drawBall(ctx, cam, s.ball);
  }
  drawAim(ctx, cam, s);
  drawCelebration(ctx, s, t);
  drawHUD(ctx, s, t);
  if (input) drawTouchControls(ctx, input);
}
