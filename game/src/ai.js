// Team shape, pressing, marking, through-ball vision and keeper positioning.
import { PITCH, clamp, dist } from './config.js';

export function anchorFor(player, ball, tactic, chasing) {
  const dir = player.team.dir;
  const shift = clamp(ball.x * 0.38, -16, 16);
  let ax = player.home.x * dir + shift + tactic.line * dir + (chasing ? 6 * dir : 0);
  let ay = player.home.y * tactic.width + clamp(ball.y * 0.22, -7, 7);
  if (player.role === 'GK') { ax = -dir * (PITCH.w / 2 - 2.2); ay = clamp(ball.y * 0.55, -4.5, 4.5); }
  return { x: clamp(ax, -PITCH.w / 2 + 1, PITCH.w / 2 - 1), y: clamp(ay, -PITCH.h / 2 + 1, PITCH.h / 2 - 1) };
}

export function nearestPlayers(team, ball, n) {
  return team.players.filter((p) => !p.sentOff && p.role !== 'GK')
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y)).slice(0, n);
}

export function decideCarrierAI(player, state, diff, rng) {
  const dir = player.team.dir;
  const goalX = dir * PITCH.w / 2;
  const distGoal = dist(player.x, player.y, goalX, 0);
  const opponents = state.teams[1 - player.team.idx].players.filter((p) => !p.sentOff);
  const pressure = opponents.some((o) => dist(o.x, o.y, player.x, player.y) < 3.2);
  if (distGoal < 31 && rng() < 0.55 + diff.aiReact * 0.3) return { type: 'shoot', aimY: (rng() * 2 - 1) * 3.2, power: clamp(1 - distGoal / 60, 0.5, 1) };
  if (pressure || rng() < 0.35) {
    const mates = player.team.players.filter((p) => p !== player && !p.sentOff && p.role !== 'GK');
    const open = mates.map((m) => {
      const ahead = (m.x - player.x) * dir;
      const nearestOpp = Math.min(...opponents.map((o) => dist(o.x, o.y, m.x, m.y)));
      return { m, score: ahead * 0.6 + nearestOpp * 1.4 + rng() * 4 - (m.role === 'FW' ? 0 : 2) };
    }).sort((a, b) => b.score - a.score)[0];
    if (open) {
      const through = (open.m.x - player.x) * dir > 8 && rng() < 0.4;
      return { type: through ? 'through' : 'pass', target: open.m };
    }
  }
  return { type: 'dribble', tx: player.x + dir * 8, ty: clamp(player.y * 0.7, -18, 18) };
}

export function keeperTarget(keeper, ball, state) {
  const dir = keeper.team.dir;
  const goalX = -dir * PITCH.w / 2;
  const ballThreat = dist(ball.x, ball.y, goalX, 0) < 30;
  const comeOut = ballThreat && Math.abs(ball.y) < 10 ? 5.5 : 2.2;
  return { x: goalX + dir * comeOut, y: clamp(ball.y * (ballThreat ? 0.8 : 0.5), -5, 5) };
}

export function keeperSaveChance(keeper, ball, diff) {
  const d = dist(keeper.x, keeper.y, ball.x, ball.y);
  const speed = Math.hypot(ball.vx, ball.vy);
  const base = diff.keeper * 0.58 - clamp((speed - 16) * 0.014, 0, 0.32) - clamp(d * 0.04, 0, 0.28);
  return clamp(base, 0.04, 0.82);
}

export function supportRun(player, ball) {
  const dir = player.team.dir;
  const ahead = player.role === 'FW' ? 9 : player.role === 'MF' ? 4 : -2;
  return { x: clamp(ball.x + dir * ahead + (player.home.x * dir) * 0.25, -50, 50), y: clamp(player.home.y * 1.05 + ball.y * 0.15, -30, 30) };
}
