// players.js — the two squads of Verdant Derby: formation anchors (mirrored
// when the teams swap ends at half time), player entities with stamina,
// fatigue, cards and benches, movement integration, and the kit-wearing
// figures drawn on the turf with numbers, run cycles and name tags.

import { PITCH } from './pitch.js';
import { clamp, len, norm } from './rng.js';

export const TEAMS = {
  comets: {
    id: 'comets', name: 'Harbor Comets', short: 'COM',
    shirt: '#0fb5a3', shirtDark: '#0a8a7c', trim: '#ffffff', shorts: '#f4f6f8',
    gkShirt: '#ffd94d', attackDir: 1,
    names: ['Bram', 'Kaito', 'Milo', 'Sana', 'Rurik', 'Elif', 'Theo'],
    bench: [{ name: 'Nils', number: 8, role: 'MF' }, { name: 'Omar', number: 9, role: 'FW' }],
  },
  wolves: {
    id: 'wolves', name: 'Ember Wolves', short: 'WOL',
    shirt: '#c22f3d', shirtDark: '#96222f', trim: '#1c1c22', shorts: '#23232b',
    gkShirt: '#8a5fd6', attackDir: -1,
    names: ['Voss', 'Iker', 'Dario', 'Petra', 'Jonas', 'Marek', 'Silas'],
    bench: [{ name: 'Reno', number: 8, role: 'DF' }, { name: 'Tomas', number: 9, role: 'FW' }],
  },
};

// Formation anchors as pitch fractions for a team attacking +x (mirrored for
// the team attacking -x, and mirrored again after the half-time swap):
// goalkeeper, two defenders, two midfielders, two forwards.
const FORMATION = [
  { role: 'GK', fx: 0.035, fy: 0.50 },
  { role: 'DF', fx: 0.17, fy: 0.30 },
  { role: 'DF', fx: 0.17, fy: 0.70 },
  { role: 'MF', fx: 0.37, fy: 0.26 },
  { role: 'MF', fx: 0.37, fy: 0.74 },
  { role: 'FW', fx: 0.54, fy: 0.38 },
  { role: 'FW', fx: 0.54, fy: 0.62 },
];

const SKIN_TONES = ['#f2c79b', '#e0a878', '#c98a5a', '#a96b3f', '#7c4a2d', '#f6d7b0'];

// A team's current attacking direction: base direction, flipped in the
// second half and extra time after the ends swap.
export function attackDirOf(world, teamId) {
  const base = TEAMS[teamId].attackDir;
  return world && world.half >= 2 ? -base : base;
}

export function anchorFor(team, index, dir) {
  const f = FORMATION[index];
  const d = dir ?? team.attackDir;
  const fx = d > 0 ? f.fx : 1 - f.fx;
  return { x: PITCH.x0 + fx * PITCH.w, y: PITCH.y0 + f.fy * PITCH.h, role: f.role };
}

function makePlayer(team, index, role, name, number, rng) {
  const a = anchorFor(team, index);
  return {
    team: team.id, index, role, number, name,
    x: a.x, y: a.y, vx: 0, vy: 0,
    tx: a.x, ty: a.y,            // movement target chosen by the AI layer
    facing: team.attackDir > 0 ? 0 : Math.PI,
    speed: 196 + rng() * 22,     // personal top speed, px/s
    stamina: 1,                  // 0..1 sprint meter, drained by sprinting
    fatigue: 0,                  // 0..1 long-match tiredness, eased by a sub
    runPhase: rng() * Math.PI * 2,
    skin: SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)],
    thinkAt: rng() * 0.15,       // staggered AI decision timer
    lungeT: 0, stumbleT: 0, diveT: 0, celebrateT: 0,
    tackleCd: 0, kickCd: 0,
    yellows: 0, sentOff: false,  // referee book-keeping
    active: true,                // false once substituted off or sent off
    runIntent: 0,                // through-ball run timer (AI)
    controlled: false,
  };
}

export function createSquad(team, rng) {
  return FORMATION.map((f, i) => makePlayer(team, i, f.role, team.names[i], i + 1, rng));
}

export function createBench(team, rng) {
  return team.bench.map((b, i) => {
    const p = makePlayer(team, b.role === 'FW' ? 6 : b.role === 'MF' ? 3 : 1, b.role, b.name, b.number, rng);
    p.active = false;
    p.benchIndex = i;
    p.x = PITCH.cx + (team.id === 'comets' ? -90 - i * 30 : 90 + i * 30);
    p.y = PITCH.y1 + 34;
    return p;
  });
}

