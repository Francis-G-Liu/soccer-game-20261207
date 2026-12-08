// Broadcast renderer for Floodlight Final II.
// One fixed broadcast camera frames the whole pitch, both goals, the
// scorebug and the clock at every moment — no sidebars, no popups over the
// play. This edition draws bigger, clearer players, a keeper who visibly
// stretches into full dives, a charged-shot power bar with a curved
// trajectory preview, a slow-motion goal replay, and a crowd whose Mexican
// wave sweeps the stands when the energy rises.

import { LOOK, PITCH, TEAMS, clamp, lerp } from "./config.js";
import { previewShotPath } from "./physics.js";
import { formatClock, periodLabel, playerById } from "./state.js";

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  let width = 1280;
  let height = 720;
  let scale = 8;
  let originX = 0;
  let originY = 0;
  let time = 0;
  const confetti = [];
  const rainDrops = [];
  for (let i = 0; i < 130; i++) rainDrops.push({ x: Math.random(), y: Math.random(), v: 0.6 + Math.random() * 0.7 });
  const crowdSeeds = [];
  for (let i = 0; i < 900; i++) crowdSeeds.push({ x: Math.random(), y: Math.random(), hue: Math.random(), phase: Math.random() * Math.PI * 2 });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const worldW = PITCH.length + PITCH.runOff * 2;
    const worldH = PITCH.width + PITCH.runOff * 2 + 7; // room for stands strips
    scale = Math.min(width / worldW, height / worldH);
    originX = (width - PITCH.length * scale) / 2;
    originY = (height - PITCH.width * scale) / 2;
  }

  function sx(x) {
    return originX + x * scale;
  }
  function sy(y) {
    return originY + y * scale;
  }
  function screenToPitch(px, py) {
    return { x: (px - originX) / scale, y: (py - originY) / scale };
  }

  function burstConfetti() {
    const colors = ["#ffd166", "#0e7c86", "#e4572e", "#ffffff", "#9be15d"];
    for (let i = 0; i < 90; i++) {
      confetti.push({
        x: width / 2 + (Math.random() - 0.5) * width * 0.5,
        y: height * 0.25 + (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 260,
        vy: -60 - Math.random() * 160,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 9,
        color: colors[i % colors.length],
        life: 2.6 + Math.random(),
      });
    }
  }

  function drawStands(match) {
    const topH = originY - PITCH.runOff * scale;
    const bottomY = sy(PITCH.width + PITCH.runOff);
    const night = match.night;
    ctx.fillStyle = night ? "#131a30" : "#7fb2d9";
    ctx.fillRect(0, 0, width, Math.max(topH, 0));
    ctx.fillRect(0, bottomY, width, height - bottomY);
    const energy = match.crowdEnergy || 0.3;
    const wave = match.crowdWave || 0;
    // Crowd dots with a travelling Mexican wave: brightness and height
    // follow a sine sweeping left to right, stronger as energy rises.
    for (const dot of crowdSeeds) {
      const inTop = dot.y < 0.5;
      const bandH = inTop ? Math.max(topH - 6, 4) : Math.max(height - bottomY - 6, 4);
      const baseY = inTop ? 3 + (dot.y * 2) * bandH : bottomY + 3 + ((dot.y - 0.5) * 2) * bandH;
      const wavePhase = dot.x * Math.PI * 4 - wave;
      const lift = Math.max(0, Math.sin(wavePhase)) * energy;
      const bob = Math.sin(time * 3 + dot.phase) * (0.6 + energy * 1.6);
      const y = baseY - lift * 5 + bob * 0.4;
      const bright = 0.45 + lift * 0.55;
      const hue = dot.hue < 0.42 ? "14,124,134" : dot.hue < 0.78 ? "228,87,46" : "240,240,235";
      ctx.fillStyle = "rgba(" + hue + "," + (0.35 + bright * 0.6).toFixed(2) + ")";
      const r = 1.6 + lift * 1.1;
      ctx.beginPath();
      ctx.arc(dot.x * width, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ad boards along both touchlines.
    ctx.fillStyle = night ? "#0b3b45" : "#0e7c86";
    ctx.fillRect(sx(-PITCH.runOff), sy(-PITCH.runOff) - 4, (PITCH.length + PITCH.runOff * 2) * scale, 4);
    ctx.fillRect(sx(-PITCH.runOff), sy(PITCH.width + PITCH.runOff), (PITCH.length + PITCH.runOff * 2) * scale, 4);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "600 " + Math.max(9, scale * 1.1) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    const boards = ["FLOODLIGHT FINAL II", "HARBOR CITY", "EMBER TOWN", "GOLDEN GOAL"];
    for (let i = 0; i < 4; i++) {
      ctx.fillText(boards[i], sx(14 + i * 26), sy(-PITCH.runOff) - 8);
    }
  }

  function drawPitch(match) {
    const night = match.night;
    const x0 = sx(-PITCH.runOff);
    const y0 = sy(-PITCH.runOff);
    const w = (PITCH.length + PITCH.runOff * 2) * scale;
    const h = (PITCH.width + PITCH.runOff * 2) * scale;
    // Mowing stripes along the length.
    const stripes = 14;
    for (let i = 0; i < stripes; i++) {
      const light = i % 2 === 0;
      ctx.fillStyle = night ? (light ? "#1d7a3a" : "#176b32") : (light ? "#3aa655" : "#2f9448");
      ctx.fillRect(x0 + (w / stripes) * i, y0, w / stripes + 1, h);
    }
    if (night) {
      const glow = ctx.createRadialGradient(width / 2, height / 2, height * 0.2, width / 2, height / 2, width * 0.75);
      glow.addColorStop(0, "rgba(255,244,200,0.10)");
      glow.addColorStop(1, "rgba(4,8,24,0.28)");
      ctx.fillStyle = glow;
      ctx.fillRect(x0, y0, w, h);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = Math.max(1.4, scale * 0.16);
    const L = PITCH.length;
    const W = PITCH.width;
    ctx.strokeRect(sx(0), sy(0), L * scale, W * scale);
    ctx.beginPath();
    ctx.moveTo(sx(L / 2), sy(0));
    ctx.lineTo(sx(L / 2), sy(W));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx(L / 2), sy(W / 2), PITCH.circleRadius * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(sx(L / 2), sy(W / 2), Math.max(2, scale * 0.22), 0, Math.PI * 2);
    ctx.fill();
    for (const side of [0, 1]) {
      const gx = side === 0 ? 0 : L;
      const dirIn = side === 0 ? 1 : -1;
      ctx.strokeRect(sx(gx), sy(W / 2 - PITCH.boxWidth / 2), dirIn * PITCH.boxLength * scale, PITCH.boxWidth * scale);
      ctx.strokeRect(sx(gx), sy(W / 2 - PITCH.sixWidth / 2), dirIn * PITCH.sixLength * scale, PITCH.sixWidth * scale);
      ctx.beginPath();
      ctx.arc(sx(gx + dirIn * PITCH.spotDistance), sy(W / 2), Math.max(1.8, scale * 0.2), 0, Math.PI * 2);
      ctx.fill();
      // Penalty arc.
      ctx.beginPath();
      const arcCx = sx(gx + dirIn * PITCH.spotDistance);
      const a0 = side === 0 ? -0.93 : Math.PI - 0.93;
      const a1 = side === 0 ? 0.93 : Math.PI + 0.93;
      ctx.arc(arcCx, sy(W / 2), PITCH.circleRadius * scale, a0, a1, side !== 0);
      ctx.stroke();
      drawGoal(gx, dirIn);
    }
    for (const cx of [0, L]) {
      for (const cy of [0, W]) {
        ctx.beginPath();
        ctx.arc(sx(cx), sy(cy), PITCH.cornerArc * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function drawGoal(gx, dirIn) {
    const W = PITCH.width;
    const top = sy(W / 2 - PITCH.goalWidth / 2);
    const bottom = sy(W / 2 + PITCH.goalWidth / 2);
    const x = sx(gx);
    const depth = dirIn * -PITCH.goalDepth * scale;
    // Net box.
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(Math.min(x, x + depth), top, Math.abs(depth), bottom - top);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const nx = x + (depth / 4) * i;
      ctx.beginPath();
      ctx.moveTo(nx, top);
      ctx.lineTo(nx, bottom);
      ctx.stroke();
    }
    for (let i = 1; i < 5; i++) {
      const ny = top + ((bottom - top) / 5) * i;
      ctx.beginPath();
      ctx.moveTo(x, ny);
      ctx.lineTo(x + depth, ny);
      ctx.stroke();
    }
    // Posts and bar.
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(2.4, scale * 0.3);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    for (const py of [top, bottom]) {
      ctx.beginPath();
      ctx.arc(x, py, Math.max(2.6, scale * 0.32), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer(match, p, framePos) {
    const team = TEAMS[p.team];
    const isKeeper = p.role === "GK";
    const x = sx(framePos ? framePos.x : p.x);
    const y = sy(framePos ? framePos.y : p.y);
    const face = framePos ? framePos.face : p.face;
    const speed = Math.hypot(p.vx, p.vy);
    const bob = Math.sin(p.runPhase * 2.2) * Math.min(speed * 0.35, 2.2);
    const r = scale * 0.62 * LOOK.playerScale;
    // Shadow.
    ctx.fillStyle = "rgba(0,0,0," + LOOK.shadowAlpha + ")";
    ctx.beginPath();
    ctx.ellipse(x + r * 0.25, y + r * 0.55, r * (isKeeper && p.dive > 0.1 ? 1.7 : 1.05), r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y + bob * 0.3);
    if (isKeeper && p.dive > 0.08) {
      // Full-stretch dive: body laid out toward the ball, arms extended.
      const diveAngle = p.diveDirY < 0 ? -Math.PI / 2 : Math.PI / 2;
      ctx.rotate(diveAngle * p.dive * 0.92);
      ctx.scale(1 + p.dive * 0.75, 1 - p.dive * 0.22);
    } else if (p.slide > 0) {
      ctx.rotate(face + Math.PI / 2);
      ctx.scale(1.35, 0.78);
    } else {
      ctx.rotate(face);
    }
    // Legs (running scissor).
    const legSwing = Math.sin(p.runPhase * 2.2) * r * 0.5;
    ctx.strokeStyle = team.shorts;
    ctx.lineWidth = r * 0.42;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, -r * 0.35);
    ctx.lineTo(-r * 0.75 + legSwing * 0.4, -r * 0.62);
    ctx.moveTo(-r * 0.2, r * 0.35);
    ctx.lineTo(-r * 0.75 - legSwing * 0.4, r * 0.62);
    ctx.stroke();
    // Torso: shirt with trim band.
    ctx.fillStyle = isKeeper ? team.gkShirt : team.shirt;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.02, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isKeeper ? team.gkDark : team.shirtDark;
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, 0, r * 0.62, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.trim;
    ctx.fillRect(r * 0.32, -r * 0.78, r * 0.16, r * 1.56);
    // Arms: keepers reach, outfielders pump.
    ctx.strokeStyle = isKeeper ? team.gkShirt : team.shirt;
    ctx.lineWidth = r * 0.34;
    const armReach = isKeeper ? r * (0.9 + p.dive * 0.9) : r * 0.7;
    ctx.beginPath();
    ctx.moveTo(r * 0.3, -r * 0.6);
    ctx.lineTo(r * 0.3 + armReach * 0.7, -r * 0.95 - (isKeeper ? p.dive * r * 0.3 : legSwing * 0.3));
    ctx.moveTo(r * 0.3, r * 0.6);
    ctx.lineTo(r * 0.3 + armReach * 0.7, r * 0.95 + (isKeeper ? p.dive * r * 0.3 : -legSwing * 0.3));
    ctx.stroke();
    if (isKeeper) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(r * 0.3 + armReach * 0.72, -r * 0.97 - p.dive * r * 0.3, r * 0.24, 0, Math.PI * 2);
      ctx.arc(r * 0.3 + armReach * 0.72, r * 0.97 + p.dive * r * 0.3, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
    // Head.
    ctx.fillStyle = team.skin[p.index % team.skin.length];
    ctx.beginPath();
    ctx.arc(r * 0.55, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b2118";
    ctx.beginPath();
    ctx.arc(r * 0.42, 0, r * 0.34, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();
    ctx.restore();
    // Shirt number, upright for readability.
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 " + Math.max(8, r * 0.78) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(p.number), x, y + bob * 0.3);
    ctx.textBaseline = "alphabetic";
    // Stamina tick for the controlled player.
    if (p.id === match.controlledId && !match.attract) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(x - r * 1.1, y + r * 1.55, r * 2.2, 3.5);
      ctx.fillStyle = p.stamina > 0.5 ? "#9be15d" : "#ffd166";
      ctx.fillRect(x - r * 1.1, y + r * 1.55, r * 2.2 * p.stamina, 3.5);
    }
    if (p.celebrate > 0) {
      ctx.fillStyle = "rgba(255,209,102,0.9)";
      ctx.font = "800 " + Math.max(10, r) + "px system-ui, sans-serif";
      ctx.fillText("★", x, y - r * 1.7 - Math.sin(time * 6 + p.index) * 2);
    }
  }

  function drawBall(match, frameBall) {
    const ball = frameBall || match.ball;
    const x = sx(ball.x);
    const y = sy(ball.y);
    const lift = (ball.z || 0) * scale * 0.55;
    const r = scale * 0.34 * LOOK.ballScale * (1 + (ball.z || 0) * 0.06);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(x + 2, y + r * 0.7, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = y - lift;
    const grad = ctx.createRadialGradient(x - r * 0.35, by - r * 0.35, r * 0.2, x, by, r);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#c9d4dc");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,30,40,0.55)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // Pentagon patches spinning with the ball.
    ctx.fillStyle = "#22303c";
    const spin = ball.spin || 0;
    for (let i = 0; i < 5; i++) {
      const a = spin + (i * Math.PI * 2) / 5;
      const px = x + Math.cos(a) * r * 0.58;
      const py = by + Math.sin(a) * r * 0.58;
      ctx.beginPath();
      ctx.arc(px, py, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, by, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    // Motion streak on hard shots.
    const speed = Math.hypot(match.ball.vx, match.ball.vy);
    if (!frameBall && speed > 16) {
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = r * 0.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - match.ball.vx * scale * 0.045, by - match.ball.vy * scale * 0.045);
      ctx.lineTo(x, by);
      ctx.stroke();
    }
  }

  function drawShotPreview(match, inputState) {
    if (!match.chargeActive || match.attract) return;
    const carrier = playerById(match, match.ball.owner);
    if (!carrier) return;
    const gx = match.attackDir[carrier.team] > 0 ? PITCH.length : 0;
    let aimY = PITCH.width / 2;
    if (inputState && inputState.aimX !== null && inputState.aimX !== undefined) {
      const aim = screenToPitch(inputState.aimX, inputState.aimY);
      aimY = clamp(aim.y, PITCH.width / 2 - 4.4, PITCH.width / 2 + 4.4);
    }
    const curve = clamp((PITCH.width / 2 - aimY) * 0.16, -0.75, 0.75);
    const pts = previewShotPath(match, carrier, gx, aimY, 0.35 + match.charge * 0.65, curve);
    ctx.fillStyle = "rgba(255,209,102,0.95)";
    pts.forEach((pt, i) => {
      const r = 3.4 - i * 0.12;
      ctx.beginPath();
      ctx.arc(sx(pt.x), sy(pt.y), Math.max(r, 1.2), 0, Math.PI * 2);
      ctx.fill();
    });
    // Power bar above the shooter: green to red as the charge builds.
    const bx = sx(carrier.x);
    const by = sy(carrier.y) - scale * 1.9;
    const bw = scale * 3.4;
    ctx.fillStyle = "rgba(8,12,24,0.72)";
    ctx.beginPath();
    ctx.roundRect(bx - bw / 2 - 3, by - 5, bw + 6, 11, 5);
    ctx.fill();
    const hue = 120 - match.charge * 120;
    ctx.fillStyle = "hsl(" + hue + ",85%,55%)";
    ctx.beginPath();
    ctx.roundRect(bx - bw / 2, by - 2.5, bw * match.charge, 6, 3);
    ctx.fill();
  }

  function drawScorebug(match, view) {
    const pad = 12;
    const bugW = Math.min(430, width * 0.52);
    const bugH = 64;
    const x = pad;
    const y = pad;
    ctx.fillStyle = "rgba(7,11,24,0.86)";
    ctx.beginPath();
    ctx.roundRect(x, y, bugW, bugH, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // Team chips.
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.beginPath();
    ctx.roundRect(x + 8, y + 8, 44, 20, 5);
    ctx.fill();
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.beginPath();
    ctx.roundRect(x + 8, y + 34, 44, 20, 5);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("HAR", x + 30, y + 22);
    ctx.fillText("EMB", x + 30, y + 48);
    ctx.textAlign = "left";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.fillText("Harbor City", x + 60, y + 22);
    ctx.fillText("Ember Town", x + 60, y + 48);
    ctx.font = "900 20px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(String(match.score[0]), x + bugW - 92, y + 24);
    ctx.fillText(String(match.score[1]), x + bugW - 92, y + 50);
    // Clock block.
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.roundRect(x + bugW - 80, y + 8, 70, 48, 7);
    ctx.fill();
    ctx.fillStyle = "#141a2e";
    ctx.textAlign = "center";
    ctx.font = "900 17px system-ui, sans-serif";
    ctx.fillText(formatClock(match), x + bugW - 45, y + 30);
    ctx.font = "800 8.5px system-ui, sans-serif";
    ctx.fillText(periodLabel(match), x + bugW - 45, y + 45);
    // Momentum ribbon under the bug.
    const ribY = y + bugH + 5;
    ctx.fillStyle = "rgba(7,11,24,0.7)";
    ctx.beginPath();
    ctx.roundRect(x, ribY, bugW, 14, 6);
    ctx.fill();
    const mid = x + bugW / 2;
    const mom = clamp(match.momentum, -1, 1);
    ctx.fillStyle = mom >= 0 ? TEAMS[0].shirt : TEAMS[1].shirt;
    ctx.beginPath();
    ctx.roundRect(Math.min(mid, mid + mom * bugW * 0.46), ribY + 3, Math.abs(mom) * bugW * 0.46, 8, 4);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "700 8px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("MOMENTUM", x + 8, ribY + 10.5);
    // Possession + shots mini-line.
    const possTotal = Math.max(match.stats[0].possession + match.stats[1].possession, 0.001);
    const poss0 = Math.round((match.stats[0].possession / possTotal) * 100);
    ctx.textAlign = "right";
    ctx.fillText("POSS " + poss0 + "-" + (100 - poss0) + " · SHOTS " + match.stats[0].shots + "-" + match.stats[1].shots + " · SAVES " + match.stats[0].saves + "-" + match.stats[1].saves, x + bugW - 8, ribY + 10.5);
    if (match.shootout) drawShootoutPips(match, x, ribY + 22);
    if (view && view.screen === "title") return;
    if (match.paused) {
      ctx.fillStyle = "rgba(7,11,24,0.55)";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 34px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED — press P to resume", width / 2, height / 2);
    }
  }

  function drawShootoutPips(match, x, y) {
    const so = match.shootout;
    ctx.fillStyle = "rgba(7,11,24,0.86)";
    ctx.beginPath();
    ctx.roundRect(x, y, 190, 40, 8);
    ctx.fill();
    for (let team = 0; team < 2; team++) {
      for (let i = 0; i < Math.max(5, so.kicks[team].length); i++) {
        const px = x + 34 + i * 20;
        const py = y + 13 + team * 16;
        const kick = so.kicks[team][i];
        ctx.fillStyle = kick === undefined ? "rgba(255,255,255,0.25)" : kick === 1 ? "#9be15d" : "#e4572e";
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 10px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(team === 0 ? "HAR" : "EMB", x + 8, y + 16 + team * 16);
    }
  }

  function drawBannerAndCommentary(match, view) {
    if (match.messageTimer > 0 && match.message) {
      const a = clamp(match.messageTimer / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = "900 " + Math.min(52, width * 0.055) + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      const wText = ctx.measureText(match.message).width + 56;
      ctx.fillStyle = "rgba(7,11,24,0.82)";
      ctx.beginPath();
      ctx.roundRect(width / 2 - wText / 2, height * 0.16, wText, 66, 12);
      ctx.fill();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(match.message, width / 2, height * 0.16 + 45);
      ctx.restore();
    }
    if (match.commentary && !(view && view.screen === "fulltime")) {
      ctx.fillStyle = "rgba(7,11,24,0.78)";
      const text = match.commentary;
      ctx.font = "600 14.5px system-ui, sans-serif";
      const wText = Math.min(ctx.measureText(text).width + 36, width * 0.86);
      ctx.beginPath();
      ctx.roundRect(width / 2 - wText / 2, height - 44, wText, 30, 8);
      ctx.fill();
      ctx.fillStyle = "#eef3f6";
      ctx.textAlign = "center";
      ctx.fillText(text, width / 2, height - 24, width * 0.84);
    }
  }

  function drawReplay(match) {
    const rm = match.replayMode;
    if (!rm) return null;
    const idx = Math.min(Math.floor(rm.timer * 60), rm.frames.length - 1);
    const frame = rm.frames[idx];
    // Thin letterbox + REPLAY tag: cinematic without hiding the goals.
    ctx.fillStyle = "rgba(4,6,16,0.85)";
    ctx.fillRect(0, 0, width, 26);
    ctx.fillRect(0, height - 26, width, 26);
    ctx.fillStyle = "#ffd166";
    ctx.font = "900 15px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("● SLOW-MOTION REPLAY", 16, 18);
    ctx.textAlign = "right";
    ctx.fillText("FLOODLIGHT FINAL II", width - 16, 18);
    return frame;
  }

  function drawTitle(match, view) {
    // The attract match plays live behind this: title sits in the top band
    // and controls in the bottom band, pitch fully visible between them.
    ctx.fillStyle = "rgba(5,8,20,0.45)";
    ctx.fillRect(0, 0, width, 108);
    ctx.fillRect(0, height - 92, width, 92);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd166";
    ctx.font = "900 " + Math.min(44, width * 0.05) + "px system-ui, sans-serif";
    ctx.fillText("FLOODLIGHT FINAL II", width / 2, 52);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.fillText("Harbor City (teal) vs Ember Town (amber) — Golden Goal edition", width / 2, 78);
    ctx.font = "600 13.5px system-ui, sans-serif";
    ctx.fillStyle = "#dbe7ee";
    ctx.fillText("LIVE DEMO PLAYING — press Enter or tap to take control", width / 2, 98);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.fillText("WASD move · J pass · K through ball · hold Space to charge a curved shot (watch the preview dots)", width / 2, height - 58);
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillStyle = "#dbe7ee";
    ctx.fillText("E press · Q switch · T substitute · P pause · N day/night · M sound · S settings", width / 2, height - 34);
    if (match.cup) drawCupBracket(match, width / 2, 118);
  }

  function drawCupBracket(match, cx, top) {
    const cup = match.cup;
    ctx.fillStyle = "rgba(7,11,24,0.82)";
    const bw = Math.min(560, width * 0.7);
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, top, bw, 74, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "800 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CUP — " + cup.roundNames[cup.round].toUpperCase(), cx, top + 18);
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 11.5px system-ui, sans-serif";
    const ties = cup.bracket[cup.round];
    const lines = ties.map((t) => t.home + " v " + t.away + (t.score ? "  " + t.score[0] + "-" + t.score[1] : ""));
    ctx.fillText(lines.join("   ·   "), cx, top + 40, bw - 24);
    ctx.fillStyle = "#9fb6c4";
    ctx.font = "600 10.5px system-ui, sans-serif";
    ctx.fillText(cup.champion ? "Champions: " + cup.champion : cup.playerAlive ? "Win to advance. Level ties go to golden goal, then penalties." : "Harbor City are out — press Enter for a new cup.", cx, top + 60);
  }

  function drawSettings(match, view) {
    ctx.fillStyle = "rgba(5,8,20,0.78)";
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd166";
    ctx.font = "900 32px system-ui, sans-serif";
    ctx.fillText("SETTINGS", width / 2, height * 0.24);
    const s = view.settings;
    const rows = [
      ["1 / 2 / 3", "Difficulty: " + s.difficulty],
      ["H", "Half length: " + s.halfSeconds + "s (" + (s.halfSeconds * 2) + "s match)"],
      ["N", "Floodlights: " + (s.night ? "night" : "day")],
      ["R", "Rain: " + (s.rain ? "on — slicker ball" : "off")],
      ["C", "Cup mode: " + (s.cup ? "on — three knockout rounds" : "off — single match")],
      ["M", "Sound: " + (s.muted ? "muted" : "on")],
    ];
    ctx.font = "600 16px system-ui, sans-serif";
    rows.forEach((row, i) => {
      const y = height * 0.34 + i * 32;
      ctx.fillStyle = "#9fb6c4";
      ctx.textAlign = "right";
      ctx.fillText(row[0], width / 2 - 16, y);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "left";
      ctx.fillText(row[1], width / 2 + 4, y);
    });
    ctx.textAlign = "center";
    ctx.fillStyle = "#dbe7ee";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText("Enter: kick off · P: back to title", width / 2, height * 0.34 + rows.length * 32 + 30);
  }

  function drawFullTime(match) {
    ctx.fillStyle = "rgba(5,8,20,0.55)";
    ctx.fillRect(0, 0, width, 120);
    ctx.fillRect(0, height - 150, width, 150);
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd166";
    ctx.font = "900 38px system-ui, sans-serif";
    ctx.fillText("FULL TIME", width / 2, 54);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 24px system-ui, sans-serif";
    let line = "Harbor City " + match.score[0] + " — " + match.score[1] + " Ember Town";
    if (match.shootout && match.shootout.done) {
      const a = match.shootout.kicks[0].reduce((s, v) => s + v, 0);
      const b = match.shootout.kicks[1].reduce((s, v) => s + v, 0);
      line += "  (pens " + a + "-" + b + ")";
    }
    ctx.fillText(line, width / 2, 88);
    const s0 = match.stats[0];
    const s1 = match.stats[1];
    const poss = Math.round((s0.possession / Math.max(s0.possession + s1.possession, 0.001)) * 100);
    ctx.font = "600 14.5px system-ui, sans-serif";
    ctx.fillStyle = "#dbe7ee";
    ctx.fillText("Possession " + poss + "-" + (100 - poss) + " · Shots " + s0.shots + "-" + s1.shots + " · On target " + s0.onTarget + "-" + s1.onTarget + " · Saves " + s0.saves + "-" + s1.saves, width / 2, height - 108);
    ctx.fillText("Corners " + s0.corners + "-" + s1.corners + " · Fouls " + s0.fouls + "-" + s1.fouls + " · Passes " + s0.passes + "-" + s1.passes, width / 2, height - 84);
    if (match.events.length) {
      ctx.fillStyle = "#9fb6c4";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillText(match.events.slice(-4).map((e) => e.minute + "' " + e.text).join("  ·  "), width / 2, height - 58, width * 0.9);
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.fillText(match.cup && match.cup.playerAlive && !match.cup.champion ? "Press Enter for the next cup round" : "Press Enter to play again", width / 2, height - 28);
    if (match.cup) drawCupBracket(match, width / 2, 126);
  }

  function drawTouchControls(inputState) {
    if (!inputState || !inputState.touchActive) return;
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.arc(84, height - 92, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(84 + inputState.stickX * 30, height - 92 + inputState.stickY * 30, 24, 0, Math.PI * 2);
    ctx.fill();
    for (const btn of [{ label: "PASS", x: width - 150 }, { label: "SHOOT", x: width - 64 }]) {
      ctx.fillStyle = "rgba(255,209,102,0.28)";
      ctx.beginPath();
      ctx.arc(btn.x, height - 92, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(btn.label, btn.x, height - 88);
    }
  }

  function drawRain(match, dt) {
    if (!match.rain) return;
    ctx.strokeStyle = "rgba(190,220,255,0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const drop of rainDrops) {
      drop.y += drop.v * dt * 1.4;
      drop.x += dt * 0.08;
      if (drop.y > 1) {
        drop.y = -0.02;
        drop.x = Math.random();
      }
      const x = drop.x * width;
      const y = drop.y * height;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 11);
    }
    ctx.stroke();
  }

  function drawConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.life -= dt;
      if (c.life <= 0) {
        confetti.splice(i, 1);
        continue;
      }
      c.vy += 320 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.globalAlpha = clamp(c.life, 0, 1);
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function draw(match, inputState, view, dt) {
    time += dt || 0.016;
    ctx.fillStyle = match.night ? "#0c1224" : "#5b8fc4";
    ctx.fillRect(0, 0, width, height);
    drawStands(match);
    drawPitch(match);
    const replayFrame = drawReplay(match);
    // Players sorted by y so nearer shirts overlap correctly.
    const ordered = match.players.filter((p) => p.onPitch && !p.sentOff).slice().sort((a, b) => a.y - b.y);
    for (const p of ordered) {
      let framePos = null;
      if (replayFrame) {
        const idx = match.players.indexOf(p);
        framePos = replayFrame.players[idx] || null;
      }
      drawPlayer(match, p, framePos);
    }
    drawBall(match, replayFrame ? replayFrame.ball : null);
    if (!replayFrame) drawShotPreview(match, inputState);
    // Title / full-time bands sit under the scorebug so the bug and clock
    // stay crisp in every screenshot.
    if (view && view.screen === "title") drawTitle(match, view);
    if (view && view.screen === "fulltime") drawFullTime(match);
    drawScorebug(match, view);
    drawBannerAndCommentary(match, view);
    drawRain(match, dt || 0.016);
    drawConfetti(dt || 0.016);
    drawTouchControls(inputState);
    if (view && view.screen === "settings") drawSettings(match, view);
  }

  return { draw, resize, screenToPitch, burstConfetti };
}
