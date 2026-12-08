// Laws of the game: offside lines, foul judgement, cards and set-piece placement.
import { PITCH, clamp, dist } from './config.js';

export function secondLastDefenderX(team, attackDir) {
  const xs = team.players.filter((p) => !p.sentOff).map((p) => p.x * attackDir).sort((a, b) => b - a);
  return (xs[1] ?? xs[0] ?? 0) * attackDir;
}

export function isOffside(receiver, defendingTeam, attackDir, ballX) {
  const rx = receiver.x * attackDir;
  if (rx <= 0) return false; // own half
  if (rx <= ballX * attackDir + 0.01) return false; // behind the ball
  const line = secondLastDefenderX(defendingTeam, attackDir) * attackDir;
  return rx > line + 0.05;
}

export function judgeTackle(tackler, victim, ball, rng) {
  const fromBehind = (tackler.x - victim.x) * victim.team.dir > 0.6;
  const speed = Math.hypot(tackler.vx, tackler.vy);
  const d = dist(tackler.x, tackler.y, ball.x, ball.y);
  let foulChance = 0.08 + (fromBehind ? 0.3 : 0) + (speed > 8 ? 0.18 : 0) + (d > 1.6 ? 0.2 : 0);
  if (rng() < foulChance) {
    const reckless = fromBehind && speed > 7.5;
    const denial = Math.abs(ball.x) > PITCH.w / 2 - PITCH.boxW && Math.abs(ball.y) < PITCH.boxH / 2 && tackler.team !== victim.team && rng() < 0.25;
    return { foul: true, card: denial ? 'red' : reckless ? (rng() < 0.5 ? 'red' : 'yellow') : rng() < 0.3 ? 'yellow' : null };
  }
  return { foul: false, card: null };
}

export function applyCard(player) {
  if (!player) return null;
  player.yellows = (player.yellows || 0) + 1;
  if (player.yellows >= 2) { player.sentOff = true; return 'second-yellow'; }
  return 'yellow';
}
export function sendOff(player) { if (player) { player.sentOff = true; player.yellows = 2; } }

export function setPieceSpot(kind, ball, attackingTeam) {
  const hw = PITCH.w / 2, hh = PITCH.h / 2;
  if (kind === 'corner') return { x: attackingTeam.dir * (hw - 0.4), y: Math.sign(ball.y || 1) * (hh - 0.4) };
  if (kind === 'goalkick') return { x: -attackingTeam.dir * (hw - PITCH.sixW), y: 0 };
  if (kind === 'throwin') return { x: clamp(ball.x, -hw + 1, hw - 1), y: Math.sign(ball.y || 1) * (hh - 0.3) };
  if (kind === 'penalty') return { x: attackingTeam.dir * (hw - PITCH.spot), y: 0 };
  return { x: clamp(ball.x, -hw + 2, hw - 2), y: clamp(ball.y, -hh + 2, hh - 2) };
}

export function wallPositions(spot, goalX, count = 3) {
  const dx = goalX - spot.x, dy = 0 - spot.y;
  const m = Math.hypot(dx, dy) || 1;
  const wx = spot.x + (dx / m) * 9.15, wy = spot.y + (dy / m) * 9.15;
  const px = -dy / m, py = dx / m;
  const out = [];
  for (let i = 0; i < count; i++) out.push({ x: wx + px * (i - (count - 1) / 2) * 0.9, y: wy + py * (i - (count - 1) / 2) * 0.9 });
  return out;
}

export function inBox(x, y, dir) {
  return Math.abs(x) > PITCH.w / 2 - PITCH.boxW && Math.abs(y) < PITCH.boxH / 2 && Math.sign(x) === dir;
}
