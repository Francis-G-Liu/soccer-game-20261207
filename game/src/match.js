// match.js — Verdant Derby's match engine: the world state, kickoffs and
// restarts (throw-ins, corners, goal kicks), passes, charged shots, tackles,
// saves, goals with confetti, the three-minute clock, and the staged scenes
// used for screenshots. The AI layer thinks; this layer makes it happen.

import { PITCH, goalMouth } from './pitch.js';
import { TEAMS, createSquad, resetToFormation, stepPlayer, separatePlayers } from './players.js';
import { createBall, placeBall, kickBall, stepBall, ballSpeed } from './ball.js';
import { DIFFICULTY, updateAI, updateControl, manualSwitch, choosePassTarget, nearestPlayer, attackGoalX, ownGoalX } from './ai.js';
import { clamp, dist, len, norm, makeRng, formatClock } from './rng.js';
import { mouse, moveVector, isHeld, wasPressed, wasReleased } from './input.js';
import { playWhistle, playKick, playTackle, playSave, playGoalHorn, crowdSwell, crowdDip } from './audio.js';

export const MATCH_LENGTH = 180;

export function createWorld(seed, difficulty = 'pro') {
  const rng = makeRng(seed);
  const comets = createSquad(TEAMS.comets, rng);
  const wolves = createSquad(TEAMS.wolves, rng);
  const world = {
    seed, rng,
    teams: TEAMS,
    comets, wolves,
    players: [...comets, ...wolves],
    ball: createBall(),
    difficulty,
    diff: DIFFICULTY[difficulty],
    state: 'title',
    clock: 0,
    matchLength: MATCH_LENGTH,
    score: { comets: 0, wolves: 0 },
    scorers: [],
    stats: {
      shots: { comets: 0, wolves: 0 },
      onTarget: { comets: 0, wolves: 0 },
      possession: { comets: 0, wolves: 0 },
    },
    controlled: null,
    switchCd: 0,
    charge: { active: false, power: 0 },
    banner: null,
    stateT: 0,
    pendingKickoff: 'comets',
    particles: [],
    crowdExcitement: 0,
    netRipple: { left: 0, right: 0 },
    mouse,
    passTarget: null,
    time: 0,
    shotFreeze: false,
    lastScorer: null,
  };
  world.doPass = (p, target, punt) => doPass(world, p, target, punt);
  world.doShoot = (p, power, aimX, aimY) => doShoot(world, p, power, aimX, aimY);
  world.doTackle = (p) => doTackle(world, p);
  setupKickoff(world, 'comets', true);
  world.state = 'title';
  return world;
}

export function setDifficulty(world, id) {
  world.difficulty = id;
  world.diff = DIFFICULTY[id];
}

function showBanner(world, text, sub, dur, color, big = false) {
  world.banner = { text, sub, t: dur, dur, color, big };
}

export function startMatch(world) {
  world.score = { comets: 0, wolves: 0 };
  world.scorers = [];
  world.stats = {
    shots: { comets: 0, wolves: 0 },
    onTarget: { comets: 0, wolves: 0 },
    possession: { comets: 0, wolves: 0 },
  };
  world.clock = 0;
  world.particles = [];
  for (const p of world.players) { p.stamina = 1; p.celebrateT = 0; }
  setupKickoff(world, 'comets');
  playWhistle(false);
}

function setupKickoff(world, teamId, silent = false) {
  resetToFormation(world.comets, TEAMS.comets);
  resetToFormation(world.wolves, TEAMS.wolves);
  const squad = teamId === 'comets' ? world.comets : world.wolves;
  const taker = squad[6];
  taker.x = PITCH.cx - (teamId === 'comets' ? 12 : -12);
  taker.y = PITCH.cy;
  taker.tx = taker.x; taker.ty = taker.y;
  placeBall(world.ball, PITCH.cx, PITCH.cy);
  world.ball.owner = taker;
  world.ball.intendedFor = null;
  world.ball.lastTouch = teamId;
  world.charge.active = false;
  world.state = 'kickoff';
  world.stateT = 0.75;
  world.pendingKickoff = teamId;
  if (!silent) {
    showBanner(world, 'KICK OFF', `${TEAMS[teamId].name} to restart`, 0.9, '#eaf2ff');
  }
  for (const p of world.players) p.controlled = false;
  world.controlled = null;
  updateControl(world, 1);
}

