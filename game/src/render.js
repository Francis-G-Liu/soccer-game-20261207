// render.js — broadcast camera, pre-rendered pitch, crowd, players, ball
// flight, celebrations and weather. The pitch and boards are painted once
// into an off-screen canvas per weather setting, so each frame only draws
// the moving game — a steady 60 fps with no per-frame allocation spikes.
import { PITCH, BALL_R, PLAYER_R, clamp, AD_BOARDS, makeRng } from "./config.js";
import { attacksRight, playerById } from "./state.js";

const PAD = 64;
let pitchCache = { key: "", canvas: null };

export function makeCamera() {
  return { x: PITCH.w / 2, y: PITCH.h / 2, zoom: 1.02, tx: PITCH.w / 2, ty: PITCH.h / 2, tzoom: 1.02 };
}

export function updateCamera(camera, state, dt) {
  if (state.frozen) return; // staged screenshot scenes keep their framing
  const b = state.ball;
  const wide = state.phase === "kickoff";
  camera.tx = b.x;
  camera.ty = b.y;
  const attacking = Math.abs(b.x - PITCH.w / 2) > 260;
  camera.tzoom = wide ? 0.9 : attacking ? 1.52 : 1.34;
  if (state.phase === "shootout") { camera.tx = PITCH.w - 170; camera.ty = PITCH.h / 2; camera.tzoom = 1.65; }
  if (state.phase === "goal" && state.celebration) {
    // Follow the scorer's run to the corner flag.
    camera.tx = state.celebration.corner.x;
    camera.ty = state.celebration.corner.y;
    camera.tzoom = 1.5;
  }
  const k = Math.min(1, dt * 3.2);
  camera.x += (camera.tx - camera.x) * k;
  camera.y += (camera.ty - camera.y) * k;
  camera.zoom += (camera.tzoom - camera.zoom) * Math.min(1, dt * 2.2);
}

export function drawGame(ctx, state, camera, view) {
  const W = view.w, H = view.h;
  const t = performance.now() / 1000;
  ctx.clearRect(0, 0, W, H);
  drawStands(ctx, state, W, H, t);
  ctx.save();
  const scale = Math.min(W / PITCH.w, H / PITCH.h) * camera.zoom;
  const viewW = W / scale, viewH = H / scale;
  let cx = clamp(camera.x, viewW / 2 - 260, PITCH.w - viewW / 2 + 260);
  if (camera.zoom < 1.05) cx += 85; // shift the wide shot left so both goals clear the stats panel
  const cy = clamp(camera.y, viewH / 2 - 120, PITCH.h - viewH / 2 + 120);
  ctx.translate(W / 2, H / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  drawPitchCached(ctx, state);
  drawOffsideLine(ctx, state);
  drawSetPieceMarkers(ctx, state, t);
  drawAim(ctx, state, t);
  drawPlayers(ctx, state, t);
  drawBallTrail(ctx, state);
  drawBall(ctx, state);
  drawParticles(ctx, state);
  ctx.restore();
  drawWeather(ctx, state, W, H, t);
  drawReplayBadge(ctx, state, W, H);
  drawShootoutBoard(ctx, state, W, H);
  if (state.goalFlashT > 0) {
    ctx.strokeStyle = `rgba(255,210,63,${clamp(state.goalFlashT, 0, 1) * 0.9})`;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, W - 6, H - 6);
  }
}

