// render.js — broadcast camera, pitch, players, ball flight, overlays and weather.
import { PITCH, BALL_R, PLAYER_R, clamp } from "./config.js";
import { attacksRight, playerById } from "./state.js";

export function makeCamera() {
  return { x: PITCH.w / 2, y: PITCH.h / 2, zoom: 1.02, tx: PITCH.w / 2, ty: PITCH.h / 2, tzoom: 1.02 };
}

export function updateCamera(camera, state, dt) {
  const b = state.ball;
  const wide = state.phase === "kickoff";
  camera.tx = b.x;
  camera.ty = b.y;
  const attacking = Math.abs(b.x - PITCH.w / 2) > 260;
  camera.tzoom = wide ? 0.9 : attacking ? 1.52 : 1.34;
  if (state.phase === "shootout") { camera.tx = PITCH.w - 170; camera.ty = PITCH.h / 2; camera.tzoom = 1.65; }
  const k = Math.min(1, dt * 3.2);
  camera.x += (camera.tx - camera.x) * k;
  camera.y += (camera.ty - camera.y) * k;
  camera.zoom += (camera.tzoom - camera.zoom) * Math.min(1, dt * 2.2);
}

export function drawGame(ctx, state, camera, view) {
  const W = view.w, H = view.h;
  ctx.clearRect(0, 0, W, H);
  drawStands(ctx, state, W, H);
  ctx.save();
  const scale = Math.min(W / PITCH.w, H / PITCH.h) * camera.zoom;
  const viewW = W / scale, viewH = H / scale;
  let cx = clamp(camera.x, viewW / 2 - 260, PITCH.w - viewW / 2 + 260);
  if (camera.zoom < 1.05) cx += 62; // shift the wide shot left so both goals clear the stats panel
  const cy = clamp(camera.y, viewH / 2 - 120, PITCH.h - viewH / 2 + 120);
  ctx.translate(W / 2, H / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  drawPitch(ctx, state);
  drawAimArrow(ctx, state);
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  drawParticles(ctx, state);
  ctx.restore();
  drawWeather(ctx, state, W, H);
  drawReplayBadge(ctx, state, W, H);
  drawShootoutBoard(ctx, state, W, H);
}

function drawStands(ctx, state, W, H) {
  const night = state.settings.weather === "night";
  ctx.fillStyle = night ? "#0a1626" : "#123a5c";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = night ? "#16283f" : "#1d5a86";
  for (let row = 0; row < 4; row++) {
    for (let x = 8; x < W; x += 18) {
      const bounce = state.phase === "goal" ? Math.abs(Math.sin(x * 0.3 + state.phaseT * 9)) * 4 : 0;
      ctx.beginPath();
      ctx.arc(x, 10 + row * 13 - bounce, 4.4, 0, Math.PI * 2);
      ctx.arc(x + 9, H - 12 - row * 13 + bounce, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.font = "800 13px Arial";
  ctx.textAlign = "center";
  ctx.fillText("AURORA LEAGUE · CHAMPIONSHIP SOCCER", W / 2, 24);
}

function drawPitch(ctx, state) {
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? "#149447" : "#0f7f3a";
    if (state.settings.weather === "night") ctx.fillStyle = i % 2 ? "#0d6e35" : "#0a5c2c";
    ctx.fillRect((PITCH.w / stripes) * i, 0, PITCH.w / stripes + 1, PITCH.h);
  }
  ctx.strokeStyle = "rgba(255,255,255,.95)";
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, PITCH.w - 8, PITCH.h - 8);
  ctx.beginPath(); ctx.moveTo(PITCH.w / 2, 4); ctx.lineTo(PITCH.w / 2, PITCH.h - 4); ctx.stroke();
  ctx.beginPath(); ctx.arc(PITCH.w / 2, PITCH.h / 2, 72, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(PITCH.w / 2, PITCH.h / 2, 4, 0, Math.PI * 2); ctx.fill();
  for (const side of [0, 1]) {
    const gx = side === 0 ? 4 : PITCH.w - 4;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(side === 0 ? 4 : PITCH.w - PITCH.boxW, PITCH.h / 2 - PITCH.boxH / 2, PITCH.boxW, PITCH.boxH);
    ctx.strokeRect(side === 0 ? 4 : PITCH.w - PITCH.sixW, PITCH.h / 2 - PITCH.sixH / 2, PITCH.sixW, PITCH.sixH);
    ctx.beginPath(); ctx.arc(gx + dir * 110, PITCH.h / 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(gx + dir * 110, PITCH.h / 2, 62, side === 0 ? -0.95 : Math.PI - 0.95, side === 0 ? 0.95 : Math.PI + 0.95); ctx.stroke();
    // Goal frame and net.
    ctx.fillStyle = "rgba(255,255,255,.22)";
    ctx.fillRect(side === 0 ? -24 : PITCH.w, PITCH.goalY0, 24, PITCH.goalY1 - PITCH.goalY0);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(gx, PITCH.goalY0); ctx.lineTo(gx, PITCH.goalY1); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,.95)";
    // Corner arcs.
    ctx.beginPath(); ctx.arc(gx, 4, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(gx, PITCH.h - 4, 14, 0, Math.PI * 2); ctx.stroke();
  }
  if (state.phase === "setpiece" && state.setpiece) {
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(state.setpiece.x, state.setpiece.y, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawPlayers(ctx, state) {
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    if (!p.onPitch || p.sentOff) continue;
    const team = state.teams[p.team];
    const kit = p.role === "GK" ? team.gk : team.kit;
    ctx.fillStyle = "rgba(0,0,0,.28)";
    ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 9, PLAYER_R + 2, 5, 0, 0, Math.PI * 2); ctx.fill();
    if (p.id === state.controlled && p.team === 0) {
      ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R + 6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath(); ctx.moveTo(p.x - 6, p.y - PLAYER_R - 16); ctx.lineTo(p.x + 6, p.y - PLAYER_R - 16); ctx.lineTo(p.x, p.y - PLAYER_R - 7); ctx.fill();
    }
    if (state.ball.owner === p.id) {
      ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R + 3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = kit;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = team.shorts;
    ctx.beginPath(); ctx.arc(p.x, p.y + 4, PLAYER_R - 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
    ctx.strokeStyle = "#10222e"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#f2c79b";
    ctx.beginPath(); ctx.arc(p.x, p.y - 3, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#10222e"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(p.face) * 13, p.y + Math.sin(p.face) * 13); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 10px Arial"; ctx.textAlign = "center";
    ctx.fillText(String(p.num), p.x, p.y + 3.5);
    if (p.yellow > 0) { ctx.fillStyle = "#ffd23f"; ctx.fillRect(p.x + 8, p.y - 14, 6, 8); }
    if (p.id === state.controlled && p.team === 0) {
      ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(p.x - 16, p.y + 15, 32, 4);
      ctx.fillStyle = p.stamina > 0.35 ? "#2ee6a8" : "#ff5252"; ctx.fillRect(p.x - 16, p.y + 15, 32 * p.stamina, 4);
    }
  }
  const owner = state.ball.owner !== null ? playerById(state, state.ball.owner) : null;
  if (owner) {
    ctx.fillStyle = "rgba(4,24,40,.88)";
    const label = `${state.teams[owner.team].short} #${owner.num} ${owner.name}`;
    ctx.font = "800 12px Arial";
    const w = ctx.measureText(label).width + 16;
    ctx.beginPath(); ctx.roundRect(owner.x - w / 2, owner.y - 38, w, 19, 6); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    ctx.fillText(label, owner.x, owner.y - 24);
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  const scale = 1 + b.z / 90;
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.beginPath(); ctx.ellipse(b.x + b.z * 0.25, b.y + 5, BALL_R * scale, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(b.x, b.y - b.z * 0.55, BALL_R * scale, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#10222e"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = "#10222e";
  ctx.beginPath(); ctx.arc(b.x, b.y - b.z * 0.55, 2.4 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x - 4 * scale, b.y - b.z * 0.55 + 3, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x + 4 * scale, b.y - b.z * 0.55 + 3, 1.7, 0, Math.PI * 2); ctx.fill();
}

function drawAimArrow(ctx, state) {
  if (!state.charging) return;
  const owner = state.ball.owner !== null ? playerById(state, state.ball.owner) : null;
  if (!owner || owner.team !== 0) return;
  const gx = attacksRight(state, 0) ? PITCH.w : 0;
  const ty = PITCH.h / 2 + state.aimY * 95;
  const ang = Math.atan2(ty - owner.y, gx - owner.x);
  const len = 70 + state.charge * 190;
  const ex = owner.x + Math.cos(ang) * len, ey = owner.y + Math.sin(ang) * len;
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(owner.x, owner.y);
  ctx.quadraticCurveTo(owner.x + Math.cos(ang) * len * 0.5, owner.y + Math.sin(ang) * len * 0.5 + state.aimY * 18, ex, ey);
  ctx.stroke();
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(ex, ey, 8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.arc(gx, ty, 12, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x, pt.y, pt.size, pt.size * 0.6);
  }
  ctx.globalAlpha = 1;
}

function drawWeather(ctx, state, W, H) {
  if (state.settings.weather === "night") {
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.75);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(2,6,18,.42)");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  }
  if (state.settings.weather === "rain") {
    ctx.strokeStyle = "rgba(190,225,255,.5)"; ctx.lineWidth = 1.4;
    ctx.beginPath();
    const t = performance.now() / 16;
    for (let i = 0; i < 90; i++) {
      const x = ((i * 137 + t * 3) % W), y = ((i * 89 + t * 9) % H);
      ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 14);
    }
    ctx.stroke();
  }
}

function drawReplayBadge(ctx, state, W, H) {
  if (state.phase !== "replay") return;
  ctx.fillStyle = "rgba(4,24,40,.9)";
  ctx.beginPath(); ctx.roundRect(18, 46, 330, 58, 10); ctx.fill();
  ctx.fillStyle = "#ffd23f"; ctx.font = "900 20px Arial"; ctx.textAlign = "left";
  ctx.fillText("▶ GOAL REPLAY", 32, 72);
  ctx.fillStyle = "#fff"; ctx.font = "700 13px Arial";
  ctx.fillText("Press Enter to skip", 32, 94);
}

function drawShootoutBoard(ctx, state, W, H) {
  if (state.phase !== "shootout" || !state.shootout) return;
  const so = state.shootout;
  ctx.fillStyle = "rgba(4,24,40,.92)";
  ctx.beginPath(); ctx.roundRect(W / 2 - 230, 44, 460, 86, 14); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "900 20px Arial"; ctx.textAlign = "center";
  ctx.fillText(`PENALTIES  ${state.teams[0].short} ${so.scored[0]} – ${so.scored[1]} ${state.teams[1].short}`, W / 2, 74);
  ctx.font = "700 14px Arial"; ctx.fillStyle = "#ffe9a8";
  ctx.fillText(so.result || "", W / 2, 98);
  for (const team of [0, 1]) {
    const kicks = so.history.filter((h) => h.team === team);
    for (let i = 0; i < 5; i++) {
      const x = W / 2 - 90 + i * 42, y = team === 0 ? 112 : 122;
      ctx.fillStyle = kicks[i] ? (kicks[i].scored ? "#2ee6a8" : "#ff5252") : "rgba(255,255,255,.25)";
      ctx.beginPath(); ctx.arc(x + (team === 1 ? 120 : -40), y - 6, 7, 0, Math.PI * 2); ctx.fill();
    }
  }
}