function restartBall(world, kind, eventSide) {
  const ball = world.ball;
  ball.shot = false;
  ball.intendedFor = null;
  ball.owner = null;
  const other = ball.lastTouch === 'comets' ? 'wolves' : 'comets';
  if (kind === 'throw') {
    const y = ball.y < PITCH.cy ? PITCH.y0 + 5 : PITCH.y1 - 5;
    const x = clamp(ball.x, PITCH.x0 + 12, PITCH.x1 - 12);
    const squad = other === 'comets' ? world.comets : world.wolves;
    const taker = nearestPlayer(squad.filter((p) => p.role !== 'GK'), x, y).player;
    taker.x = x; taker.y = y + (y < PITCH.cy ? 12 : -12);
    taker.tx = taker.x; taker.ty = taker.y;
    placeBall(ball, x, y);
    ball.owner = taker;
    ball.lastTouch = other;
    showBanner(world, 'THROW-IN', TEAMS[other].name, 0.85, '#eaf2ff');
  } else if (kind === 'corner') {
    const side = ball.x < PITCH.cx ? 'left' : 'right';
    const attacking = side === 'left' ? 'wolves' : 'comets';
    const cx = side === 'left' ? PITCH.x0 + 6 : PITCH.x1 - 6;
    const cy = ball.y < PITCH.cy ? PITCH.y0 + 6 : PITCH.y1 - 6;
    const squad = attacking === 'comets' ? world.comets : world.wolves;
    const taker = nearestPlayer(squad.filter((p) => p.role === 'FW' || p.role === 'MF'), cx, cy).player;
    taker.x = cx + (side === 'left' ? 12 : -12);
    taker.y = cy + (cy < PITCH.cy ? 12 : -12);
    taker.tx = taker.x; taker.ty = taker.y;
    placeBall(ball, cx, cy);
    ball.owner = taker;
    ball.lastTouch = attacking;
    showBanner(world, 'CORNER', `${TEAMS[attacking].name} to swing it in`, 0.95, '#ffd94d');
    crowdSwell(0.3);
  } else {
    // Goal kick: the defending keeper restarts play.
    const side = ball.x < PITCH.cx ? 'left' : 'right';
    const defending = side === 'left' ? 'comets' : 'wolves';
    const squad = defending === 'comets' ? world.comets : world.wolves;
    const gk = squad[0];
    const gx = ownGoalX(defending) + (defending === 'comets' ? 44 : -44);
    gk.x = gx - (defending === 'comets' ? 14 : -14);
    gk.y = PITCH.cy; gk.tx = gk.x; gk.ty = gk.y;
    placeBall(ball, gx, PITCH.cy);
    ball.owner = gk;
    gk.gkHoldT = 1.0;
    ball.lastTouch = defending;
    showBanner(world, 'GOAL KICK', TEAMS[defending].name, 0.85, '#eaf2ff');
  }
  void eventSide;
  world.state = 'restart';
  world.stateT = 0.55;
  world.charge.active = false;
}

function onGoal(world, side) {
  const scoringTeam = side === 'right' ? 'comets' : 'wolves';
  world.score[scoringTeam]++;
  const scorer = world.ball.lastKicker;
  const ownGoal = scorer && scorer.team !== scoringTeam;
  if (scorer) {
    world.scorers.push({ name: scorer.name, team: scoringTeam, at: world.clock, ownGoal: !!ownGoal });
    scorer.celebrateT = 2.2;
    world.lastScorer = scorer;
  }
  if (world.ball.shotBy) world.stats.onTarget[world.ball.shotBy]++;
  world.ball.shotBy = null;
  world.netRipple[side] = 1;
  world.crowdExcitement = 1;
  playGoalHorn();
  playWhistle(false);
  const color = scoringTeam === 'comets' ? '#0fb5a3' : '#ff7a86';
  const sub = scorer
    ? (ownGoal ? `Own goal · ${scorer.name} ${formatClock(world.clock)}` : `${scorer.name} · ${formatClock(world.clock)}`)
    : formatClock(world.clock);
  showBanner(world, 'GOAL!', sub, 2.3, color, true);
  spawnConfetti(world, side === 'right' ? PITCH.x1 - 40 : PITCH.x0 + 40, PITCH.cy, scoringTeam);
  world.state = 'goal';
  world.stateT = 2.4;
  world.pendingKickoff = scoringTeam === 'comets' ? 'wolves' : 'comets';
  world.charge.active = false;
}

