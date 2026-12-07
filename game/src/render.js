// Rendering: pre-drawn pitch markings, broadcast camera, players with readable
// kits, weather and floodlights, pass lanes, shot aim, ball trail and replays.
import { PITCH, TEAMS } from "./config.js";
import { onPitchPlayers } from "./state.js";
import { choosePassTarget, shotAimPoint } from "./rules.js";

const PX = 12; // pixels per metre on the pre-rendered pitch
let pitchCanvas = null;

function buildPitch() {
  const c = document.createElement("canvas");
  const margin = 6 * PX;
  c.width = PITCH.width * PX + margin * 2;
  c.height = PITCH.height * PX + margin * 2;
  const g = c.getContext("2d");
  const X = (m) => margin + m * PX;
  const Y = (m) => margin + m * PX;
  // Mowing stripes.
  for (let i = 0; i < 14; i++) {
    g.fillStyle = i % 2 ? "#2f9e44" : "#37b24d";
    g.fillRect(X(i * (PITCH.width / 14)), Y(0), (PITCH.width / 14) * PX + 1, PITCH.height * PX);
  }
  g.fillStyle = "#2b8a3e";
  g.fillRect(0, 0, c.width, margin); g.fillRect(0, c.height - margin, c.width, margin);
  g.fillRect(0, 0, margin, c.height); g.fillRect(c.width - margin, 0, margin, c.height);
  // Crowd speckle around the ground.
  const shades = ["#e9ecef", "#ffd94d", "#ff8fa3", "#90caf9", "#f1f3f5"];
  for (let i = 0; i < 2600; i++) {
    const edge = Math.floor(Math.random() * 4);
    let x, y;
    if (edge === 0) { x = Math.random() * c.width; y = Math.random() * (margin - 6); }
    else if (edge === 1) { x = Math.random() * c.width; y = c.height - margin + 6 + Math.random() * (margin - 6); }
    else if (edge === 2) { x = Math.random() * (margin - 6); y = Math.random() * c.height; }
    else { x = c.width - margin + 6 + Math.random() * (margin - 6); y = Math.random() * c.height; }
    g.fillStyle = shades[i % shades.length];
    g.fillRect(x, y, 3, 3);
  }
  g.strokeStyle = "rgba(255,255,255,0.92)";
  g.lineWidth = 3;
  g.strokeRect(X(0), Y(0), PITCH.width * PX, PITCH.height * PX);
  const cy = PITCH.height / 2;
  g.beginPath(); g.moveTo(X(PITCH.width / 2), Y(0)); g.lineTo(X(PITCH.width / 2), Y(PITCH.height)); g.stroke();
  g.beginPath(); g.arc(X(PITCH.width / 2), Y(cy), PITCH.centreR * PX, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#fff";
  g.beginPath(); g.arc(X(PITCH.width / 2), Y(cy), 4, 0, Math.PI * 2); g.fill();
  for (const side of [0, 1]) {
    const gx = side === 0 ? 0 : PITCH.width;
    const dir = side === 0 ? 1 : -1;
    // Penalty box and six-yard box.
    g.strokeRect(X(Math.min(gx, gx + dir * PITCH.boxW)), Y(cy - PITCH.boxH / 2), PITCH.boxW * PX, PITCH.boxH * PX);
    g.strokeRect(X(Math.min(gx, gx + dir * PITCH.sixW)), Y(cy - PITCH.sixH / 2), PITCH.sixW * PX, PITCH.sixH * PX);
    g.beginPath(); g.arc(X(gx + dir * PITCH.spot), Y(cy), 4, 0, Math.PI * 2); g.fill();
    // Penalty arc.
    g.beginPath();
    g.arc(X(gx + dir * PITCH.spot), Y(cy), PITCH.centreR * PX, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
    g.stroke();
    // Goal frame and net.
    const netW = 2.2;
    g.strokeStyle = "#ffffff"; g.lineWidth = 4;
    g.strokeRect(X(Math.min(gx, gx - dir * netW)), Y(cy - PITCH.goalHalf), netW * PX, PITCH.goalHalf * 2 * PX);
    g.strokeStyle = "rgba(255,255,255,0.45)"; g.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      g.beginPath(); g.moveTo(X(gx - dir * netW * (i / 5)), Y(cy - PITCH.goalHalf)); g.lineTo(X(gx - dir * netW * (i / 5)), Y(cy + PITCH.goalHalf)); g.stroke();
    }
    for (let i = 1; i < 7; i++) {
      g.beginPath(); g.moveTo(X(gx), Y(cy - PITCH.goalHalf + (i * PITCH.goalHalf * 2) / 7)); g.lineTo(X(gx - dir * netW), Y(cy - PITCH.goalHalf + (i * PITCH.goalHalf * 2) / 7)); g.stroke();
    }
    g.strokeStyle = "rgba(255,255,255,0.92)"; g.lineWidth = 3;
  }
  // Corner arcs.
  for (const [cx, cyy, a0] of [[0, 0, 0], [PITCH.width, 0, Math.PI / 2], [PITCH.width, PITCH.height, Math.PI], [0, PITCH.height, -Math.PI / 2]]) {
    g.beginPath(); g.arc(X(cx), Y(cyy), 1 * PX, a0, a0 + Math.PI / 2); g.stroke();
  }
  pitchCanvas = c;
  return c;
}

export function cameraView(match, canvas, dt) {
  const cam = match.camera;
  const aspect = canvas.width / Math.max(1, canvas.height);
  const normalW = 58;
  const wideW = PITCH.width + 14;
  const wantWide = (match.phase === "kickoff" || match.phase === "halftime" || match.phase === "pens" || match.titleMode) ? 1 : 0;
  if (!match.shotFreeze) cam.wide += (wantWide - cam.wide) * Math.min(1, dt * 1.6);
  const viewW = normalW + (wideW - normalW) * cam.wide;
  const viewH = viewW / aspect;
  const tx = match.phase === "pens" ? (match.attackDir[match.pens ? match.pens.turn : 0] > 0 ? PITCH.width - 8 : 8) : match.ball.x;
  const ty = match.ball.y;
  if (!match.shotFreeze) {
    cam.x += (tx - cam.x) * Math.min(1, dt * 3.2);
    cam.y += (ty - cam.y) * Math.min(1, dt * 3.2);
  }
  cam.x = Math.max(viewW / 2 - 8, Math.min(PITCH.width - viewW / 2 + 8, cam.x));
  cam.y = Math.max(viewH / 2 - 6, Math.min(PITCH.height - viewH / 2 + 6, cam.y));
  if (viewW >= PITCH.width + 10) cam.x = PITCH.width / 2;
  if (viewH >= PITCH.height + 8) cam.y = PITCH.height / 2;
  return { viewW, viewH, scale: canvas.width / viewW, cx: cam.x, cy: cam.y };
}

function worldToScreen(view, canvas, x, y) {
  return {
    x: (x - view.cx) * view.scale + canvas.width / 2,
    y: (y - view.cy) * view.scale + canvas.height / 2,
  };
}

function drawBall(g, view, canvas, ball, time) {
  const s = worldToScreen(view, canvas, ball.x, ball.y);
  const r = Math.max(4, 0.45 * view.scale * (1 + ball.z * 0.12));
  // Shadow stays on the turf; the ball lifts away from it with height.
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath(); g.ellipse(s.x + 2, s.y + 3, r * 0.9, r * 0.5, 0, 0, Math.PI * 2); g.fill();
  const by = s.y - ball.z * view.scale * 0.55;
  g.fillStyle = "#ffffff";
  g.beginPath(); g.arc(s.x, by, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#212529"; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = "#212529";
  const spin = time * 4 + ball.x * 0.6;
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3;
    g.beginPath(); g.arc(s.x + Math.cos(a) * r * 0.5, by + Math.sin(a) * r * 0.5, r * 0.24, 0, Math.PI * 2); g.fill();
  }
  g.beginPath(); g.arc(s.x, by, r * 0.28, 0, Math.PI * 2); g.fill();
}

function drawBallTrail(g, view, canvas, match) {
  const trail = match.trail || [];
  if (trail.length < 2) return;
  g.lineCap = "round";
  for (let i = 1; i < trail.length; i++) {
    const a = worldToScreen(view, canvas, trail[i - 1].x, trail[i - 1].y);
    const b = worldToScreen(view, canvas, trail[i].x, trail[i].y);
    const fade = i / trail.length;
    g.strokeStyle = "rgba(255,255,255," + (fade * 0.4).toFixed(3) + ")";
    g.lineWidth = 1 + fade * 4;
    g.beginPath();
    g.moveTo(a.x, a.y - trail[i - 1].z * view.scale * 0.55);
    g.lineTo(b.x, b.y - trail[i].z * view.scale * 0.55);
    g.stroke();
  }
}

// When you carry the ball, faint lanes show where J and L will go, so a move
// can be shaped at a glance instead of guessed.
function drawPassLanes(g, view, canvas, match, time) {
  const carrier = match.ball.owner;
  if (!carrier || carrier !== match.active || match.phase !== "play") return;
  const from = worldToScreen(view, canvas, carrier.x, carrier.y);
  const target = choosePassTarget(match, carrier, match.attackDir[carrier.team], 0, false);
  if (target) {
    const to = worldToScreen(view, canvas, target.x, target.y);
    g.strokeStyle = "rgba(255,217,77,0.55)";
    g.lineWidth = 2.5;
    g.setLineDash([7, 6]);
    g.lineDashOffset = -time * 30;
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
    g.setLineDash([]);
    g.fillStyle = "rgba(255,217,77,0.9)";
    g.font = "bold 12px Arial"; g.textAlign = "center";
    g.fillText("J", to.x, to.y - 14);
    // Through-ball lane: into the space beyond the same runner.
    const dir = match.attackDir[carrier.team];
    const thru = worldToScreen(view, canvas,
      Math.max(2, Math.min(PITCH.width - 2, target.x + dir * 7)), target.y);
    g.strokeStyle = "rgba(126,231,135,0.5)";
    g.setLineDash([3, 7]);
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(thru.x, thru.y); g.stroke();
    g.setLineDash([]);
    g.fillStyle = "rgba(126,231,135,0.95)";
    g.fillText("L", thru.x, thru.y - 14);
  }
}

function drawShotAimArrow(g, view, canvas, match) {
  const carrier = match.ball.owner;
  if (!match.charging || !carrier || carrier !== match.active) return;
  const aim = shotAimPoint(match, carrier, match.aimY || 0);
  const from = worldToScreen(view, canvas, carrier.x, carrier.y);
  const to = worldToScreen(view, canvas, aim.x, aim.y);
  const charge = Math.max(0.08, match.charge);
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const reach = Math.min(len, 40 + charge * 150);
  const ex = from.x + (dx / len) * reach, ey = from.y + (dy / len) * reach;
  g.strokeStyle = charge > 0.75 ? "#e63946" : charge > 0.45 ? "#ffd94d" : "#7ee787";
  g.lineWidth = 4; g.lineCap = "round";
  g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(ex, ey); g.stroke();
  const a = Math.atan2(dy, dx);
  g.beginPath();
  g.moveTo(ex, ey);
  g.lineTo(ex - Math.cos(a - 0.42) * 13, ey - Math.sin(a - 0.42) * 13);
  g.lineTo(ex - Math.cos(a + 0.42) * 13, ey - Math.sin(a + 0.42) * 13);
  g.closePath(); g.fillStyle = g.strokeStyle; g.fill();
}

function drawPassFlash(g, view, canvas, match) {
  const f = match.passFlash;
  if (!f || f.t > 0.9) return;
  const s = worldToScreen(view, canvas, f.x, f.y);
  const fade = 1 - f.t / 0.9;
  g.strokeStyle = f.through ? "rgba(126,231,135," + fade.toFixed(2) + ")" : "rgba(255,217,77," + fade.toFixed(2) + ")";
  g.lineWidth = 2.5;
  g.beginPath(); g.arc(s.x, s.y, 8 + f.t * 22, 0, Math.PI * 2); g.stroke();
}

function drawStaminaRing(g, view, canvas, p, time) {
  const s = worldToScreen(view, canvas, p.x, p.y);
  const r = Math.max(7, 0.85 * view.scale) + 8;
  g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 3.5;
  g.beginPath(); g.arc(s.x, s.y, r, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = p.stamina > 0.5 ? "#7ee787" : p.stamina > 0.3 ? "#ffd94d" : "#e63946";
  g.beginPath(); g.arc(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.stamina); g.stroke();
}

function drawConfetti(g, view, canvas, match) {
  for (const c of match.fx || []) {
    const s = worldToScreen(view, canvas, c.x, c.y);
    const fade = Math.max(0, 1 - c.t / c.life);
    g.save();
    g.translate(s.x, s.y);
    g.rotate(c.spin + c.t * 5);
    g.globalAlpha = fade;
    g.fillStyle = c.colour;
    g.fillRect(-3, -2, 6, 4);
    g.restore();
  }
  g.globalAlpha = 1;
}

// Weather sits in two layers: a tint over the pitch, then rain in front.
// The floodlit and sunlight looks are pre-rendered to one overlay canvas per
// size, so a frame costs a single drawImage instead of five gradient fills.
let overlayCache = { key: "", canvas: null };
function weatherOverlay(canvas, weather) {
  const key = canvas.width + "x" + canvas.height + ":" + weather;
  if (overlayCache.key === key) return overlayCache.canvas;
  const c = document.createElement("canvas");
  c.width = canvas.width; c.height = canvas.height;
  const g = c.getContext("2d");
  if (weather === "floodlit") {
    g.fillStyle = "rgba(8,16,48,0.28)";
    g.fillRect(0, 0, c.width, c.height);
    for (const [fx, fy] of [[0.08, 0.06], [0.92, 0.06], [0.08, 0.94], [0.92, 0.94]]) {
      const x = c.width * fx, y = c.height * fy;
      const pool = g.createRadialGradient(x, y, 10, x, y, c.width * 0.42);
      pool.addColorStop(0, "rgba(255,244,190,0.20)");
      pool.addColorStop(1, "rgba(255,244,190,0)");
      g.fillStyle = pool;
      g.fillRect(0, 0, c.width, c.height);
    }
    const centre = g.createRadialGradient(c.width / 2, c.height / 2, 40, c.width / 2, c.height / 2, c.width * 0.55);
    centre.addColorStop(0, "rgba(255,250,220,0.10)");
    centre.addColorStop(1, "rgba(10,16,40,0.22)");
    g.fillStyle = centre;
    g.fillRect(0, 0, c.width, c.height);
  } else {
    const sun = g.createLinearGradient(0, 0, 0, c.height);
    sun.addColorStop(0, "rgba(255,246,200,0.08)");
    sun.addColorStop(1, "rgba(255,246,200,0)");
    g.fillStyle = sun;
    g.fillRect(0, 0, c.width, c.height);
  }
  overlayCache = { key, canvas: c };
  return c;
}

function drawWeatherTint(g, canvas, match) {
  if (match.weather === "rain") {
    g.fillStyle = "rgba(70,100,140,0.16)";
    g.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    g.drawImage(weatherOverlay(canvas, match.weather), 0, 0);
  }
}

function drawRainFront(g, canvas, match, time) {
  if (match.weather !== "rain") return;
  g.strokeStyle = "rgba(200,225,255,0.4)";
  g.lineWidth = 1.4;
  g.beginPath();
  const drops = 110;
  for (let i = 0; i < drops; i++) {
    const seed = i * 137.5;
    const x = ((seed * 7.3 + time * 260) % (canvas.width + 60)) - 30;
    const y = ((seed * 3.1 + time * 640) % (canvas.height + 40)) - 20;
    g.moveTo(x, y);
    g.lineTo(x - 4, y + 13);
  }
  g.stroke();
  // Splash rings where drops land.
  g.strokeStyle = "rgba(200,225,255,0.35)";
  for (let i = 0; i < 14; i++) {
    const phase = (time * 1.4 + i * 0.37) % 1;
    const x = ((i * 271.3) % canvas.width);
    const y = ((i * 173.7) % canvas.height);
    g.beginPath();
    g.ellipse(x, y, 3 + phase * 9, 1.5 + phase * 4, 0, 0, Math.PI * 2);
    g.stroke();
  }
}

function drawCrowdBounce(g, canvas, match, time) {
  const lift = match.crowdExcitement || 0;
  if (lift < 0.04) return;
  const shades = ["#e9ecef", "#ffd94d", "#ff8fa3", "#90caf9", "#f1f3f5"];
  for (let i = 0; i < 90; i++) {
    const x = (i / 90) * canvas.width + ((i * 37) % 11);
    const bounce = Math.abs(Math.sin(time * 9 + i * 1.7)) * 7 * lift;
    g.fillStyle = shades[i % shades.length];
    g.fillRect(x, 6 - bounce * 0.4, 4, 4);
    g.fillRect(x, canvas.height - 12 + bounce * 0.4, 4, 4);
  }
}

function drawPlayer(g, view, canvas, p, kit, time, isActive, isCarrier) {
  const s = worldToScreen(view, canvas, p.x, p.y);
  const r = Math.max(7, 0.85 * view.scale);
  const speed = Math.hypot(p.vx, p.vy);
  const bob = Math.sin(time * 10 + p.num * 2.1) * Math.min(2.2, speed * 0.3);
  let diveOff = 0;
  if (p.diveT > 0) diveOff = Math.sin((0.6 - p.diveT) / 0.6 * Math.PI) * r * 1.1 * (p.diveDir || 1);
  g.fillStyle = "rgba(0,0,0,0.32)";
  g.beginPath(); g.ellipse(s.x + 2, s.y + r * 0.75, r * 0.85, r * 0.38, 0, 0, Math.PI * 2); g.fill();
  if (isActive) {
    g.strokeStyle = "#ffd94d"; g.lineWidth = 3;
    g.beginPath(); g.arc(s.x, s.y + bob * 0.3, r + 4 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#ffd94d";
    g.beginPath();
    g.moveTo(s.x - 6, s.y - r - 14); g.lineTo(s.x + 6, s.y - r - 14); g.lineTo(s.x, s.y - r - 6);
    g.closePath(); g.fill();
  }
  // Body: shirt circle, shorts band, head.
  g.fillStyle = kit.shirt;
  g.beginPath(); g.arc(s.x, s.y + bob * 0.3 + diveOff * 0.2, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = kit.shorts;
  g.beginPath(); g.arc(s.x, s.y + bob * 0.3 + r * 0.45, r * 0.72, 0.15 * Math.PI, 0.85 * Math.PI); g.fill();
  g.fillStyle = "#f1c27d";
  g.beginPath(); g.arc(s.x + (p.face || 1) * r * 0.28, s.y + bob * 0.3 - r * 0.15 + diveOff * 0.35, r * 0.42, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1; g.stroke();
  // Number.
  g.fillStyle = kit.shirt === "#e8e8e8" || kit.shirt === "#f2b705" ? "#212529" : "#ffffff";
  g.font = "bold " + Math.max(9, r * 0.85) + "px Arial";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(p.num), s.x, s.y + bob * 0.3 + r * 0.28);
  if (isCarrier) {
    g.fillStyle = "rgba(255,217,77,0.9)";
    g.beginPath(); g.arc(s.x, s.y - r - 4, 3, 0, Math.PI * 2); g.fill();
  }
  if (p.yellows > 0) {
    g.fillStyle = "#ffd94d";
    g.fillRect(s.x + r * 0.6, s.y - r - 6, 6, 9);
  }
}

export function snapshotFrame(match) {
  return {
    ball: { x: match.ball.x, y: match.ball.y, z: match.ball.z, vx: match.ball.vx, vy: match.ball.vy },
    players: [0, 1].flatMap((t) => onPitchPlayers(match, t).map((p) => ({
      x: p.x, y: p.y, vx: p.vx, vy: p.vy, face: p.face, num: p.num, team: t, role: p.role, yellows: p.yellows, diveT: p.diveT, diveDir: p.diveDir,
    }))),
  };
}

export function drawScene(g, canvas, match, view, time, replayFrame) {
  if (!pitchCanvas) buildPitch();
  const margin = 6;
  const tl = worldToScreen(view, canvas, -margin, -margin);
  const w = (PITCH.width + margin * 2) * view.scale;
  const h = (PITCH.height + margin * 2) * view.scale;
  g.fillStyle = match.weather === "floodlit" ? "#0a1f3d" : "#14532d";
  g.fillRect(0, 0, canvas.width, canvas.height);
  // A whisper of camera shake on goals and posts, never enough to lose the ball.
  const shakeAmp = (match.shake || 0) * 5;
  g.save();
  if (shakeAmp > 0.2) g.translate(Math.sin(time * 55) * shakeAmp, Math.cos(time * 47) * shakeAmp * 0.7);
  g.drawImage(pitchCanvas, tl.x, tl.y, w, h);
  drawWeatherTint(g, canvas, match);

  const kits = [TEAMS[match.teamIdx[0]], TEAMS[match.teamIdx[1]]];
  const kitFor = (p) => (p.role === "GK" ? { ...kits[p.team], shirt: kits[p.team].gk } : kits[p.team]);

  if (replayFrame) {
    const sorted = [...replayFrame.players].sort((a, b) => a.y - b.y);
    for (const p of sorted) drawPlayer(g, view, canvas, p, kitFor(p), time, false, false);
    drawBall(g, view, canvas, replayFrame.ball, time);
    drawRainFront(g, canvas, match, time);
    g.restore();
    // Letterbox bars for the replay look.
    g.fillStyle = "rgba(0,0,0,0.85)";
    g.fillRect(0, 0, canvas.width, canvas.height * 0.07);
    g.fillRect(0, canvas.height * 0.93, canvas.width, canvas.height * 0.07);
    return;
  }

  drawPassLanes(g, view, canvas, match, time);
  drawPassFlash(g, view, canvas, match);
  const all = [0, 1].flatMap((t) => onPitchPlayers(match, t)).sort((a, b) => a.y - b.y);
  for (const p of all) {
    drawPlayer(g, view, canvas, p, kitFor(p), time, p === match.active, match.ball.owner === p);
  }
  if (match.active && !match.titleMode) drawStaminaRing(g, view, canvas, match.active, time);
  drawShotAimArrow(g, view, canvas, match);
  drawBallTrail(g, view, canvas, match);
  drawBall(g, view, canvas, match.ball, time);
  drawConfetti(g, view, canvas, match);
  drawRainFront(g, canvas, match, time);
  drawCrowdBounce(g, canvas, match, time);

  // Penalty aim marker.
  if ((match.phase === "pens" && match.pens && match.pens.state === "aim") || match.phase === "penalty") {
    const team = match.phase === "pens" ? match.pens.turn : match.setpiece.team;
    const gx = match.attackDir[team] > 0 ? PITCH.width : 0;
    const aim = match.phase === "pens" ? match.pens.aim : match.penAim || { x: 0, y: 0 };
    const s = worldToScreen(view, canvas, gx, PITCH.height / 2 + aim.y * PITCH.goalHalf * 0.9);
    g.strokeStyle = "#ffd94d"; g.lineWidth = 3;
    g.beginPath(); g.arc(s.x, s.y - Math.max(0, -aim.x) * 10, 12, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(s.x - 16, s.y); g.lineTo(s.x + 16, s.y);
    g.moveTo(s.x, s.y - 16); g.lineTo(s.x, s.y + 16);
    g.stroke();
  }
  // Set-piece ring.
  if (match.phase === "setpiece") {
    const s = worldToScreen(view, canvas, match.ball.x, match.ball.y);
    g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 2;
    g.beginPath(); g.arc(s.x, s.y, 16 + Math.sin(time * 4) * 3, 0, Math.PI * 2); g.stroke();
  }
  g.restore();
}
