// ball.js — the ball of Verdant Derby: friction and flight physics, a
// height axis so charged shots rise off the turf, post rebounds, and the
// out-of-bounds verdicts (goal, throw-in, corner, goal kick) the match
// layer acts on. The ball is drawn with rotating panels so it reads at speed.

import { PITCH, GOAL, goalMouth, posts } from './pitch.js';
import { clamp, len } from './rng.js';
import { playBounce, playPostClang } from './audio.js';

export const BALL_R = 7;
const GROUND_FRICTION = 0.55;   // velocity retained per second on the turf
const AIR_FRICTION = 0.9;
const GRAVITY = 620;            // px/s^2 on the height axis

export function createBall() {
  return {
    x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0,
    z: 0, vz: 0,
    owner: null,          // player dribbling it, or null when loose
    intendedFor: null,    // receiver of a pass in flight
    lastTouch: null,      // team id of the last player to touch it
    lastKicker: null,     // player who struck it last (scorer credit)
    spin: 0,
    shot: false,          // in flight from a shot (keepers react to this)
  };
}

export function placeBall(ball, x, y) {
  ball.x = x; ball.y = y; ball.vx = 0; ball.vy = 0;
  ball.z = 0; ball.vz = 0; ball.shot = false;
}

export function kickBall(ball, dirX, dirY, speed, lift, kicker) {
  const l = len(dirX, dirY) || 1;
  ball.vx = (dirX / l) * speed;
  ball.vy = (dirY / l) * speed;
  ball.vz = lift;
  ball.owner = null;
  ball.lastTouch = kicker.team;
  ball.lastKicker = kicker;
  kicker.kickCd = 0.25;
}

export function ballSpeed(ball) { return len(ball.vx, ball.vy); }

// Advances the ball one fixed step. Returns an event string when the ball
// leaves play: 'goal-left' | 'goal-right' | 'throw' | 'corner' |
// 'goalkick' | null. Goal sides name the goal that was scored in.
export function stepBall(ball, dt) {
  if (ball.owner) {
    const o = ball.owner;
    const fx = Math.cos(o.facing), fy = Math.sin(o.facing);
    const targetX = o.x + fx * 15, targetY = o.y + fy * 15;
    // The ball rides just ahead of the dribbler's boots with a soft lag.
    ball.x += (targetX - ball.x) * clamp(18 * dt, 0, 1);
    ball.y += (targetY - ball.y) * clamp(18 * dt, 0, 1);
    ball.vx = o.vx; ball.vy = o.vy;
    ball.z = 0; ball.vz = 0; ball.shot = false;
    ball.spin += len(o.vx, o.vy) * dt * 0.09;
    ball.lastTouch = o.team;
    return null;
  }

  const airborne = ball.z > 0.5;
  const friction = Math.pow(airborne ? AIR_FRICTION : GROUND_FRICTION, dt);
  ball.vx *= friction;
  ball.vy *= friction;
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= GRAVITY * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 130) { ball.vz = -ball.vz * 0.42; playBounce(); }
      else ball.vz = 0;
    }
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += ballSpeed(ball) * dt * 0.055;

  // Post rebounds.
  for (const post of posts()) {
    const dx = ball.x - post.x, dy = ball.y - post.y;
    const d = len(dx, dy);
    const min = BALL_R + GOAL.postR;
    if (d > 0.01 && d < min && ball.z < 34) {
      const nx = dx / d, ny = dy / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        ball.vx *= 0.62; ball.vy *= 0.62;
        ball.shot = false;
        playPostClang();
      }
      ball.x = post.x + nx * min;
      ball.y = post.y + ny * min;
    }
  }

  // Goal-line verdicts.
  for (const side of ['left', 'right']) {
    const m = goalMouth(side);
    const crossed = side === 'left' ? ball.x < m.x - BALL_R * 0.4 : ball.x > m.x + BALL_R * 0.4;
    if (!crossed) continue;
    const inMouth = ball.y > m.yTop + 2 && ball.y < m.yBot - 2;
    if (inMouth && ball.z < 32) {
      // Let the ball settle into the net before the match layer celebrates.
      ball.x = side === 'left' ? m.x - 14 : m.x + 14;
      ball.vx *= 0.25; ball.vy *= 0.25;
      return side === 'left' ? 'goal-left' : 'goal-right';
    }
    if (inMouth && ball.z >= 32) return 'goalkick'; // sailed over the bar
    // Out past the line beside the goal: corner or goal kick by last touch.
    const defendingTeam = side === 'left' ? 'comets' : 'wolves';
    return ball.lastTouch === defendingTeam ? 'corner' : 'goalkick';
  }

  // Touchlines.
  if (ball.y < PITCH.y0 - BALL_R * 0.4 || ball.y > PITCH.y1 + BALL_R * 0.4) {
    ball.y = clamp(ball.y, PITCH.y0 - 6, PITCH.y1 + 6);
    return 'throw';
  }
  return null;
}

export function drawBall(ctx, ball) {
  // Shadow stays on the turf and shrinks as the ball rises.
  const shadowScale = clamp(1 - ball.z / 90, 0.45, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 2 + ball.z * 0.12, ball.y + 6, BALL_R * shadowScale, BALL_R * 0.42 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const lift = ball.z;
  const r = BALL_R * (1 + lift / 160);
  const bx = ball.x, by = ball.y - lift * 0.55;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx - r, by - r, r * 2, r * 2);
  // Rotating pentagon panels.
  ctx.fillStyle = '#1d2430';
  for (let i = 0; i < 5; i++) {
    const a = ball.spin + (i / 5) * Math.PI * 2;
    const px = bx + Math.cos(a) * r * 0.62;
    const py = by + Math.sin(a) * r * 0.62;
    ctx.beginPath();
    for (let k = 0; k < 5; k++) {
      const pa = a + (k / 5) * Math.PI * 2;
      const vx = px + Math.cos(pa) * r * 0.3;
      const vy = py + Math.sin(pa) * r * 0.3;
      if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(bx, by, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // A teal flash panel keeps the ball readable against white lines.
  ctx.fillStyle = '#0fb5a3';
  const ta = ball.spin * 1.7 + 1.2;
  ctx.beginPath();
  ctx.arc(bx + Math.cos(ta) * r * 0.45, by + Math.sin(ta) * r * 0.45, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(20,26,36,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.stroke();
  // Highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(bx - r * 0.35, by - r * 0.4, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}
