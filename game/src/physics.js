// Physics: player steering, stamina drain, ball flight with curve and height, posts and bounds.
import { PITCH } from "./config.js";
import { sfx } from "./audio.js";

export const BALL_R = 0.45;
export const PLAYER_R = 0.85;

// Weather changes the surface: rain lets the ball run on, makes turns slide
// and tires legs a little faster. Set once per match by the main loop.
let weatherFx = { friction: 0.85, accel: 6, stamina: 1, curve: 3.2 };
export function applyWeatherToPhysics(weather) {
  if (weather === "rain") weatherFx = { friction: 0.5, accel: 4.8, stamina: 1.12, curve: 3.6 };
  else weatherFx = { friction: 0.85, accel: 6, stamina: 1, curve: 3.2 };
  return weatherFx;
}
export function weatherFactors() { return weatherFx; }

export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }

export function movePlayerToward(p, tx, ty, dt, speedScale) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const staminaScale = 0.62 + 0.38 * p.stamina;
  const maxSpeed = p.speed * staminaScale * (speedScale || 1) * (p.stumble > 0 ? 0.3 : 1);
  let wantX = 0, wantY = 0;
  if (d > 0.25) {
    const sp = Math.min(maxSpeed, d * 2.2);
    wantX = (dx / d) * sp;
    wantY = (dy / d) * sp;
    p.face = dx >= 0 ? 1 : -1;
  }
  const accel = weatherFx.accel;
  p.vx += (wantX - p.vx) * Math.min(1, accel * dt);
  p.vy += (wantY - p.vy) * Math.min(1, accel * dt);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = Math.max(-2, Math.min(PITCH.width + 2, p.x));
  p.y = Math.max(-2, Math.min(PITCH.height + 2, p.y));
  // Stamina: running drains, standing recovers slowly.
  const runFrac = Math.hypot(p.vx, p.vy) / Math.max(1, p.speed);
  if (runFrac > 0.55) p.stamina = Math.max(0.15, p.stamina - dt * 0.016 * runFrac * weatherFx.stamina);
  else p.stamina = Math.min(1, p.stamina + dt * 0.006);
  if (p.kickCooldown > 0) p.kickCooldown -= dt;
  if (p.tackleCooldown > 0) p.tackleCooldown -= dt;
  if (p.stumble > 0) p.stumble -= dt;
}

export function separatePlayers(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i], b = players[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_R * 2 * 0.92;
      if (d > 0.001 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
      }
    }
  }
}

export function kickBall(match, player, dirX, dirY, power, lift, curve) {
  const b = match.ball;
  const len = Math.hypot(dirX, dirY) || 1;
  const speed = 6 + power * 26;
  b.vx = (dirX / len) * speed;
  b.vy = (dirY / len) * speed;
  b.vz = lift * (3 + power * 7);
  b.curve = curve || 0;
  b.owner = null;
  b.lastTouch = player.team;
  b.looseT = 0;
  player.kickCooldown = 0.35;
}

export function updateBall(match, dt) {
  const b = match.ball;
  const events = [];
  if (b.owner) {
    // Dribble: the ball rides just ahead of the carrier.
    const o = b.owner;
    const ahead = 1.05;
    const tx = o.x + (o.vx !== 0 || o.vy !== 0 ? (o.vx / (Math.hypot(o.vx, o.vy) || 1)) * ahead : o.face * ahead);
    const ty = o.y + (o.vx !== 0 || o.vy !== 0 ? (o.vy / (Math.hypot(o.vx, o.vy) || 1)) * ahead : 0);
    b.x += (tx - b.x) * Math.min(1, 14 * dt);
    b.y += (ty - b.y) * Math.min(1, 14 * dt);
    b.vx = o.vx; b.vy = o.vy; b.z = 0; b.vz = 0; b.curve = 0;
    return events;
  }
  // Curve: lateral acceleration perpendicular to travel, fading as the ball slows.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 1 && b.curve) {
    const px = -b.vy / speed, py = b.vx / speed;
    b.vx += px * b.curve * dt * weatherFx.curve;
    b.vy += py * b.curve * dt * weatherFx.curve;
    b.curve *= Math.max(0, 1 - dt * 0.7);
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // Speed streak: remember fast-ball positions so the renderer can draw a trail.
  if (speed > 11) {
    match.trail.push({ x: b.x, y: b.y, z: b.z });
    if (match.trail.length > 14) match.trail.shift();
  } else if (match.trail.length) {
    match.trail.shift();
  }
  // Height and bounce.
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * dt;
    b.vz -= 14 * dt;
    if (b.z <= 0) { b.z = 0; b.vz = Math.abs(b.vz) > 2 ? -b.vz * 0.45 : 0; }
  }
  // Rolling friction (less while airborne; a wet pitch lets the ball run on).
  const fric = b.z > 0.3 ? 0.2 : weatherFx.friction;
  const ns = Math.max(0, speed - fric * dt * (speed > 0 ? 1 : 0) - speed * dt * 0.32);
  if (speed > 0) { b.vx = (b.vx / speed) * ns; b.vy = (b.vy / speed) * ns; }
  b.looseT += dt;

  // Goal posts: small circles at each mouth corner.
  const cy = PITCH.height / 2;
  const posts = [
    { x: 0, y: cy - PITCH.goalHalf }, { x: 0, y: cy + PITCH.goalHalf },
    { x: PITCH.width, y: cy - PITCH.goalHalf }, { x: PITCH.width, y: cy + PITCH.goalHalf },
  ];
  for (const post of posts) {
    const d = dist(b.x, b.y, post.x, post.y);
    if (d < BALL_R + 0.18 && b.z < 2.6) {
      const ux = (b.x - post.x) / (d || 1), uy = (b.y - post.y) / (d || 1);
      const dot = b.vx * ux + b.vy * uy;
      b.vx = (b.vx - 2 * dot * ux) * 0.72;
      b.vy = (b.vy - 2 * dot * uy) * 0.72;
      b.x = post.x + ux * (BALL_R + 0.2);
      b.y = post.y + uy * (BALL_R + 0.2);
      sfx.post();
      match.shake = Math.max(match.shake || 0, 0.25);
      match.crowdExcitement = Math.max(match.crowdExcitement || 0, 0.55);
      events.push({ type: "post" });
    }
  }

  // Goal line crossings.
  const inMouth = Math.abs(b.y - cy) < PITCH.goalHalf && b.z < 2.6;
  if (b.x < -BALL_R * 0.4 && inMouth) events.push({ type: "goal", side: 0 });
  else if (b.x > PITCH.width + BALL_R * 0.4 && inMouth) events.push({ type: "goal", side: 1 });
  else if (b.x < -0.4) events.push({ type: "out-goalline", side: 0 });
  else if (b.x > PITCH.width + 0.4) events.push({ type: "out-goalline", side: 1 });
  else if (b.y < -0.4) events.push({ type: "out-touchline", side: 0 });
  else if (b.y > PITCH.height + 0.4) events.push({ type: "out-touchline", side: 1 });
  return events;
}

export function ballSpeed(ball) { return Math.hypot(ball.vx, ball.vy); }

export function predictBall(ball, t) {
  // Rough landing spot for receivers and the goalkeeper.
  return { x: ball.x + ball.vx * t * 0.8, y: ball.y + ball.vy * t * 0.8 };
}