export function resetToFormation(players, team, dir) {
  for (const p of players) {
    if (!p.active) continue;
    const a = anchorFor(team, p.index, dir);
    p.x = a.x; p.y = a.y; p.tx = a.x; p.ty = a.y;
    p.vx = 0; p.vy = 0; p.lungeT = 0; p.stumbleT = 0; p.diveT = 0;
    p.facing = (dir ?? team.attackDir) > 0 ? 0 : Math.PI;
  }
}

// Moves one player toward (tx, ty). `wantSprint` burns stamina for pace;
// `hasBall` slows the carrier a touch so defenders can catch up. Fatigue
// builds over the match and trims top speed until a substitute refreshes it.
export function stepPlayer(p, dt, wantSprint, hasBall) {
  p.tackleCd = Math.max(0, p.tackleCd - dt);
  p.kickCd = Math.max(0, p.kickCd - dt);
  p.lungeT = Math.max(0, p.lungeT - dt);
  p.stumbleT = Math.max(0, p.stumbleT - dt);
  p.diveT = Math.max(0, p.diveT - dt);
  p.celebrateT = Math.max(0, p.celebrateT - dt);
  p.runIntent = Math.max(0, (p.runIntent ?? 0) - dt);

  const dx = p.tx - p.x, dy = p.ty - p.y;
  const d = len(dx, dy);
  const sprinting = wantSprint && p.stamina > 0.02 && d > 6;
  if (sprinting) p.stamina = clamp(p.stamina - dt * 0.24, 0, 1);
  else p.stamina = clamp(p.stamina + dt * 0.13 * (1 - p.fatigue * 0.45), 0, 1);
  if (d > 3) p.fatigue = clamp(p.fatigue + dt * 0.0022 * (sprinting ? 2.2 : 1), 0, 1);

  let top = p.speed * (sprinting ? 1.42 : 1) * (hasBall ? 0.93 : 1) * (1 - p.fatigue * 0.14);
  if (p.stumbleT > 0) top *= 0.35;
  if (p.diveT > 0) top *= 1.9;

  let wantVx = 0, wantVy = 0;
  if (d > 3) {
    const n = norm(dx, dy);
    const ease = clamp(d / 42, 0.25, 1);
    wantVx = n.x * top * ease;
    wantVy = n.y * top * ease;
  }
  const accel = p.lungeT > 0 ? 14 : 9;
  p.vx += (wantVx - p.vx) * clamp(accel * dt, 0, 1);
  p.vy += (wantVy - p.vy) * clamp(accel * dt, 0, 1);
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Keep everyone on the apron around the pitch.
  p.x = clamp(p.x, PITCH.x0 - 30, PITCH.x1 + 30);
  p.y = clamp(p.y, PITCH.y0 - 20, PITCH.y1 + 20);

  const speedNow = len(p.vx, p.vy);
  if (speedNow > 12) {
    p.runPhase += dt * speedNow * 0.055;
    p.facing = Math.atan2(p.vy, p.vx);
  }
  return sprinting;
}

export function separatePlayers(players) {
  // Gentle body separation so figures do not stack into one blob.
  const act = players.filter((p) => p.active);
  for (let i = 0; i < act.length; i++) {
    for (let j = i + 1; j < act.length; j++) {
      const a = act[i], b = act[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = len(dx, dy);
      const min = 23;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / d) * 0.5;
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
      }
    }
  }
}

