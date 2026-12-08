// Broadcast renderer: the whole pitch, both goals and the scoreboard stay in frame.
// Players are drawn as readable kit sprites with numbers; overlays hug the edges
// so the match itself is never covered.

import { PITCH, TEAMS, clamp } from "./config.js";
import { formatClock, periodLabel, playerById } from "./state.js";

const VIEW_W = 1280;
const VIEW_H = 720;

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  let layout = computeLayout();
  let crowdPhase = 0;
  let crowdExcitement = 0.25;
  let confetti = [];
  let rainDrops = [];
  for (let i = 0; i < 160; i++) rainDrops.push({ x: Math.random(), y: Math.random(), v: 0.5 + Math.random() * 0.7 });

  function computeLayout() {
    const topBar = 62;
    const bottomBar = 40;
    const marginX = 34;
    const pitchX = marginX;
    const pitchY = topBar + 10;
    const pitchW = VIEW_W - marginX * 2;
    const pitchH = VIEW_H - topBar - bottomBar - 22;
    return {
      topBar,
      bottomBar,
      pitchX,
      pitchY,
      pitchW,
      pitchH,
      sx: pitchW / PITCH.length,
      sy: pitchH / PITCH.width,
    };
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || VIEW_W;
    const h = canvas.clientHeight || VIEW_H;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    layout = computeLayout();
    return { w, h, dpr };
  }

  function px(x) {
    return layout.pitchX + x * layout.sx;
  }
  function py(y) {
    return layout.pitchY + y * layout.sy;
  }
  let viewTransform = { scale: 1, ox: 0, oy: 0 };

  function screenToPitch(nx, ny) {
    const sx = (nx * canvas.width - viewTransform.ox) / viewTransform.scale;
    const sy = (ny * canvas.height - viewTransform.oy) / viewTransform.scale;
    return {
      x: clamp((sx - layout.pitchX) / layout.sx, 0, PITCH.length),
      y: clamp((sy - layout.pitchY) / layout.sy, 0, PITCH.width),
    };
  }

  function draw(match, input, view, dt) {
    crowdPhase += dt * (2 + crowdExcitement * 6);
    crowdExcitement = clamp(crowdExcitement - dt * 0.12, 0.2, 1);
    if (match.phase === "celebrate") crowdExcitement = 1;
    const scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
    const ox = (canvas.width - VIEW_W * scale) / 2;
    const oy = (canvas.height - VIEW_H * scale) / 2;
    viewTransform = { scale, ox, oy };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = match.night ? "#0c1224" : "#6f9fc4";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    drawStands(match);
    drawPitch(match);
    drawGoals(match);
    if (match.replayMode && match.replay.length > 4) drawReplay(match, dt);
    else {
      drawPlayers(match, input, view);
      drawBall(match);
    }
    if (match.rain) drawRain(dt);
    if (match.night) drawFloodlights();
    drawScoreboard(match);
    drawStatsStrip(match);
    if (match.shotMode !== "end") drawCommentary(match);
    drawBanners(match, view);
    drawConfetti(dt);
    if (view.screen === "title") drawTitlePanel(match, view);
    if (view.screen === "settings") drawSettingsPanel(match, view);
    if (view.screen === "fulltime") drawFullTimePanel(match, view);
    if (match.phase === "shootout" && match.shootout) drawShootoutStrip(match);
    if (input && input.touchMode) drawTouchControls(input);
  }

  function drawStands(match) {
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    if (match.night) {
      grad.addColorStop(0, "#10182e");
      grad.addColorStop(0.5, "#16223f");
      grad.addColorStop(1, "#0c1224");
    } else {
      grad.addColorStop(0, "#7fb2d9");
      grad.addColorStop(0.5, "#a8cbe8");
      grad.addColorStop(1, "#6f9fc4");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const yTop = 6 + r * 9;
      const yBottom = VIEW_H - 8 - r * 9;
      for (let i = 0; i < 130; i++) {
        const x = 8 + i * 9.8;
        const bounce = Math.sin(crowdPhase * 3 + i * 0.7 + r) * crowdExcitement * 1.6;
        ctx.fillStyle = crowdColor(i, r, match.night);
        ctx.fillRect(x, yTop + bounce, 5, 5);
        ctx.fillRect(x, yBottom + bounce, 5, 5);
      }
    }
    ctx.fillStyle = match.night ? "rgba(6,10,22,0.85)" : "rgba(24,44,66,0.55)";
    ctx.fillRect(0, 0, VIEW_W, layout.topBar);
    ctx.fillRect(0, VIEW_H - layout.bottomBar, VIEW_W, layout.bottomBar);
  }

  function crowdColor(i, r, night) {
    const palette = night
      ? ["#d9e2f2", "#f2c14e", "#7fd1c0", "#e4572e", "#a8b8e8"]
      : ["#26466b", "#c94f2e", "#2e7d6b", "#e8b93e", "#5b7fa6"];
    return palette[(i * 7 + r * 3) % palette.length];
  }

  function drawPitch(match) {
    const { pitchX, pitchY, pitchW, pitchH } = layout;
    ctx.fillStyle = match.night ? "#1d5c2e" : "#2e7d3b";
    ctx.fillRect(pitchX - 10, pitchY - 8, pitchW + 20, pitchH + 16);
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      if (i % 2 === 0) continue;
      ctx.fillStyle = match.night ? "rgba(255,255,255,0.045)" : "rgba(255,255,255,0.06)";
      ctx.fillRect(pitchX + (pitchW / bands) * i, pitchY, pitchW / bands, pitchH);
    }
    if (match.rain) {
      ctx.fillStyle = "rgba(160,190,230,0.08)";
      ctx.fillRect(pitchX, pitchY, pitchW, pitchH);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 2.4;
    ctx.strokeRect(pitchX, pitchY, pitchW, pitchH);
    line(PITCH.length / 2, 0, PITCH.length / 2, PITCH.width);
    ellipse(PITCH.length / 2, PITCH.width / 2, PITCH.circleRadius, PITCH.circleRadius);
    dot(PITCH.length / 2, PITCH.width / 2, 3);
    boxMarkings(0, 1);
    boxMarkings(PITCH.length, -1);
    cornerArc(0, 0, 0);
    cornerArc(PITCH.length, 0, Math.PI / 2);
    cornerArc(PITCH.length, PITCH.width, Math.PI);
    cornerArc(0, PITCH.width, -Math.PI / 2);
  }

  function line(x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(px(x1), py(y1));
    ctx.lineTo(px(x2), py(y2));
    ctx.stroke();
  }
  function ellipse(cx, cy, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(px(cx), py(cy), rx * layout.sx, ry * layout.sy, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  function dot(x, y, r) {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    ctx.arc(px(x), py(y), r, 0, Math.PI * 2);
    ctx.fill();
  }
  function boxMarkings(goalLineX, dir) {
    const boxX = dir > 0 ? goalLineX : goalLineX - PITCH.boxLength;
    ctx.strokeRect(px(boxX), py(PITCH.width / 2 - PITCH.boxWidth / 2), PITCH.boxLength * layout.sx, PITCH.boxWidth * layout.sy);
    const sixX = dir > 0 ? goalLineX : goalLineX - PITCH.sixLength;
    ctx.strokeRect(px(sixX), py(PITCH.width / 2 - PITCH.sixWidth / 2), PITCH.sixLength * layout.sx, PITCH.sixWidth * layout.sy);
    const spotX = goalLineX + dir * PITCH.spotDistance;
    dot(spotX, PITCH.width / 2, 2.6);
    ctx.beginPath();
    const arcCx = px(spotX);
    const arcCy = py(PITCH.width / 2);
    ctx.ellipse(arcCx, arcCy, PITCH.circleRadius * layout.sx, PITCH.circleRadius * layout.sy, 0, dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  function cornerArc(x, y, start) {
    ctx.beginPath();
    ctx.ellipse(px(x), py(y), PITCH.cornerArc * layout.sx, PITCH.cornerArc * layout.sy, 0, start, start + Math.PI / 2);
    ctx.stroke();
  }

  function drawGoals(match) {
    for (const gx of [0, PITCH.length]) {
      const dir = gx === 0 ? -1 : 1;
      const x0 = px(gx);
      const depth = PITCH.goalDepth * layout.sx;
      const top = py(PITCH.width / 2 - PITCH.goalWidth / 2);
      const bottom = py(PITCH.width / 2 + PITCH.goalWidth / 2);
      ctx.fillStyle = "rgba(240,248,255,0.28)";
      ctx.fillRect(dir < 0 ? x0 - depth : x0, top, depth, bottom - top);
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const nx = dir < 0 ? x0 - (depth / 4) * i : x0 + (depth / 4) * i;
        ctx.beginPath();
        ctx.moveTo(nx, top);
        ctx.lineTo(nx, bottom);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x0, top, 3.4, 0, Math.PI * 2);
      ctx.arc(x0, bottom, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0, top);
      ctx.lineTo(x0, bottom);
      ctx.stroke();
    }
  }

  function drawPlayers(match, input, view) {
    const sorted = match.players.filter((p) => p.onPitch && !p.sentOff).slice().sort((a, b) => a.y - b.y);
    for (const player of sorted) drawPlayer(match, player, view);
    if (match.chargeActive) drawChargeBar(match);
    if (input && input.aimX !== null && match.phase === "play" && !input.touchMode) drawAimRing(match, input);
  }

  function drawPlayer(match, player, view) {
    const x = px(player.x);
    const y = py(player.y);
    const team = TEAMS[player.team];
    const shirt = player.role === "GK" ? team.gkShirt : team.shirt;
    const controlled = player.id === match.controlledId && player.team === match.humanTeam && match.phase !== "fulltime";
    const hop = player.celebrate > 0 ? Math.abs(Math.sin(crowdPhase * 6 + player.index)) * 5 : 0;
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(x, y + 11, 10, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (controlled) {
      ctx.strokeStyle = "#ffe14d";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(x, y + 10, 13, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffe14d";
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 30 - hop);
      ctx.lineTo(x + 5, y - 30 - hop);
      ctx.lineTo(x, y - 23 - hop);
      ctx.closePath();
      ctx.fill();
    }
    const slideTilt = player.slide > 0 ? 0.5 : 0;
    ctx.save();
    ctx.translate(x, y - hop);
    ctx.scale(1.16, 1.16);
    ctx.rotate(slideTilt);
    ctx.fillStyle = team.shorts;
    ctx.fillRect(-6.5, 3, 13, 7);
    ctx.fillStyle = team.socks;
    ctx.fillRect(-6.5, 9, 4.6, 5);
    ctx.fillRect(1.9, 9, 4.6, 5);
    ctx.fillStyle = shirt;
    roundRect(-8.5, -9, 17, 13, 4);
    ctx.fill();
    ctx.fillStyle = team.trim;
    ctx.fillRect(-8.5, 1.5, 17, 2.2);
    ctx.fillStyle = "#f2c29b";
    ctx.beginPath();
    ctx.arc(0, -13, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b2118";
    ctx.beginPath();
    ctx.arc(0, -15, 4.2, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 9px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(player.number), 0, -3.4);
    ctx.restore();
    const faceX = x + Math.cos(player.face) * 13;
    const faceY = y - hop + Math.sin(player.face) * 8;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.arc(faceX, faceY, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (player.yellows > 0) {
      ctx.fillStyle = "#ffd60a";
      ctx.fillRect(x + 8, y - 20 - hop, 5, 7);
    }
    if (controlled) drawStaminaArc(x, y - hop, player.stamina);
  }

  function drawStaminaArc(x, y, stamina) {
    ctx.strokeStyle = stamina > 0.45 ? "#7CFC9B" : stamina > 0.25 ? "#ffd166" : "#ff6b6b";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(x, y - 4, 13.5, -Math.PI * 0.75, -Math.PI * 0.75 + Math.PI * 1.5 * stamina);
    ctx.stroke();
  }

  function drawChargeBar(match) {
    const player = playerById(match, match.controlledId);
    if (!player) return;
    const x = px(player.x);
    const y = py(player.y) - 34;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    roundRect(x - 22, y, 44, 7, 3);
    ctx.fill();
    const grad = ctx.createLinearGradient(x - 22, y, x + 22, y);
    grad.addColorStop(0, "#7CFC9B");
    grad.addColorStop(0.7, "#ffd166");
    grad.addColorStop(1, "#ff5252");
    ctx.fillStyle = grad;
    roundRect(x - 21, y + 1, 42 * clamp(match.charge, 0, 1), 5, 2);
    ctx.fill();
  }

  function drawAimRing(match, input) {
    const target = screenToPitch(input.aimX, input.aimY);
    const x = px(target.x);
    const y = py(target.y);
    ctx.strokeStyle = "rgba(255,225,77,0.85)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 13, y);
    ctx.lineTo(x - 4, y);
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x + 13, y);
    ctx.stroke();
  }

  function drawBall(match) {
    const ball = match.ball;
    const x = px(ball.x);
    const y = py(ball.y);
    const lift = ball.z * 5.2;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(x, y + 3, 6.5 - Math.min(ball.z, 2), 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 9 && ball.owner === null) {
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - ball.vx * 0.55, y - lift - ball.vy * 0.3);
      ctx.lineTo(x, y - lift);
      ctx.stroke();
    }
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#1c2430";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y - lift, 7.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1c2430";
    ctx.beginPath();
    ctx.arc(x, y - lift, 2.5, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + ball.x * 0.4;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 4.9, y - lift + Math.sin(a) * 4.9, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
    if (ball.owner !== null) {
      ctx.strokeStyle = "rgba(255,225,77,0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y - lift, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawReplay(match, dt) {
    const frames = match.replay;
    const playhead = clamp((match.replayMode.timer / match.replayMode.duration) * (frames.length - 1), 0, frames.length - 1);
    const frame = frames[Math.floor(playhead)];
    const savedPlayers = match.players.map((p) => ({ x: p.x, y: p.y, face: p.face }));
    const savedBall = { ...match.ball };
    frame.players.forEach((fp, i) => {
      if (match.players[i]) {
        match.players[i].x = fp.x;
        match.players[i].y = fp.y;
        match.players[i].face = fp.face;
      }
    });
    match.ball.x = frame.ball.x;
    match.ball.y = frame.ball.y;
    match.ball.z = frame.ball.z;
    match.ball.owner = frame.ball.owner;
    drawPlayers(match, null, {});
    drawBall(match);
    frame.players.forEach((fp, i) => {
      if (match.players[i]) {
        match.players[i].x = savedPlayers[i].x;
        match.players[i].y = savedPlayers[i].y;
        match.players[i].face = savedPlayers[i].face;
      }
    });
    Object.assign(match.ball, savedBall);
    ctx.fillStyle = "rgba(8,12,24,0.82)";
    roundRect(VIEW_W - 176, layout.topBar + 14, 150, 30, 6);
    ctx.fill();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SLOW REPLAY", VIEW_W - 101, layout.topBar + 34);
  }

  function drawScoreboard(match) {
    const x = 16;
    const y = 10;
    ctx.fillStyle = "rgba(8,13,26,0.92)";
    roundRect(x, y, 430, 54, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 1;
    roundRect(x, y, 430, 54, 8);
    ctx.stroke();
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillRect(x + 12, y + 10, 20, 20);
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillRect(x + 392, y + 10, 20, 20);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 19px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("HAR", x + 40, y + 21);
    ctx.textAlign = "right";
    ctx.fillText("EMB", x + 384, y + 21);
    ctx.textAlign = "center";
    ctx.font = "bold 27px system-ui, sans-serif";
    ctx.fillText(match.score[0] + " - " + match.score[1], x + 150, y + 21);
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.fillText(formatClock(match), x + 262, y + 16);
    ctx.fillStyle = "#b9c7dd";
    ctx.font = "bold 10px system-ui, sans-serif";
    ctx.fillText(periodLabel(match), x + 262, y + 33);
    const mx = x + 12;
    const my = y + 42;
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    roundRect(mx, my, 300, 7, 3);
    ctx.fill();
    const mid = mx + 150;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mid - 1, my + 0.5, 2, 6);
    if (match.momentum >= 0) {
      ctx.fillStyle = TEAMS[0].shirt;
      roundRect(mid, my + 1, 148 * match.momentum, 5, 2);
      ctx.fill();
    } else {
      ctx.fillStyle = TEAMS[1].shirt;
      roundRect(mid + 148 * match.momentum, my + 1, -148 * match.momentum, 5, 2);
      ctx.fill();
    }
    ctx.fillStyle = "#dbe6f5";
    ctx.font = "9.5px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("MOMENTUM", mx + 308, my + 4);
  }

  function drawStatsStrip(match) {
    const totalPossession = Math.max(match.stats[0].possession + match.stats[1].possession, 0.001);
    const poss0 = Math.round((match.stats[0].possession / totalPossession) * 100);
    const x = VIEW_W - 396;
    const y = 10;
    ctx.fillStyle = "rgba(8,13,26,0.88)";
    roundRect(x, y, 380, 44, 8);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("SHOTS " + match.stats[0].shots + "-" + match.stats[1].shots, x + 14, y + 15);
    ctx.fillText("ON TARGET " + match.stats[0].onTarget + "-" + match.stats[1].onTarget, x + 140, y + 15);
    ctx.fillText("FOULS " + match.stats[0].fouls + "-" + match.stats[1].fouls, x + 272, y + 15);
    ctx.fillStyle = "#b9c7dd";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText("POSSESSION " + poss0 + "% - " + (100 - poss0) + "%   CORNERS " + match.stats[0].corners + "-" + match.stats[1].corners + "   SUBS " + match.subsUsed[0] + "/3", x + 14, y + 33);
    if (match.cup) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 11px system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("CUP · " + (match.cup.roundNames[match.cup.round] || "Cup"), VIEW_W - 20, y + 52);
    }
  }

  function drawCommentary(match) {
    const y = VIEW_H - layout.bottomBar;
    ctx.fillStyle = "#f2f6fb";
    ctx.font = "15px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(truncate(match.commentary, 96), 18, y + 20);
    ctx.fillStyle = "#9fb4cf";
    ctx.font = "11.5px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("WASD move · J pass · K through · hold SPACE shoot · E press · Q switch · T sub · P pause", VIEW_W - 16, y + 20);
  }

  function drawBanners(match, view) {
    if (match.messageTimer > 0 && match.message) {
      const w = Math.min(560, 40 + match.message.length * 15);
      const x = (VIEW_W - w) / 2;
      const y = layout.topBar + 12;
      ctx.fillStyle = "rgba(8,13,26,0.9)";
      roundRect(x, y, w, 40, 8);
      ctx.fill();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 1.6;
      roundRect(x, y, w, 40, 8);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(match.message, VIEW_W / 2, y + 21);
    }
    if (match.advantage) {
      ctx.fillStyle = "rgba(20,90,40,0.92)";
      roundRect(VIEW_W / 2 - 84, layout.topBar + 58, 168, 26, 6);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ADVANTAGE PLAYED", VIEW_W / 2, layout.topBar + 72);
    }
    if (match.phase === "restart" && match.restart) {
      const labels = { kickoff: "KICK-OFF", throw: "THROW-IN", corner: "CORNER", goalkick: "GOAL KICK", freekick: "FREE KICK", penalty: "PENALTY" };
      ctx.fillStyle = "rgba(8,13,26,0.85)";
      roundRect(16, layout.topBar + 12, 170, 28, 6);
      ctx.fill();
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(labels[match.restart.type] || "RESTART", 101, layout.topBar + 27);
    }
    if (match.paused && view.screen === "play") {
      ctx.fillStyle = "rgba(8,13,26,0.9)";
      roundRect(VIEW_W / 2 - 130, VIEW_H / 2 - 24, 260, 48, 10);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PAUSED", VIEW_W / 2, VIEW_H / 2 + 1);
    }
  }

  function drawTitlePanel(match, view) {
    const w = 760;
    const h = 132;
    const x = (VIEW_W - w) / 2;
    const y = VIEW_H - layout.bottomBar - h - 12;
    ctx.fillStyle = "rgba(7,12,24,0.93)";
    roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    roundRect(x, y, w, h, 12);
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("FLOODLIGHT FINAL", VIEW_W / 2, y + 32);
    ctx.fillStyle = "#ffffff";
    ctx.font = "16px system-ui, sans-serif";
    ctx.fillText("Harbor City vs Ember Town · full laws: fouls, offside, cards, subs, golden goal, penalties", VIEW_W / 2, y + 71);
    ctx.font = "bold 17px system-ui, sans-serif";
    ctx.fillStyle = "#7CFC9B";
    ctx.fillText("Press ENTER to kick off", VIEW_W / 2, y + 95);
    ctx.fillStyle = "#b9c7dd";
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillText("Move WASD/arrows · J pass · K through ball · hold SPACE for a curved shot · mouse aims · Shift sprint", VIEW_W / 2, y + 117);
    drawCupMini(match, x + 18, y + 8, view);
  }

  function drawCupMini(match, x, y, view) {
    if (!match.cup) return;
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("CUP", x, y + 6);
    ctx.fillStyle = "#dbe6f5";
    ctx.font = "10px system-ui, sans-serif";
    match.cup.bracket[0].forEach((tie, i) => {
      ctx.fillText(tie.home + " v " + tie.away, x, y + 16 + i * 10);
    });
  }

  function drawSettingsPanel(match, view) {
    const w = 340;
    const x = VIEW_W - w - 18;
    const y = layout.topBar + 16;
    ctx.fillStyle = "rgba(7,12,24,0.94)";
    roundRect(x, y, w, 252, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    roundRect(x, y, w, 252, 10);
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 17px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("SETTINGS", x + 16, y + 26);
    const s = view.settings;
    const rows = [
      ["Difficulty [1/2/3]", s.difficulty],
      ["Half length [H]", s.halfSeconds + "s"],
      ["Night match [N]", s.night ? "on" : "off"],
      ["Rain [R]", s.rain ? "on" : "off"],
      ["Cup mode [C]", s.cup ? "on" : "off"],
      ["Sound [M]", s.muted ? "muted" : "on"],
    ];
    ctx.font = "14px system-ui, sans-serif";
    rows.forEach((row, i) => {
      ctx.fillStyle = "#b9c7dd";
      ctx.fillText(row[0], x + 16, y + 58 + i * 28);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "right";
      ctx.fillText(String(row[1]), x + w - 16, y + 58 + i * 28);
      ctx.textAlign = "left";
    });
    ctx.fillStyle = "#7CFC9B";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.fillText("ENTER: kick off · P: back", x + 16, y + 236);
  }

  function drawFullTimePanel(match, view) {
    if (match.shotMode === "end") {
      drawFullTimeRibbon(match);
      return;
    }
    const w = 720;
    const h = 132;
    const x = (VIEW_W - w) / 2;
    const y = VIEW_H - layout.bottomBar - h - 12;
    ctx.fillStyle = "rgba(7,12,24,0.94)";
    roundRect(x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    roundRect(x, y, w, h, 12);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const headline = match.winner === null ? "FULL TIME - DRAW" : match.winner === 0 ? "HARBOR CITY WIN" : "EMBER TOWN WIN";
    ctx.fillText(headline + "  " + match.score[0] + "-" + match.score[1], VIEW_W / 2, y + 30);
    ctx.fillStyle = "#b9c7dd";
    ctx.font = "14px system-ui, sans-serif";
    const detail = match.shootout
      ? "Penalties " + match.shootout.kicks[0].reduce((a, b) => a + b, 0) + "-" + match.shootout.kicks[1].reduce((a, b) => a + b, 0) + " · " + match.endReason
      : match.endReason;
    ctx.fillText(detail, VIEW_W / 2, y + 56);
    if (match.cup) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 13px system-ui, sans-serif";
      const cupLine = match.cup.champion
        ? "Cup champions: " + match.cup.champion
        : match.cup.playerAlive
          ? "Through to the " + (match.cup.roundNames[match.cup.round + 1] || "next round")
          : "Out of the cup this time";
      ctx.fillText(cupLine, VIEW_W / 2, y + 80);
      ctx.fillStyle = "#dbe6f5";
      ctx.font = "11.5px system-ui, sans-serif";
      const ties = match.cup.bracket[match.cup.round].map((tie) => tie.home + " " + (tie.score ? tie.score.join("-") : "v") + " " + tie.away).join("   ·   ");
      ctx.fillText(truncate(ties, 110), VIEW_W / 2, y + 102);
    }
    ctx.fillStyle = "#7CFC9B";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText(match.cup && match.cup.playerAlive && !match.cup.champion ? "Press ENTER for the next cup tie" : "Press ENTER to play again", VIEW_W / 2, y + 114);
  }

  function drawFullTimeRibbon(match) {
    const y = VIEW_H - layout.bottomBar + 5;
    ctx.fillStyle = "rgba(7,12,24,0.94)";
    roundRect(120, y, VIEW_W - 240, 30, 8);
    ctx.fill();
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 1.6;
    roundRect(120, y, VIEW_W - 240, 30, 8);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const headline = match.winner === null ? "FULL TIME - DRAW" : match.winner === 0 ? "HARBOR CITY WIN" : "EMBER TOWN WIN";
    const cupLine = match.cup
      ? match.cup.champion
        ? " · Cup champions: " + match.cup.champion
        : match.cup.playerAlive
          ? " · Through to the " + (match.cup.roundNames[match.cup.round + 1] || "next round")
          : " · Out of the cup"
      : "";
    ctx.fillText(headline + " " + match.score[0] + "-" + match.score[1] + cupLine + " · ENTER: next tie", VIEW_W / 2, y + 16);
  }

  function drawShootoutStrip(match) {
    const so = match.shootout;
    const w = 460;
    const x = (VIEW_W - w) / 2;
    const y = layout.topBar + 56;
    ctx.fillStyle = "rgba(8,13,26,0.92)";
    roundRect(x, y, w, 54, 8);
    ctx.fill();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PENALTY SHOOTOUT", VIEW_W / 2, y + 18);
    drawKickDots(x + 70, y + 38, so.kicks[0], TEAMS[0].shirt);
    drawKickDots(x + w - 70, y + 38, so.kicks[1], TEAMS[1].shirt);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText(so.kicks[0].reduce((a, b) => a + b, 0) + " - " + so.kicks[1].reduce((a, b) => a + b, 0), VIEW_W / 2, y + 39);
  }

  function drawKickDots(cx, cy, kicks, color) {
    for (let i = 0; i < Math.max(5, kicks.length); i++) {
      const x = cx + (i - 2) * 22;
      ctx.beginPath();
      ctx.arc(x, cy, 7, 0, Math.PI * 2);
      if (i < kicks.length) {
        ctx.fillStyle = kicks[i] ? "#7CFC9B" : "#ff5252";
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }

  function drawTouchControls(input) {
    ctx.fillStyle = "rgba(8,13,26,0.35)";
    ctx.beginPath();
    ctx.arc(96, VIEW_H - 120, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(96 + input.joyX * 26, VIEW_H - 120 + input.joyY * 26, 22, 0, Math.PI * 2);
    ctx.fill();
    touchButton(VIEW_W - 86, VIEW_H - 110, 40, "SHOOT");
    touchButton(VIEW_W - 176, VIEW_H - 82, 34, "PASS");
  }

  function touchButton(x, y, r, label) {
    ctx.fillStyle = "rgba(8,13,26,0.45)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x, y + 4);
  }

  function drawRain(dt) {
    ctx.strokeStyle = "rgba(180,205,240,0.5)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const drop of rainDrops) {
      drop.y += dt * drop.v * 1.6;
      drop.x += dt * 0.12;
      if (drop.y > 1) {
        drop.y = 0;
        drop.x = Math.random();
      }
      const x = drop.x * VIEW_W;
      const y = drop.y * VIEW_H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 11);
    }
    ctx.stroke();
  }

  function drawFloodlights() {
    for (const fx of [70, VIEW_W - 70]) {
      const grad = ctx.createRadialGradient(fx, 40, 8, fx, 40, 430);
      grad.addColorStop(0, "rgba(255,246,200,0.16)");
      grad.addColorStop(1, "rgba(255,246,200,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(fx - 430, 0, 860, 470);
      ctx.fillStyle = "#fff6c8";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(fx - 18 + i * 12, 34, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const vignette = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 320, VIEW_W / 2, VIEW_H / 2, 820);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  function burstConfetti() {
    const colors = ["#ffd166", "#7CFC9B", "#4dc3ff", "#ff6b9d", "#ffffff"];
    for (let i = 0; i < 90; i++) {
      confetti.push({
        x: VIEW_W / 2 + (Math.random() - 0.5) * 500,
        y: 80 + Math.random() * 60,
        vx: (Math.random() - 0.5) * 90,
        vy: 40 + Math.random() * 120,
        rot: Math.random() * Math.PI,
        color: colors[i % colors.length],
        life: 2.4 + Math.random(),
      });
    }
  }

  function drawConfetti(dt) {
    confetti = confetti.filter((c) => c.life > 0);
    for (const c of confetti) {
      c.life -= dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += dt * 5;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function truncate(text, max) {
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  }

  return { draw, resize, screenToPitch, burstConfetti, layout: () => layout };
}