function spawnConfetti(world, x, y, teamId) {
  const colors = teamId === 'comets'
    ? ['#0fb5a3', '#ffffff', '#ffd94d', '#7fe8da']
    : ['#c22f3d', '#ffffff', '#ffd94d', '#ff9aa5'];
  for (let i = 0; i < 110; i++) {
    const a = world.rng() * Math.PI * 2;
    const sp = 60 + world.rng() * 260;
    world.particles.push({
      x: x + (world.rng() - 0.5) * 160,
      y: y + (world.rng() - 0.5) * 200,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 140,
      rot: world.rng() * Math.PI,
      vr: (world.rng() - 0.5) * 12,
      size: 5 + world.rng() * 6,
      color: colors[Math.floor(world.rng() * colors.length)],
      life: 1.6 + world.rng() * 1.4,
      maxLife: 3,
    });
  }
}

export function doPass(world, p, target, punt = false) {
  const ball = world.ball;
  if (ball.owner !== p || !target) return;
  const d = dist(p.x, p.y, target.x, target.y);
  const speed = punt ? clamp(430 + d * 0.5, 460, 700) : clamp(310 + d * 0.55, 340, 660);
  const lead = clamp(d / speed, 0, 1.1) * 0.78;
  const aimX = target.x + target.vx * lead;
  const aimY = target.y + target.vy * lead;
  const lift = punt ? 190 : d > 330 ? 95 : 0;
  kickBall(ball, aimX - ball.x, aimY - ball.y, speed, lift, p);
  ball.intendedFor = target;
  ball.shot = false;
  ball.shotBy = null;
  playKick(punt ? 0.7 : 0.38);
}

export function doShoot(world, p, power, aimX, aimY) {
  const ball = world.ball;
  if (ball.owner !== p) return;
  const isHuman = p.controlled;
  const spreadBase = isHuman ? power * power * 0.055 : world.diff.shotErr;
  const carrierSpeed = len(p.vx, p.vy);
  const spread = spreadBase + clamp(carrierSpeed / 4000, 0, 0.05);
  const baseAngle = Math.atan2(aimY - ball.y, aimX - ball.x);
  const angle = baseAngle + (world.rng() - 0.5) * 2 * spread;
  const speed = 545 + power * 475;
  const lift = power < 0.5 ? power * 55 : 28 + (power - 0.5) * 390;
  kickBall(ball, Math.cos(angle), Math.sin(angle), speed, lift, p);
  ball.shot = true;
  ball.shotBy = p.team;
  ball.intendedFor = null;
  world.stats.shots[p.team]++;
  playKick(0.45 + power * 0.55);
}

export function doTackle(world, p) {
  if (p.tackleCd > 0 || p.lungeT > 0) return;
  const ball = world.ball;
  p.lungeT = 0.22;
  p.lungeResolved = false;
  p.tackleCd = 0.78;
  const dir = norm(ball.x - p.x, ball.y - p.y);
  p.vx += dir.x * 185;
  p.vy += dir.y * 185;
  p.tx = ball.x + ball.vx * 0.12;
  p.ty = ball.y + ball.vy * 0.12;
  p.facing = Math.atan2(dir.y, dir.x);
}

function resolveTackles(world) {
  const ball = world.ball;
  const carrier = ball.owner;
  if (!carrier) return;
  for (const p of world.players) {
    if (p.team === carrier.team || p.lungeT <= 0 || p.lungeResolved) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d > 21) continue;
    p.lungeResolved = true;
    const fromFront = Math.cos(Math.atan2(p.y - carrier.y, p.x - carrier.x) - carrier.facing) > 0.1;
    let chance = p.controlled ? 0.82 : world.diff.tackleSkill;
    if (fromFront) chance += 0.1;
    if (len(carrier.vx, carrier.vy) > 240) chance += 0.08; // a sprinting carrier is easier to rob
    playTackle();
    if (world.rng() < chance) {
      if (world.rng() < 0.62) {
        ball.owner = p;
        ball.intendedFor = null;
        p.kickCd = 0.1;
      } else {
        // Poked loose ahead of the carrier.
        const dir = norm(carrier.vx, carrier.vy);
        ball.owner = null;
        ball.vx = dir.x * 190 + (world.rng() - 0.5) * 60;
        ball.vy = dir.y * 190 + (world.rng() - 0.5) * 60;
        ball.lastTouch = p.team;
      }
      world.crowdExcitement = Math.max(world.crowdExcitement, 0.35);
    } else {
      p.stumbleT = 0.55;
      p.lungeT = 0;
    }
    return;
  }
  // A defender glued to a sprinting carrier can poke the ball away.
  if (len(carrier.vx, carrier.vy) > 250) {
    const near = nearestPlayer(world.players.filter((q) => q.team !== carrier.team && q.role !== 'GK'), ball.x, ball.y);
    if (near.player && near.d < 14 && world.rng() < 0.02) {
      ball.owner = null;
      const dir = norm(carrier.vx, carrier.vy);
      ball.vx = dir.x * 150;
      ball.vy = dir.y * 150;
      ball.lastTouch = near.player.team;
    }
  }
}