export function drawPlayer(ctx, p, team, time, showName) {
  // Figures are drawn a touch larger than life so kits and numbers stay
  // readable when the whole pitch is on screen.
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1.24, 1.24);
  ctx.translate(-p.x, -p.y);
  const diveLean = p.diveT > 0 ? 10 : 0;
  const bob = Math.sin(p.runPhase * 2) * 1.2;
  const speedNow = len(p.vx, p.vy);
  const stride = clamp(speedNow / 220, 0, 1.3);

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 9, 11, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const fx = Math.cos(p.facing), fy = Math.sin(p.facing);
  const px = -fy, py = fx; // perpendicular, for legs and arms

  // Legs: two boots swinging with the run cycle.
  ctx.strokeStyle = '#2b2b33';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  const swing = Math.sin(p.runPhase) * 7 * stride;
  ctx.beginPath();
  ctx.moveTo(p.x + px * 3.4, p.y + py * 3.4 + 4);
  ctx.lineTo(p.x + px * 4.4 + fx * swing, p.y + py * 4.4 + fy * swing + 9);
  ctx.moveTo(p.x - px * 3.4, p.y - py * 3.4 + 4);
  ctx.lineTo(p.x - px * 4.4 - fx * swing, p.y - py * 4.4 - fy * swing + 9);
  ctx.stroke();

  // Shorts.
  ctx.fillStyle = team.shorts;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 4.5, 7.6, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Torso in the team shirt, leaning into a dive or a celebration.
  const leanX = fx * diveLean, leanY = fy * diveLean;
  const shirt = p.role === 'GK' ? team.gkShirt : team.shirt;
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.ellipse(p.x + leanX * 0.4, p.y - 1 + bob * 0.4 + leanY * 0.4, 9.2, 8, p.facing, 0, Math.PI * 2);
  ctx.fill();
  // Chest stripe in the trim colour.
  ctx.strokeStyle = p.role === 'GK' ? '#23232b' : team.trim;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(p.x + px * 6.5 + leanX * 0.4, p.y + py * 6.5 - 1 + leanY * 0.4);
  ctx.lineTo(p.x - px * 6.5 + leanX * 0.4, p.y - py * 6.5 - 1 + leanY * 0.4);
  ctx.stroke();

  // Arms: raised in celebration, stretched in a dive, swinging otherwise.
  ctx.strokeStyle = shirt;
  ctx.lineWidth = 3.2;
  const armSwing = Math.sin(p.runPhase) * 4 * stride;
  ctx.beginPath();
  if (p.celebrateT > 0) {
    ctx.moveTo(p.x + px * 7, p.y + py * 7 - 2);
    ctx.lineTo(p.x + px * 10, p.y + py * 10 - 13);
    ctx.moveTo(p.x - px * 7, p.y - py * 7 - 2);
    ctx.lineTo(p.x - px * 10, p.y - py * 10 - 13);
  } else if (p.diveT > 0) {
    ctx.moveTo(p.x + px * 6, p.y + py * 6 - 1);
    ctx.lineTo(p.x + fx * 15 + leanX, p.y + fy * 15 + leanY - 2);
    ctx.moveTo(p.x - px * 6, p.y - py * 6 - 1);
    ctx.lineTo(p.x + fx * 13 + leanX, p.y + fy * 13 + leanY + 2);
  } else {
    ctx.moveTo(p.x + px * 7.5, p.y + py * 7.5 - 1);
    ctx.lineTo(p.x + px * 9.5 - fx * armSwing, p.y + py * 9.5 - fy * armSwing + 4);
    ctx.moveTo(p.x - px * 7.5, p.y - py * 7.5 - 1);
    ctx.lineTo(p.x - px * 9.5 + fx * armSwing, p.y - py * 9.5 + fy * armSwing + 4);
  }
  ctx.stroke();

  // Head.
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(p.x + fx * 2.4 + leanX * 0.5, p.y - 3.4 + bob * 0.3 + leanY * 0.5, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(40,28,18,0.85)';
  ctx.beginPath();
  ctx.arc(p.x + fx * 1.4 + leanX * 0.5, p.y - 4.6 + bob * 0.3 + leanY * 0.5, 4.2, Math.PI * 0.9, Math.PI * 2.05);
  ctx.fill();

  // Shirt number, readable at screenshot scale.
  ctx.fillStyle = p.role === 'GK' ? '#23232b' : team.trim;
  ctx.font = 'bold 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x + leanX * 0.4, p.y + 1.6 + leanY * 0.4);

  // A yellow card dot rides above a booked player's head.
  if (p.yellows > 0) {
    ctx.fillStyle = '#ffd94d';
    ctx.fillRect(p.x + 8, p.y - 14, 4.5, 6);
  }

  // The controlled player gets a bright ring and a chevron.
  if (p.controlled) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 8, 13.5, 5.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    const chevY = p.y - 20 + Math.sin(time * 5) * 1.6;
    ctx.fillStyle = '#ffe14d';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, chevY);
    ctx.lineTo(p.x + 6, chevY);
    ctx.lineTo(p.x, chevY + 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Name tag for the carrier and the controlled man, so the scorer and the
  // man on the ball are never anonymous.
  if (showName) {
    ctx.save();
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${p.number} ${p.name}`;
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(8,16,26,0.78)';
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, p.y - 36, w, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText(label, p.x, p.y - 28.5);
    ctx.restore();
  }
}