// The crowd: two animated stands with a travelling wave whose height follows
// the crowd-excitement meter, plus waving flags in the home colours.
function drawStands(ctx, state, W, H, t) {
  const night = state.settings.weather === "night";
  ctx.fillStyle = night ? "#0a1626" : "#123a5c";
  ctx.fillRect(0, 0, W, H);
  const excitement = state.crowd;
  const homeKit = state.teams[0].kit, awayKit = state.teams[1].kit;
  // Batched paths: one fill per team colour keeps the stands cheap to draw.
  for (const [color, x0, x1] of [[homeKit, 8, W / 2], [awayKit, W / 2, W]]) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    for (let row = 0; row < 4; row++) {
      for (let x = x0; x < x1; x += 16) {
        const wave = Math.sin(x * 0.018 - t * (2 + excitement * 3) + row * 0.7) * (1.5 + excitement * 5);
        const bounce = state.phase === "goal" ? Math.abs(Math.sin(x * 0.3 + state.phaseT * 9)) * 5 : 0;
        ctx.moveTo(x + 3.6, 9 + row * 11 - bounce + wave * 0.4);
        ctx.arc(x, 9 + row * 11 - bounce + wave * 0.4, 3.6, 0, Math.PI * 2);
        ctx.moveTo(x + 11.6, H - 9 - row * 11 + bounce - wave * 0.4);
        ctx.arc(x + 8, H - 9 - row * 11 + bounce - wave * 0.4, 3.6, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Flags ripple above the home end.
  for (let i = 0; i < 5; i++) {
    const fx = 60 + i * 52, fy = 6;
    const flap = Math.sin(t * 6 + i * 1.7) * 3;
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(fx, fy + 16); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.fillStyle = i % 2 ? homeKit : "#ffd23f";
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(fx + 11, fy + 2 + flap, fx + 22, fy + 5 + flap);
    ctx.lineTo(fx, fy + 9);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.font = "800 13px Arial";
  ctx.textAlign = "center";
  ctx.fillText("AURORA LEAGUE · CHAMPIONSHIP SOCCER", W / 2, 24);
}

function drawPitchCached(ctx, state) {
  const key = state.settings.weather;
  if (pitchCache.key !== key || !pitchCache.canvas) {
    pitchCache = { key, canvas: paintPitch(key) };
  }
  ctx.drawImage(pitchCache.canvas, -PAD, -PAD);
  drawNetRipple(ctx, state);
}

// Painted once per weather: mow stripes, worn patches, markings, goals,
// corner flags and the advertising boards around the pitch.
function paintPitch(weather) {
  const c = document.createElement("canvas");
  c.width = PITCH.w + PAD * 2;
  c.height = PITCH.h + PAD * 2;
  const g = c.getContext("2d");
  g.translate(PAD, PAD);
  const rng = makeRng(20261208);
  // Apron and boards; beyond the apron the canvas stays transparent so
  // the animated crowd stands show through around the pitch.
  g.fillStyle = weather === "night" ? "#07231a" : "#0a4d26";
  g.fillRect(-42, -42, PITCH.w + 84, PITCH.h + 84);
  drawBoards(g, weather);
  // Mow stripes, mown in two directions for a chequered broadcast look.
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    for (let j = 0; j < 8; j++) {
      const dark = (i + j) % 2 === 0;
      g.fillStyle = weather === "night" ? (dark ? "#0a5c2c" : "#0d6e35") : (dark ? "#0f7f3a" : "#149447");
      g.fillRect((PITCH.w / stripes) * i, (PITCH.h / 8) * j, PITCH.w / stripes + 1, PITCH.h / 8 + 1);
    }
  }
  // Worn patches in the busy areas.
  g.fillStyle = "rgba(190,170,90,.09)";
  for (let i = 0; i < 26; i++) {
    const x = rng() * PITCH.w, y = PITCH.h * 0.2 + rng() * PITCH.h * 0.6;
    g.beginPath(); g.ellipse(x, y, 18 + rng() * 42, 8 + rng() * 16, rng() * 3, 0, Math.PI * 2); g.fill();
  }
  // Markings.
  g.strokeStyle = "rgba(255,255,255,.95)";
  g.lineWidth = 3;
  g.strokeRect(4, 4, PITCH.w - 8, PITCH.h - 8);
  g.beginPath(); g.moveTo(PITCH.w / 2, 4); g.lineTo(PITCH.w / 2, PITCH.h - 4); g.stroke();
  g.beginPath(); g.arc(PITCH.w / 2, PITCH.h / 2, 72, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(PITCH.w / 2, PITCH.h / 2, 4, 0, Math.PI * 2); g.fill();
  g.font = "900 17px Arial"; g.textAlign = "center";
  g.fillStyle = "rgba(255,255,255,.34)";
  g.fillText("AURORA LEAGUE", PITCH.w / 2, PITCH.h / 2 + 118);
  for (const side of [0, 1]) {
    const gx = side === 0 ? 4 : PITCH.w - 4;
    const dir = side === 0 ? 1 : -1;
    g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 3;
    g.strokeRect(side === 0 ? 4 : PITCH.w - PITCH.boxW, PITCH.h / 2 - PITCH.boxH / 2, PITCH.boxW, PITCH.boxH);
    g.strokeRect(side === 0 ? 4 : PITCH.w - PITCH.sixW, PITCH.h / 2 - PITCH.sixH / 2, PITCH.sixW, PITCH.sixH);
    g.fillStyle = "#fff";
    g.beginPath(); g.arc(gx + dir * 110, PITCH.h / 2, 4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(gx + dir * 110, PITCH.h / 2, 62, side === 0 ? -0.95 : Math.PI - 0.95, side === 0 ? 0.95 : Math.PI + 0.95); g.stroke();
    // Goal frame with a meshed net.
    const nx = side === 0 ? -24 : PITCH.w;
    g.fillStyle = "rgba(255,255,255,.16)";
    g.fillRect(nx, PITCH.goalY0, 24, PITCH.goalY1 - PITCH.goalY0);
    g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 1;
    for (let y = PITCH.goalY0; y <= PITCH.goalY1; y += 8) { g.beginPath(); g.moveTo(nx, y); g.lineTo(nx + 24, y); g.stroke(); }
    for (let x = 0; x <= 24; x += 8) { g.beginPath(); g.moveTo(nx + x, PITCH.goalY0); g.lineTo(nx + x, PITCH.goalY1); g.stroke(); }
    g.strokeStyle = "#ffffff"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(gx, PITCH.goalY0); g.lineTo(gx, PITCH.goalY1); g.stroke();
    g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,.95)";
    g.beginPath(); g.arc(gx, 4, 14, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(gx, PITCH.h - 4, 14, 0, Math.PI * 2); g.stroke();
    // Corner flags.
    for (const cy of [4, PITCH.h - 4]) {
      g.strokeStyle = "#ffd23f"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(gx, cy); g.lineTo(gx, cy + (cy < PITCH.h / 2 ? 14 : -14)); g.stroke();
      g.fillStyle = "#ffd23f";
      g.beginPath(); g.moveTo(gx, cy + (cy < PITCH.h / 2 ? 14 : -14)); g.lineTo(gx + dir * 10, cy + (cy < PITCH.h / 2 ? 11 : -11)); g.lineTo(gx, cy + (cy < PITCH.h / 2 ? 8 : -8)); g.fill();
    }
  }
  return c;
}

function drawBoards(g, weather) {
  const colors = ["#0b2a44", "#123f5c", "#0e4d64", "#5b2a86"];
  g.font = "900 15px Arial"; g.textAlign = "center";
  const bw = PITCH.w / 4;
  for (let i = 0; i < 4; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(i * bw, -34, bw - 3, 24);
    g.fillRect(i * bw, PITCH.h + 10, bw - 3, 24);
    g.fillStyle = "#eaf6ff";
    g.fillText(AD_BOARDS[i], i * bw + bw / 2, -17);
    g.fillText(AD_BOARDS[i + 4], i * bw + bw / 2, PITCH.h + 27);
  }
  if (weather === "night") {
    g.fillStyle = "rgba(255,255,220,.08)";
    g.fillRect(-PAD, -PAD, PITCH.w + PAD * 2, PITCH.h + PAD * 2);
  }
}

// The net bulges where the ball crossed the line, then settles.
function drawNetRipple(ctx, state) {
  if (!state.netRipple) return;
  const r = state.netRipple;
  const bulge = Math.sin((1.1 - r.t) * 9) * 7 * clamp(r.t, 0, 1);
  const x = r.side === "left" ? -12 : PITCH.w + 12;
  ctx.strokeStyle = "rgba(255,255,255,.85)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, r.y - 30);
  ctx.quadraticCurveTo(x + (r.side === "left" ? -bulge : bulge), r.y, x, r.y + 30);
  ctx.stroke();
}

function drawOffsideLine(ctx, state) {
  if (!state.offsideFlashT || state.offsideFlashT <= 0) return;
  ctx.strokeStyle = "rgba(255,210,63,.9)";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.moveTo(state.offsideLineX, 6);
  ctx.lineTo(state.offsideLineX, PITCH.h - 6);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffd23f";
  ctx.font = "900 13px Arial"; ctx.textAlign = "center";
  ctx.fillText("OFFSIDE LINE", state.offsideLineX, 22);
}

function drawSetPieceMarkers(ctx, state, t) {
  if (state.phase !== "setpiece" || !state.setpiece) return;
  const sp = state.setpiece;
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
  ctx.beginPath(); ctx.arc(sp.x, sp.y, 26 + Math.sin(t * 5) * 2, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  if (state.wall.length) {
    const pts = state.wall.map((id) => playerById(state, id)).filter(Boolean);
    if (pts.length > 1) {
      ctx.strokeStyle = "rgba(255,210,63,.85)"; ctx.lineWidth = 4; ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }
  if (sp.kind === "corner") {
    const gx = attacksRight(state, sp.team) ? PITCH.w : 0;
    const dir = attacksRight(state, sp.team) ? -1 : 1;
    const spots = { near: { x: gx + dir * 55, y: PITCH.h / 2 - 55 }, far: { x: gx + dir * 120, y: PITCH.h / 2 + 60 }, spot: { x: gx + dir * 95, y: PITCH.h / 2 } };
    const spot = spots[sp.routine || "spot"];
    ctx.strokeStyle = "#2ee6a8"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(spot.x, spot.y, 16 + Math.sin(t * 6) * 2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#2ee6a8"; ctx.font = "900 11px Arial"; ctx.textAlign = "center";
    ctx.fillText((sp.routine || "spot").toUpperCase() + " POST", spot.x, spot.y - 22);
  }
}

// Shot aim: a curved arrow while charging, plus a pulsing reticle on the
// goal mouth whenever the mouse is aiming — the keyboard-and-mouse promise.
function drawAim(ctx, state, t) {
  const owner = state.ball.owner !== null ? playerById(state, state.ball.owner) : null;
  if (!owner || owner.team !== 0) return;
  const gx = attacksRight(state, 0) ? PITCH.w : 0;
  const aim = state.charging ? state.aimY : state.mouseAim;
  if (aim !== null && aim !== undefined) {
    const ty = PITCH.h / 2 + aim * 95;
    ctx.strokeStyle = "rgba(255,210,63,.95)"; ctx.lineWidth = 3;
    const r = 13 + Math.sin(t * 7) * 2.5;
    ctx.beginPath(); ctx.arc(gx, ty, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx - r - 6, ty); ctx.lineTo(gx - r + 4, ty);
    ctx.moveTo(gx + r - 4, ty); ctx.lineTo(gx + r + 6, ty);
    ctx.moveTo(gx, ty - r - 6); ctx.lineTo(gx, ty - r + 4);
    ctx.moveTo(gx, ty + r - 4); ctx.lineTo(gx, ty + r + 6);
    ctx.stroke();
  }
  if (!state.charging) return;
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
}

// Kits are drawn in each club's pattern — stripes, hoops, sash or halves —
// so the two teams read instantly even at speed.
function drawKitPattern(ctx, p, team) {
  ctx.save();
  ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = p.role === "GK" ? team.gk : team.kit;
  ctx.fillRect(p.x - PLAYER_R, p.y - PLAYER_R, PLAYER_R * 2, PLAYER_R * 2);
  if (p.role !== "GK") {
    ctx.fillStyle = team.kit2;
    if (team.pattern === "stripes") {
      for (let i = -2; i <= 2; i += 2) ctx.fillRect(p.x + i * 4 - 1.6, p.y - PLAYER_R, 3.2, PLAYER_R * 2);
    } else if (team.pattern === "hoops") {
      for (let i = -2; i <= 2; i += 2) ctx.fillRect(p.x - PLAYER_R, p.y + i * 4 - 1.6, PLAYER_R * 2, 3.2);
    } else if (team.pattern === "sash") {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(-0.7);
      ctx.fillRect(-PLAYER_R - 4, -3.4, PLAYER_R * 2 + 8, 6.8);
      ctx.restore();
    } else if (team.pattern === "halves") {
      ctx.fillRect(p.x, p.y - PLAYER_R, PLAYER_R, PLAYER_R * 2);
    }
  }
  ctx.restore();
}

function drawPlayers(ctx, state, t) {
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    if (!p.onPitch || p.sentOff) continue;
    const team = state.teams[p.team];
    const speed = Math.hypot(p.vx, p.vy);
    const bob = Math.sin(p.runPhase) * clamp(speed / 240, 0, 1) * 1.6;
    const jump = p.celebrate > 0 ? -Math.abs(Math.sin(t * 9 + p.id)) * 5 : 0;
    const py = p.y + bob * 0.4 + jump;
    ctx.fillStyle = "rgba(0,0,0,.28)";
    ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 9, PLAYER_R + 2, 5, 0, 0, Math.PI * 2); ctx.fill();
    if (p.id === state.controlled && p.team === 0) {
      ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, py, PLAYER_R + 6 + Math.sin(t * 6) * 1.2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#ffd23f";
      ctx.beginPath(); ctx.moveTo(p.x - 6, py - PLAYER_R - 16); ctx.lineTo(p.x + 6, py - PLAYER_R - 16); ctx.lineTo(p.x, py - PLAYER_R - 7); ctx.fill();
    }
    if (state.ball.owner === p.id) {
      ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, py, PLAYER_R + 3, 0, Math.PI * 2); ctx.stroke();
    }
    const diveStretch = p.dive > 0 ? 1.35 : 1;
    ctx.save();
    ctx.translate(p.x, py);
    ctx.scale(diveStretch, 1);
    ctx.translate(-p.x, -py);
    const shifted = { ...p, y: py };
    drawKitPattern(ctx, shifted, team);
    ctx.fillStyle = team.shorts;
    ctx.beginPath(); ctx.arc(p.x, py + 4, PLAYER_R - 2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "#10222e"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p.x, py, PLAYER_R, 0, Math.PI * 2); ctx.stroke();
    // Head, leaning into the run; arms up while celebrating a goal.
    const hx = p.x + Math.cos(p.face) * 3, hy = py - 3 + Math.sin(p.face) * 2;
    ctx.fillStyle = "#f2c79b";
    ctx.beginPath(); ctx.arc(hx, hy, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#10222e"; ctx.lineWidth = 2.2;
    if (p.celebrate > 0) {
      ctx.beginPath(); ctx.moveTo(p.x - 4, py - 2); ctx.lineTo(p.x - 10, py - 11); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x + 4, py - 2); ctx.lineTo(p.x + 10, py - 11); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(p.x, py); ctx.lineTo(p.x + Math.cos(p.face) * 13, py + Math.sin(p.face) * 13); ctx.stroke();
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 10px Arial"; ctx.textAlign = "center";
    ctx.fillText(String(p.num), p.x, py + 3.5);
    if (p.yellow > 0) { ctx.fillStyle = "#ffd23f"; ctx.fillRect(p.x + 8, py - 14, 6, 8); }
    if (p.id === state.controlled && p.team === 0) {
      ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(p.x - 16, py + 15, 32, 4);
      ctx.fillStyle = p.stamina > 0.35 ? "#2ee6a8" : "#ff5252"; ctx.fillRect(p.x - 16, py + 15, 32 * p.stamina, 4);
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

function drawBallTrail(ctx, state) {
  for (const t of state.ballTrail) {
    ctx.globalAlpha = clamp(t.life * 2.2, 0, 0.5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(t.x, t.y, BALL_R * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// A classic pentagon ball that spins as it travels and grows as it rises.
function drawBall(ctx, state) {
  const b = state.ball;
  const scale = 1 + b.z / 90;
  const by = b.y - b.z * 0.55;
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.beginPath(); ctx.ellipse(b.x + b.z * 0.25, b.y + 5, BALL_R * scale, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(b.x, by, BALL_R * scale, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#10222e"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(b.x, by, BALL_R * scale, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = "#10222e";
  for (let i = 0; i < 5; i++) {
    const a = b.rot + (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 4.6 * scale, by + Math.sin(a) * 4.6 * scale, 1.9 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath(); ctx.arc(b.x, by, 2.2 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.spin || 0);
    ctx.fillRect(-pt.size / 2, -pt.size * 0.3, pt.size, pt.size * 0.6);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawWeather(ctx, state, W, H, t) {
  if (state.settings.weather === "night") {
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.75);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(2,6,18,.42)");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // Floodlight glows in the four corners.
    for (const [fx, fy] of [[40, 30], [W - 40, 30], [40, H - 30], [W - 40, H - 30]]) {
      const glow = ctx.createRadialGradient(fx, fy, 2, fx, fy, 150);
      glow.addColorStop(0, "rgba(255,250,200,.5)");
      glow.addColorStop(1, "rgba(255,250,200,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(fx, fy, 150, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (state.settings.weather === "rain") {
    ctx.strokeStyle = "rgba(190,225,255,.5)"; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const x = ((i * 137 + t * 190) % W), y = ((i * 89 + t * 540) % H);
      ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 14);
    }
    ctx.stroke();
  }
}

function drawReplayBadge(ctx, state, W, H) {
  if (state.phase !== "replay") return;
  ctx.fillStyle = "rgba(4,24,40,.9)";
  ctx.beginPath(); ctx.roundRect(18, 46, 360, 58, 10); ctx.fill();
  ctx.fillStyle = "#ffd23f"; ctx.font = "900 20px Arial"; ctx.textAlign = "left";
  ctx.fillText("▶ SLOW-MO GOAL REPLAY", 32, 72);
  ctx.fillStyle = "#fff"; ctx.font = "700 13px Arial";
  ctx.fillText("Press Enter to skip", 32, 94);
}

function drawShootoutBoard(ctx, state, W, H) {
  if (state.phase !== "shootout" || !state.shootout) return;
  const so = state.shootout;
  ctx.fillStyle = "rgba(4,24,40,.92)";
  ctx.beginPath(); ctx.roundRect(W / 2 - 230, 44, 460, 96, 14); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "900 20px Arial"; ctx.textAlign = "center";
  ctx.fillText(`PENALTIES  ${state.teams[0].short} ${so.scored[0]} – ${so.scored[1]} ${state.teams[1].short}`, W / 2, 74);
  ctx.font = "700 14px Arial"; ctx.fillStyle = "#ffe9a8";
  ctx.fillText(so.result || "", W / 2, 98);
  // Crowd-noise meter: the stadium holds its breath between kicks.
  ctx.fillStyle = "rgba(255,255,255,.18)";
  ctx.beginPath(); ctx.roundRect(W / 2 - 90, 106, 180, 8, 4); ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.roundRect(W / 2 - 90, 106, 180 * state.crowd, 8, 4); ctx.fill();
  for (const team of [0, 1]) {
    const kicks = so.history.filter((h) => h.team === team);
    for (let i = 0; i < 5; i++) {
      const x = W / 2 - 90 + i * 42, y = team === 0 ? 126 : 136;
      ctx.fillStyle = kicks[i] ? (kicks[i].scored ? "#2ee6a8" : "#ff5252") : "rgba(255,255,255,.25)";
      ctx.beginPath(); ctx.arc(x + (team === 1 ? 120 : -40), y - 6, 7, 0, Math.PI * 2); ctx.fill();
    }
  }
}