function receiveBall(world) {
  const ball = world.ball;
  if (ball.owner) return;
  const speed = ballSpeed(ball);
  const sorted = [...world.players].sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  for (const p of sorted) {
    if (p.kickCd > 0 && ball.lastKicker === p) continue;
    if ((p.touchCd ?? 0) > 0) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (p.role === 'GK') {
      const reach = p.team === 'wolves' ? world.diff.gkReach : 30;
      if (d < reach && ball.z < 30) {
        if (ball.shot) {
          world.stats.onTarget[ball.shotBy ?? (p.team === 'comets' ? 'wolves' : 'comets')]++;
          ball.shotBy = null;
          if (speed > 640 && world.rng() < 0.4) {
            // Parried away to the side.
            const side = ball.y < PITCH.cy ? -1 : 1;
            ball.vx = -ball.vx * 0.28;
            ball.vy = side * (140 + world.rng() * 120);
            ball.vz = 60;
            ball.shot = false;
            ball.lastTouch = p.team;
            p.diveT = 0.35;
            playSave();
            world.crowdExcitement = Math.max(world.crowdExcitement, 0.55);
          } else {
            ball.owner = p;
            ball.shot = false;
            ball.intendedFor = null;
            p.gkHoldT = 0.85;
            p.diveT = 0.3;
            playSave();
          }
        } else {
          ball.owner = p;
          ball.intendedFor = null;
          p.gkHoldT = 0.7;
        }
        return;
      }
      continue;
    }
    const radius = ball.intendedFor === p ? 21 : 15.5;
    if (d < radius && ball.z < 17) {
      const controlLimit = ball.intendedFor === p ? 540 : 365;
      if (speed <= controlLimit) {
        ball.owner = p;
        ball.intendedFor = null;
        ball.shot = false;
        ball.shotBy = null;
        p.kickCd = Math.max(p.kickCd, 0.08);
        if (speed > 200) playKick(0.18);
      } else {
        // Too hot to control: deflects off the boot.
        const n = norm(ball.x - p.x, ball.y - p.y);
        const dot = ball.vx * n.x + ball.vy * n.y;
        ball.vx = (ball.vx - 2 * dot * n.x) * 0.32 + (world.rng() - 0.5) * 70;
        ball.vy = (ball.vy - 2 * dot * n.y) * 0.32 + (world.rng() - 0.5) * 70;
        ball.shot = false;
        ball.lastTouch = p.team;
        p.touchCd = 0.3;
      }
      return;
    }
  }
}

function updateHuman(world, dt) {
  const p = world.controlled;
  if (!p) return;
  const ball = world.ball;
  const mv = moveVector();
  const hasBall = ball.owner === p;
  const sprint = isHeld('shift');
  p.tx = p.x + mv.x * 150;
  p.ty = p.y + mv.y * 150;
  p.wantSprint = sprint && (mv.x !== 0 || mv.y !== 0);
  if (hasBall) {
    // Face the mouse so the dribble and the aim line agree.
    p.facing = Math.atan2(mouse.y - p.y, mouse.x - p.x);
    world.passTarget = choosePassTarget(p, world, mouse.x, mouse.y);
  } else {
    world.passTarget = null;
  }

  if (wasPressed('q')) manualSwitch(world);

  const actionPressed = wasPressed('x') || mouse.clicked;
  if (actionPressed) {
    if (hasBall) {
      const target = world.passTarget;
      if (target) doPass(world, p, target);
      else {
        kickBall(ball, mouse.x - ball.x, mouse.y - ball.y, 430, 0, p);
        ball.shot = false;
      }
    } else {
      doTackle(world, p);
    }
  }

  if (wasPressed('space')) {
    if (hasBall) { world.charge.active = true; world.charge.power = 0.06; }
    else doTackle(world, p);
  }
  if (world.charge.active) {
    if (!hasBall) world.charge.active = false;
    else {
      world.charge.power = clamp(world.charge.power + dt / 0.85, 0, 1);
      if (wasReleased('space')) {
        doShoot(world, p, Math.max(0.16, world.charge.power), mouse.x, mouse.y);
        world.charge.active = false;
        world.charge.power = 0;
      }
    }
  }
}

function stepParticles(world, dt) {
  for (const pt of world.particles) {
    pt.life -= dt;
    pt.vy += 240 * dt;
    pt.vx *= Math.pow(0.4, dt);
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.rot += pt.vr * dt;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0);
}

export function stepMatch(world, dt) {
  world.time += dt;
  if (world.banner) {
    world.banner.t -= dt;
    if (world.banner.t <= 0) world.banner = null;
  }
  world.crowdExcitement = Math.max(0, world.crowdExcitement - dt * 0.35);
  world.netRipple.left = Math.max(0, world.netRipple.left - dt * 1.6);
  world.netRipple.right = Math.max(0, world.netRipple.right - dt * 1.6);
  for (const p of world.players) p.touchCd = Math.max(0, (p.touchCd ?? 0) - dt);
  stepParticles(world, dt);

  if (world.state === 'title' || world.state === 'fulltime') {
    // Gentle idle: players hold their spots with a soft bob.
    for (const p of world.players) {
      p.runPhase += dt * 1.4;
      stepPlayer(p, dt, false, false);
    }
    separatePlayers(world.players);
    return;
  }

  if (world.state === 'kickoff' || world.state === 'restart') {
    world.stateT -= dt;
    updateAI(world, dt);
    updateControl(world, dt);
    for (const p of world.players) stepPlayer(p, dt, false, world.ball.owner === p);
    separatePlayers(world.players);
    stepBall(world.ball, dt);
    if (world.stateT <= 0) {
      world.state = 'play';
      playWhistle(false);
    }
    return;
  }

  if (world.state === 'goal') {
    world.stateT -= dt;
    const scorer = world.lastScorer;
    for (const p of world.players) {
      if (scorer && p.team === scorer.team && p !== scorer) {
        p.tx = scorer.x + (p.index - 3) * 16;
        p.ty = scorer.y + 26;
        if (dist(p.x, p.y, scorer.x, scorer.y) < 60) p.celebrateT = Math.max(p.celebrateT, 0.4);
      }
      stepPlayer(p, dt, false, false);
    }
    separatePlayers(world.players);
    stepBall(world.ball, dt);
    if (world.stateT <= 0) setupKickoff(world, world.pendingKickoff);
    return;
  }

  if (world.state !== 'play') return;

  // The clock runs; a live shot gets to finish before full time.
  world.clock += dt;
  if (world.ball.owner) world.stats.possession[world.ball.owner.team] += dt;

  updateControl(world, dt);
  updateHuman(world, dt);
  updateAI(world, dt);
  // CPU pace scales with difficulty.
  for (const p of world.players) {
    const speedScale = p.team === 'wolves' ? world.diff.cpuSpeed : 1;
    const saved = p.speed;
    p.speed = saved * speedScale;
    stepPlayer(p, dt, !!p.wantSprint, world.ball.owner === p);
    p.speed = saved;
  }
  separatePlayers(world.players);

  const event = stepBall(world.ball, dt);
  if (event === 'goal-left' || event === 'goal-right') {
    onGoal(world, event === 'goal-left' ? 'left' : 'right');
    return;
  }
  if (event) {
    if (world.ball.shot) { crowdDip(); world.ball.shotBy = null; }
    restartBall(world, event);
    return;
  }
  resolveTackles(world);
  receiveBall(world);

  if (world.clock >= world.matchLength) {
    const ballLive = world.ball.shot && ballSpeed(world.ball) > 120;
    if (!ballLive) {
      world.clock = world.matchLength;
      world.state = 'fulltime';
      world.charge.active = false;
      playWhistle(true);
      crowdSwell(0.7);
    }
  }
}

// ---------------------------------------------------------------------------
// Screenshot staging: deterministic scenes the shots.json queries ask for.

function place(p, x, y, facing) {
  p.x = x; p.y = y; p.tx = x; p.ty = y;
  p.vx = 0; p.vy = 0;
  if (facing !== undefined) p.facing = facing;
}

export function stageShot(world, mode) {
  world.shotFreeze = true;
  if (mode === 'start') {
    setupKickoff(world, 'comets', true);
    world.state = 'title';
    world.score = { comets: 0, wolves: 0 };
    world.clock = 0;
    return;
  }
  if (mode === 'play') {
    world.score = { comets: 2, wolves: 1 };
    world.clock = 107;
    world.scorers = [
      { name: 'Theo', team: 'comets', at: 42 },
      { name: 'Silas', team: 'wolves', at: 65 },
      { name: 'Elif', team: 'comets', at: 98 },
    ];
    const [bram, kaito, milo, sana, rurik, elif, theo] = world.comets;
    const [voss, iker, dario, petra, jonas, marek, silas] = world.wolves;
    place(bram, 152, 360, 0);
    place(kaito, 512, 258, 0.3);
    place(milo, 536, 472, -0.3);
    place(sana, 792, 296, 0.15);
    place(rurik, 748, 438, -0.2);
    place(elif, 862, 474, -0.35);
    place(theo, 928, 332, -0.12);
    theo.runPhase = 1.1; elif.runPhase = 2.4; sana.runPhase = 0.6;
    place(voss, 1146, 354, Math.PI);
    place(iker, 992, 434, Math.PI + 0.3);
    place(dario, 1012, 298, Math.PI - 0.25);
    place(petra, 876, 248, Math.PI - 0.2);
    place(jonas, 838, 522, Math.PI + 0.2);
    place(marek, 638, 298, Math.PI);
    place(silas, 662, 434, Math.PI);
    dario.runPhase = 2.9; iker.runPhase = 1.7; voss.runPhase = 0.2;
    placeBall(world.ball, theo.x + 16, theo.y - 2);
    world.ball.owner = theo;
    world.ball.lastTouch = 'comets';
    for (const p of world.players) p.controlled = false;
    theo.controlled = true;
    world.controlled = theo;
    world.charge.active = true;
    world.charge.power = 0.68;
    world.mouse.x = 1170;
    world.mouse.y = 402;
    world.passTarget = elif;
    world.state = 'play';
    return;
  }
  if (mode === 'goal') {
    world.score = { comets: 3, wolves: 1 };
    world.clock = 133;
    world.scorers = [
      { name: 'Theo', team: 'comets', at: 42 },
      { name: 'Silas', team: 'wolves', at: 65 },
      { name: 'Elif', team: 'comets', at: 98 },
      { name: 'Theo', team: 'comets', at: 133 },
    ];
    const [bram, kaito, milo, sana, rurik, elif, theo] = world.comets;
    const [voss, iker, dario, petra, jonas, marek, silas] = world.wolves;
    place(bram, 170, 350, 0.2);
    place(kaito, 560, 270, 0.2);
    place(milo, 585, 460, -0.2);
    place(sana, 880, 300, -0.3);
    place(rurik, 905, 450, -0.5);
    place(elif, 1010, 400, -0.7);
    place(theo, 1078, 296, -0.5);
    theo.celebrateT = 2;
    elif.celebrateT = 1.4;
    sana.celebrateT = 1;
    place(voss, 1152, 408, Math.PI + 0.4);
    voss.diveT = 0.3;
    place(iker, 1005, 455, Math.PI);
    place(dario, 1024, 330, Math.PI);
    place(petra, 905, 240, Math.PI);
    place(jonas, 860, 515, Math.PI);
    place(marek, 660, 310, Math.PI);
    place(silas, 680, 440, Math.PI);
    placeBall(world.ball, PITCH.x1 + 15, 378);
    world.ball.owner = null;
    world.ball.lastKicker = theo;
    world.netRipple.right = 0.8;
    world.crowdExcitement = 1;
    spawnConfetti(world, PITCH.x1 - 60, PITCH.cy, 'comets');
    for (let i = 0; i < 26; i++) stepParticles(world, 1 / 60);
    showBanner(world, 'GOAL!', 'Theo · 2:13', 2.3, '#0fb5a3', true);
    world.banner.t = 1.9;
    world.state = 'goal';
    world.stateT = 2;
    return;
  }
  if (mode === 'end') {
    world.score = { comets: 3, wolves: 1 };
    world.clock = MATCH_LENGTH;
    world.scorers = [
      { name: 'Theo', team: 'comets', at: 42 },
      { name: 'Silas', team: 'wolves', at: 65 },
      { name: 'Elif', team: 'comets', at: 98 },
      { name: 'Theo', team: 'comets', at: 133 },
    ];
    world.stats.shots = { comets: 7, wolves: 5 };
    world.stats.onTarget = { comets: 4, wolves: 2 };
    world.stats.possession = { comets: 98, wolves: 82 };
    setupKickoff(world, 'comets', true);
    world.state = 'fulltime';
    placeBall(world.ball, PITCH.cx + 30, PITCH.cy + 18);
    world.ball.owner = null;
  }
}
