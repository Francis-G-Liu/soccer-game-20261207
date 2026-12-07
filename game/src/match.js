// match.js — Verdant Derby's match engine: the world state, two halves with
// swapped ends, golden-goal extra time and a penalty shootout, kickoffs and
// restarts (throw-ins, corners, goal kicks, free kicks, penalties), passes
// with the offside law armed, bending charged shots, tackles judged by the
// referee, saves, goals with a replay ghost, substitutions, the broadcast
// camera, and the staged scenes used for screenshots. The AI layer thinks;
// this layer makes it happen.

import { PITCH, goalMouth, penaltySpot } from './pitch.js';
import { TEAMS, createSquad, createBench, resetToFormation, stepPlayer, separatePlayers, attackDirOf } from './players.js';
import { createBall, placeBall, kickBall, stepBall, ballSpeed } from './ball.js';
import { DIFFICULTY, updateAI, updateControl, manualSwitch, choosePassTarget, nearestPlayer, attackGoalX, ownGoalX, attackSide, defendSide, liveDiff, isOffsidePosition } from './ai.js';
import { judgeTackle, awardFoul, awardOffside, makeSubstitution } from './referee.js';
import { createCup, applyCupOpponent, recordCupResult, CUP_ROUNDS } from './cup.js';
import { clamp, dist, len, norm, makeRng, formatClock } from './rng.js';
import { mouse, moveVector, isHeld, wasPressed, wasReleased } from './input.js';
import { playWhistle, playKick, playTackle, playSave, playGoalHorn, playShootoutPulse, crowdSwell, crowdDip } from './audio.js';

export const MATCH_LENGTH = 180;      // two 90-second halves
export const HALF_LENGTH = 90;
export const EXTRA_LENGTH = 30;       // golden-goal extra time

export function createWorld(seed, difficulty = 'pro') {
  const rng = makeRng(seed);
  // Fresh team identities per world so a cup run never leaks into exhibition.
  const teams = {
    comets: { ...TEAMS.comets },
    wolves: { ...TEAMS.wolves },
  };
  const comets = createSquad(teams.comets, rng);
  const wolves = createSquad(teams.wolves, rng);
  const world = {
    seed, rng, teams,
    comets, wolves,
    benchComets: createBench(teams.comets, rng),
    benchWolves: createBench(teams.wolves, rng),
    players: [...comets, ...wolves],
    ball: createBall(),
    difficulty,
    diff: DIFFICULTY[difficulty],
    mode: 'exhibition',          // 'exhibition' | 'cup'
    cup: createCup(),
    cupSkill: 0,
    cupOutcome: null,
    state: 'title',
    phase: 'first',              // 'first' | 'second' | 'extra' | 'pens'
    half: 1,
    clock: 0,
    matchLength: MATCH_LENGTH,
    score: { comets: 0, wolves: 0 },
    scorers: [],
    stats: freshStats(),
    controlled: null,
    switchCd: 0,
    charge: { active: false, power: 0 },
    banner: null,
    stateT: 0,
    pendingKickoff: 'comets',
    pendingFulltime: false,
    restartKind: null,
    penaltyTaker: null,
    particles: [],
    crowdExcitement: 0,
    netRipple: { left: 0, right: 0 },
    mouse,
    passTarget: null,
    time: 0,
    shotFreeze: false,
    lastScorer: null,
    camera: { x: 640, y: 360, zoom: 1 },
    replay: null,
    offsideFlash: null,
    pens: null,
    winner: null,
    showStats: true,
    liveTackleSkill: DIFFICULTY[difficulty].tackleSkill,
    cpuSubT: 0,
    frameId: 0,
    latch: {},
  };
  world.ball.defendsLeft = 'comets';
  world.doPass = (p, target, punt) => doPass(world, p, target, punt);
  world.doShoot = (p, power, aimX, aimY) => doShoot(world, p, power, aimX, aimY);
  world.doTackle = (p) => doTackle(world, p);
  setupKickoff(world, 'comets', true);
  world.state = 'title';
  return world;
}

function freshStats() {
  return {
    shots: { comets: 0, wolves: 0 },
    onTarget: { comets: 0, wolves: 0 },
    possession: { comets: 0, wolves: 0 },
    fouls: { comets: 0, wolves: 0 },
    cards: { comets: 0, wolves: 0 },
    corners: { comets: 0, wolves: 0 },
    offsides: { comets: 0, wolves: 0 },
    subs: { comets: 0, wolves: 0 },
  };
}

export function setDifficulty(world, id) {
  world.difficulty = id;
  world.diff = DIFFICULTY[id];
}

export function setMode(world, mode) {
  world.mode = mode;
  if (mode === 'cup') {
    world.cup = createCup();
    applyCupOpponent(world);
  } else {
    Object.assign(world.teams.wolves, {
      name: TEAMS.wolves.name, short: TEAMS.wolves.short,
      shirt: TEAMS.wolves.shirt, shirtDark: TEAMS.wolves.shirtDark,
      trim: TEAMS.wolves.trim, shorts: TEAMS.wolves.shorts, gkShirt: TEAMS.wolves.gkShirt,
    });
    world.cupSkill = 0;
  }
}

function showBanner(world, text, sub, dur, color, big = false) {
  world.banner = { text, sub, t: dur, dur, color, big };
}

export function startMatch(world) {
  // Restore squads and benches to a clean sheet (subs and cards reset).
  const rng = makeRng(world.seed + world.cup.results.length * 131 + (world.mode === 'cup' ? world.cup.round * 17 : 0));
  world.comets = createSquad(world.teams.comets, rng);
  world.wolves = createSquad(world.teams.wolves, rng);
  world.benchComets = createBench(world.teams.comets, rng);
  world.benchWolves = createBench(world.teams.wolves, rng);
  world.players = [...world.comets, ...world.wolves];
  world.score = { comets: 0, wolves: 0 };
  world.scorers = [];
  world.stats = freshStats();
  world.clock = 0;
  world.half = 1;
  world.phase = 'first';
  world.particles = [];
  world.pens = null;
  world.winner = null;
  world.cupOutcome = null;
  world.pendingFulltime = false;
  world.ball.dead = false;
  world.ball.defendsLeft = 'comets';
  world.camera = { x: 640, y: 360, zoom: 1 };
  if (world.mode === 'cup') applyCupOpponent(world);
  setupKickoff(world, 'comets');
  playWhistle(false);
}

function kickoffTaker(world, teamId) {
  const squad = (teamId === 'comets' ? world.comets : world.wolves).filter((p) => p.active);
  return squad.find((p) => p.role === 'FW') ?? squad[squad.length - 1];
}

function setupKickoff(world, teamId, silent = false) {
  resetToFormation(world.comets, world.teams.comets, attackDirOf(world, 'comets'));
  resetToFormation(world.wolves, world.teams.wolves, attackDirOf(world, 'wolves'));
  const taker = kickoffTaker(world, teamId);
  const dir = attackDirOf(world, teamId);
  taker.x = PITCH.cx - dir * 12;
  taker.y = PITCH.cy;
  taker.tx = taker.x; taker.ty = taker.y;
  placeBall(world.ball, PITCH.cx, PITCH.cy);
  world.ball.owner = taker;
  world.ball.lastTouch = teamId;
  world.charge.active = false;
  world.restartKind = 'kickoff';
  world.state = 'kickoff';
  world.stateT = 0.75;
  world.pendingKickoff = teamId;
  if (!silent) {
    showBanner(world, 'KICK OFF', `${world.teams[teamId].name} to restart`, 0.9, '#eaf2ff');
  }
  for (const p of world.players) p.controlled = false;
  world.controlled = null;
  updateControl(world, 1);
}

function restartBall(world, kind) {
  const ball = world.ball;
  ball.shot = false;
  ball.intendedFor = null;
  ball.offsideArmed = null;
  ball.owner = null;
  const other = ball.lastTouch === 'comets' ? 'wolves' : 'comets';
  if (kind === 'throw') {
    const y = ball.y < PITCH.cy ? PITCH.y0 + 5 : PITCH.y1 - 5;
    const x = clamp(ball.x, PITCH.x0 + 12, PITCH.x1 - 12);
    const squad = (other === 'comets' ? world.comets : world.wolves).filter((p) => p.active && p.role !== 'GK');
    const taker = nearestPlayer(squad, x, y).player;
    taker.x = x; taker.y = y + (y < PITCH.cy ? 12 : -12);
    taker.tx = taker.x; taker.ty = taker.y;
    placeBall(ball, x, y);
    ball.owner = taker;
    ball.lastTouch = other;
    showBanner(world, 'THROW-IN', world.teams[other].name, 0.85, '#eaf2ff');
  } else if (kind === 'corner') {
    const side = ball.x < PITCH.cx ? 'left' : 'right';
    const attacking = side === 'left' ? (world.ball.defendsLeft === 'comets' ? 'wolves' : 'comets') : world.ball.defendsLeft;
    world.stats.corners[attacking]++;
    const cx = side === 'left' ? PITCH.x0 + 6 : PITCH.x1 - 6;
    const cy = ball.y < PITCH.cy ? PITCH.y0 + 6 : PITCH.y1 - 6;
    const squad = (attacking === 'comets' ? world.comets : world.wolves).filter((p) => p.active && (p.role === 'FW' || p.role === 'MF'));
    const taker = nearestPlayer(squad, cx, cy).player;
    taker.x = cx + (side === 'left' ? 12 : -12);
    taker.y = cy + (cy < PITCH.cy ? 12 : -12);
    taker.tx = taker.x; taker.ty = taker.y;
    placeBall(ball, cx, cy);
    ball.owner = taker;
    ball.lastTouch = attacking;
    showBanner(world, 'CORNER', `${world.teams[attacking].name} to swing it in`, 0.95, '#ffd94d');
    crowdSwell(0.3);
  } else {
    // Goal kick: the defending keeper restarts play.
    const side = ball.x < PITCH.cx ? 'left' : 'right';
    const defending = side === 'left' ? world.ball.defendsLeft : (world.ball.defendsLeft === 'comets' ? 'wolves' : 'comets');
    const squad = defending === 'comets' ? world.comets : world.wolves;
    const gk = squad.find((p) => p.role === 'GK' && p.active) ?? squad[0];
    const gx = ownGoalX(world, defending) + attackDirOf(world, defending) * 44;
    gk.x = gx - attackDirOf(world, defending) * 14;
    gk.y = PITCH.cy; gk.tx = gk.x; gk.ty = gk.y;
    placeBall(ball, gx, PITCH.cy);
    ball.owner = gk;
    gk.gkHoldT = 1.0;
    ball.lastTouch = defending;
    showBanner(world, 'GOAL KICK', world.teams[defending].name, 0.85, '#eaf2ff');
  }
  world.restartKind = kind;
  world.state = 'restart';
  world.stateT = 0.55;
  world.charge.active = false;
}

function onGoal(world, side) {
  const scoringTeam = side === 'right' ? world.ball.defendsLeft : (world.ball.defendsLeft === 'comets' ? 'wolves' : 'comets');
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
  const golden = world.phase === 'extra';
  showBanner(world, golden ? 'GOLDEN GOAL!' : 'GOAL!', sub, 2.3, color, true);
  spawnConfetti(world, side === 'right' ? PITCH.x1 - 40 : PITCH.x0 + 40, PITCH.cy, scoringTeam);
  // The replay ghost re-flies the shot's recorded path.
  world.replay = { trail: [...world.ball.trail], t: 0 };
  world.state = 'goal';
  world.stateT = 2.4;
  world.pendingKickoff = scoringTeam === 'comets' ? 'wolves' : 'comets';
  world.pendingFulltime = golden;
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
  // A through ball to a runner bends a touch around the last defender.
  const bend = target.runIntent > 0 ? clamp((target.y - p.y) * 0.35, -90, 90) : 0;
  kickBall(ball, aimX - ball.x, aimY - ball.y, speed, lift, p, bend);
  ball.intendedFor = target;
  ball.shot = false;
  ball.shotBy = null;
  // The offside law is judged now, at the kick, and whistled on the touch.
  ball.offsideArmed = isOffsidePosition(world, target) ? { receiver: target } : null;
  playKick(punt ? 0.7 : 0.38);
}

export function doShoot(world, p, power, aimX, aimY) {
  const ball = world.ball;
  if (ball.owner !== p) return;
  const isHuman = p.controlled;
  const diff = liveDiff(world);
  const spreadBase = isHuman ? power * power * 0.055 : diff.shotErr;
  const carrierSpeed = len(p.vx, p.vy);
  const spread = spreadBase + clamp(carrierSpeed / 4000, 0, 0.05);
  const baseAngle = Math.atan2(aimY - ball.y, aimX - ball.x);
  const angle = baseAngle + (world.rng() - 0.5) * 2 * spread;
  const speed = 545 + power * 475;
  const lift = power < 0.5 ? power * 55 : 28 + (power - 0.5) * 390;
  // Bend: whipping across the ball while moving sideways curls the flight;
  // a charged shot aimed across the goal mouth curls toward the far post.
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  const cross = dir.x * p.vy - dir.y * p.vx;
  let curve = clamp(cross * 0.85, -240, 240) * power;
  if (!isHuman) curve += (world.rng() - 0.5) * 90;
  kickBall(ball, dir.x, dir.y, speed, lift, p, curve);
  ball.shot = true;
  ball.shotBy = p.team;
  ball.intendedFor = null;
  ball.offsideArmed = null;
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
    if (!p.active || p.team === carrier.team || p.lungeT <= 0 || p.lungeResolved) continue;
    // A lunge reaches with the boot: body separation keeps a chaser 23px
    // behind the carrier and the ball rides 15px ahead of him, so the
    // tackle must resolve at boot's length or a tackle from behind could
    // never be judged at all.
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d > 42) continue;
    p.lungeResolved = true;
    const verdict = judgeTackle(world, p, carrier);
    playTackle();
    if (verdict.result === 'won') {
      if (world.rng() < 0.62) {
        ball.owner = p;
        ball.intendedFor = null;
        ball.offsideArmed = null;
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
    } else if (verdict.result === 'foul') {
      const award = awardFoul(world, p, carrier, verdict);
      showBanner(world, award.text, `${world.teams[carrier.team].name} ball`, 1.5, award.kind === 'penalty' ? '#ffd94d' : '#ff9aa5', award.kind === 'penalty');
      ball.owner = world.ball.owner; // referee placed the restart
      return;
    } else {
      p.stumbleT = 0.55;
      p.lungeT = 0;
    }
    return;
  }
  // A defender glued to a sprinting carrier can poke the ball away.
  if (len(carrier.vx, carrier.vy) > 250) {
    const near = nearestPlayer(world.players.filter((q) => q.team !== carrier.team && q.role !== 'GK' && q.active), ball.x, ball.y);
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
  const sorted = [...world.players].filter((p) => p.active)
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  for (const p of sorted) {
    if (p.kickCd > 0 && ball.lastKicker === p) continue;
    if ((p.touchCd ?? 0) > 0) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (p.role === 'GK') {
      const reach = p.team === 'wolves' ? liveDiff(world).gkReach : 30;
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
            ball.curve = 0;
            ball.lastTouch = p.team;
            ball.offsideArmed = null;
            p.diveT = 0.35;
            playSave();
            world.crowdExcitement = Math.max(world.crowdExcitement, 0.55);
          } else {
            ball.owner = p;
            ball.shot = false;
            ball.intendedFor = null;
            ball.offsideArmed = null;
            p.gkHoldT = 0.85;
            p.diveT = 0.3;
            playSave();
          }
        } else {
          ball.owner = p;
          ball.intendedFor = null;
          ball.offsideArmed = null;
          p.gkHoldT = 0.7;
        }
        return;
      }
      continue;
    }
    const radius = ball.intendedFor === p ? 21 : 15.5;
    if (d < radius && ball.z < 17) {
      // The offside whistle blows the moment the armed receiver touches it.
      if (ball.offsideArmed && ball.offsideArmed.receiver === p) {
        const award = awardOffside(world, p);
        showBanner(world, award.text, `${world.teams[p.team === 'comets' ? 'wolves' : 'comets'].name} free kick`, 1.4, '#ff9aa5');
        return;
      }
      const controlLimit = ball.intendedFor === p ? 540 : 365;
      if (speed <= controlLimit) {
        ball.owner = p;
        ball.intendedFor = null;
        ball.shot = false;
        ball.shotBy = null;
        ball.offsideArmed = null;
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
        ball.offsideArmed = null;
        p.touchCd = 0.3;
      }
      return;
    }
  }
}

function aimPoint(world, p) {
  // Mouse aim, or the touch joystick direction projected ahead of the ball.
  const mv = moveVector();
  if ((mv.x !== 0 || mv.y !== 0) && world.touchAim) {
    return { x: p.x + mv.x * 220, y: p.y + mv.y * 220 };
  }
  return { x: mouse.x, y: mouse.y };
}

// One-shot presses fire once per rendered frame, not once per physics
// substep: the latch remembers which frame already consumed the press.
function pressedOnce(world, key, active) {
  if (!active) return false;
  if (world.latch[key] === world.frameId) return false;
  world.latch[key] = world.frameId;
  return true;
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
    const aim = aimPoint(world, p);
    // Face the aim so the dribble and the aim line agree.
    p.facing = Math.atan2(aim.y - p.y, aim.x - p.x);
    world.passTarget = choosePassTarget(p, world, aim.x, aim.y);
  } else {
    world.passTarget = null;
  }

  if (pressedOnce(world, 'q', wasPressed('q'))) manualSwitch(world);
  if (pressedOnce(world, 'b', wasPressed('b'))) {
    const sub = makeSubstitution(world, 'comets');
    if (sub) {
      showBanner(world, 'SUBSTITUTION', `${sub.on.name} on for ${sub.off.name}`, 1.4, '#0fb5a3');
      playWhistle(false);
    }
  }
  if (pressedOnce(world, 't', wasPressed('t'))) world.showStats = !world.showStats;

  const actionPressed = pressedOnce(world, 'x', wasPressed('x')) || pressedOnce(world, 'click', mouse.clicked);
  if (actionPressed) {
    if (hasBall) {
      const target = world.passTarget;
      if (target) doPass(world, p, target);
      else {
        const aim = aimPoint(world, p);
        kickBall(ball, aim.x - ball.x, aim.y - ball.y, 430, 0, p);
        ball.shot = false;
      }
    } else {
      doTackle(world, p);
    }
  }

  if (pressedOnce(world, 'space', wasPressed('space'))) {
    if (hasBall) { world.charge.active = true; world.charge.power = 0.06; }
    else doTackle(world, p);
  }
  if (world.charge.active) {
    if (!hasBall) world.charge.active = false;
    else {
      world.charge.power = clamp(world.charge.power + dt / 0.85, 0, 1);
      if (wasReleased('space')) {
        const aim = aimPoint(world, p);
        doShoot(world, p, Math.max(0.16, world.charge.power), aim.x, aim.y);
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

function updateCamera(world, dt) {
  const cam = world.camera;
  const ball = world.ball;
  // Live play follows the ball; every other state settles to the wide shot
  // so banners, the shootout and menus always frame the whole pitch.
  const live = world.state === 'play';
  const focusX = live ? clamp(ball.x, 420, 860) : 640;
  const focusY = live ? clamp(ball.y, 260, 460) : 360;
  const zoomTarget = live
    ? 1 + clamp(ballSpeed(ball) / 2600, 0, 0.05) + (world.charge.active ? 0.015 : 0)
    : 1;
  const k = clamp(dt * 3.2, 0, 1);
  cam.x += (focusX - cam.x) * k;
  cam.y += (focusY - cam.y) * k;
  cam.zoom += (zoomTarget - cam.zoom) * clamp(dt * 2.2, 0, 1);
}

function endMatch(world) {
  world.state = 'fulltime';
  world.charge.active = false;
  playWhistle(true);
  crowdSwell(0.7);
  if (world.pens) {
    world.winner = world.pens.score.comets > world.pens.score.wolves ? 'comets' : 'wolves';
  } else {
    world.winner = world.score.comets > world.score.wolves ? 'comets'
      : world.score.comets < world.score.wolves ? 'wolves' : 'draw';
  }
  if (world.mode === 'cup') {
    world.cupOutcome = recordCupResult(world, world.winner === 'comets');
  }
}

function startHalfTime(world) {
  world.state = 'halftime';
  world.stateT = 2.4;
  world.charge.active = false;
  playWhistle(true);
  showBanner(world, 'HALF TIME', `${world.teams.comets.short} ${world.score.comets} – ${world.score.wolves} ${world.teams.wolves.short} · teams swap ends`, 2.3, '#ffd94d', true);
  // The CPU freshens its legs for the second half.
  const sub = makeSubstitution(world, 'wolves');
  if (sub) world.halfTimeSub = sub;
}

function beginSecondHalf(world) {
  world.half = 2;
  world.phase = 'second';
  world.ball.defendsLeft = 'wolves';
  for (const p of world.players) {
    if (!p.active) continue;
    p.stamina = clamp(p.stamina + 0.35, 0, 1);
    p.fatigue = clamp(p.fatigue - 0.25, 0, 1);
  }
  setupKickoff(world, 'wolves');
  if (world.halfTimeSub) {
    showBanner(world, 'SECOND HALF', `${world.halfTimeSub.on.name} on for ${world.halfTimeSub.off.name} (${world.teams.wolves.name})`, 1.6, '#eaf2ff');
    world.halfTimeSub = null;
  }
}

function beginExtraTime(world) {
  world.phase = 'extra';
  playWhistle(false);
  showBanner(world, 'EXTRA TIME', 'Golden goal wins it', 2.0, '#ffd94d', true);
  setupKickoff(world, 'comets', true);
}

// ---------------------------------------------------------------------------
// Penalty shootout: best of five, then sudden death. The human shoots with
// mouse aim + charged Space and keeps goal by moving the mouse to the dive
// spot and clicking; the CPU picks corners and dives by difficulty.

export function startShootout(world) {
  world.phase = 'pens';
  world.state = 'pens';
  world.ball.dead = true;
  world.pens = {
    round: 1,
    turn: 'comets',
    score: { comets: 0, wolves: 0 },
    kicks: { comets: [], wolves: [] },
    phase: 'aim',
    t: 0,
    aimY: PITCH.cy,
    diveY: PITCH.cy,
    diveCommitted: false,
    result: null,
    shooter: null,
    keeper: null,
  };
  playWhistle(false);
  showBanner(world, 'PENALTY SHOOTOUT', 'Best of five decides the derby', 2.2, '#ffd94d', true);
  setupShootoutKick(world);
}

function shootoutShooter(world, teamId) {
  const squad = (teamId === 'comets' ? world.comets : world.wolves).filter((p) => p.active && p.role !== 'GK');
  const taken = world.pens.kicks[teamId].length;
  return squad[taken % squad.length];
}

function setupShootoutKick(world) {
  const pens = world.pens;
  const spot = penaltySpot('right');
  const shooter = shootoutShooter(world, pens.turn);
  const defTeam = pens.turn === 'comets' ? 'wolves' : 'comets';
  const keeper = (defTeam === 'comets' ? world.comets : world.wolves).find((p) => p.role === 'GK' && p.active);
  pens.shooter = shooter;
  pens.keeper = keeper;
  pens.phase = 'aim';
  pens.t = 0;
  pens.result = null;
  pens.diveCommitted = false;
  pens.aimY = PITCH.cy;
  pens.diveY = PITCH.cy;
  pens.cpuAimY = null;
  pens.cpuDiveY = null;
  // Stage the scene: shooter on the spot, keeper on the line, the rest
  // watching from the centre circle.
  shooter.x = spot.x - 16; shooter.y = spot.y; shooter.tx = shooter.x; shooter.ty = shooter.y;
  shooter.facing = 0; shooter.vx = 0; shooter.vy = 0;
  keeper.x = PITCH.x1 - 8; keeper.y = PITCH.cy; keeper.tx = keeper.x; keeper.ty = keeper.y;
  keeper.facing = Math.PI; keeper.vx = 0; keeper.vy = 0;
  let slot = 0;
  for (const p of world.players) {
    if (!p.active || p === shooter || p === keeper) continue;
    p.x = PITCH.cx - 60 + (slot % 6) * 24;
    p.y = PITCH.cy - 70 + Math.floor(slot / 6) * 30;
    p.tx = p.x; p.ty = p.y; p.vx = 0; p.vy = 0;
    p.facing = 0;
    slot++;
  }
  placeBall(world.ball, spot.x, spot.y);
  world.ball.owner = null;
  world.ball.lastKicker = shooter;
  world.charge.active = false;
  playShootoutPulse();
}

// Fire the shootout kick toward aimY (pitch px) with power 0..1.
export function shootoutShoot(world, aimY, power) {
  const pens = world.pens;
  if (!pens || pens.phase !== 'aim') return;
  const m = goalMouth('right');
  const clampedAim = clamp(aimY, m.yTop - 26, m.yBot + 26);
  pens.aimY = clampedAim;
  pens.phase = 'flight';
  pens.t = 0;
  const speed = 620 + power * 380;
  const lift = power > 0.86 ? 150 : power * 40;
  const curve = (world.rng() - 0.5) * 60 * power;
  kickBall(world.ball, PITCH.x1 - world.ball.x, clampedAim - world.ball.y, speed, lift, pens.shooter, curve);
  world.ball.dead = true;
  world.ball.shot = true;
  // The CPU keeper commits to a dive as the boot swings.
  if (pens.turn === 'comets') {
    const diff = liveDiff(world);
    const read = world.rng() < 0.45 + (diff.gkReach - 24) * 0.02;
    pens.cpuDiveY = read
      ? clampedAim + (world.rng() - 0.5) * 70
      : PITCH.cy + (world.rng() < 0.5 ? -1 : 1) * (24 + world.rng() * 26);
  }
  playKick(0.6 + power * 0.4);
}

function resolveShootoutKick(world, outcome) {
  const pens = world.pens;
  pens.phase = 'result';
  pens.t = 0;
  pens.result = outcome;
  pens.kicks[pens.turn].push(outcome === 'goal');
  if (outcome === 'goal') {
    pens.score[pens.turn]++;
    world.netRipple.right = 1;
    world.crowdExcitement = 1;
    playGoalHorn();
    showBanner(world, 'SCORED!', `${pens.shooter.name} · ${pens.score.comets}–${pens.score.wolves} on pens`, 1.5, pens.turn === 'comets' ? '#0fb5a3' : '#ff7a86', true);
  } else if (outcome === 'saved') {
    playSave();
    showBanner(world, 'SAVED!', `${pens.keeper.name} keeps it out`, 1.5, '#ffd94d', true);
  } else {
    crowdDip();
    showBanner(world, 'MISSED!', `${pens.shooter.name} puts it wide`, 1.5, '#ff9aa5', true);
  }
}

function shootoutDecided(world) {
  const pens = world.pens;
  const c = pens.score.comets, w = pens.score.wolves;
  const cTaken = pens.kicks.comets.length, wTaken = pens.kicks.wolves.length;
  if (cTaken <= 5 && wTaken <= 5) {
    const cLeft = 5 - cTaken, wLeft = 5 - wTaken;
    if (c > w + wLeft) return 'comets';
    if (w > c + cLeft) return 'wolves';
    if (cTaken === 5 && wTaken === 5 && c !== w) return c > w ? 'comets' : 'wolves';
    return null;
  }
  // Sudden death: decided when both have taken the same number and differ.
  if (cTaken === wTaken && c !== w) return c > w ? 'comets' : 'wolves';
  return null;
}

function stepShootout(world, dt) {
  const pens = world.pens;
  pens.t += dt;
  const m = goalMouth('right');
  const keeper = pens.keeper;

  if (pens.phase === 'aim') {
    if (pens.turn === 'comets') {
      // Human shoots: mouse aims, hold Space (or press and hold the mouse)
      // to charge, release to strike.
      pens.aimY = clamp(mouse.y, m.yTop - 26, m.yBot + 26);
      if (pressedOnce(world, 'pens-space', wasPressed('space')) || pressedOnce(world, 'pens-click', mouse.clicked)) { world.charge.active = true; world.charge.power = 0.06; }
      if (world.charge.active) {
        world.charge.power = clamp(world.charge.power + dt / 0.8, 0, 1);
        if (wasReleased('space') || mouse.releasedClick) {
          shootoutShoot(world, pens.aimY, Math.max(0.2, world.charge.power));
          world.charge.active = false;
          world.charge.power = 0;
        }
      }
    } else {
      // CPU shoots after a breath; the human keeper dives with the mouse.
      pens.diveY = clamp(mouse.y, m.yTop - 10, m.yBot + 10);
      if (mouse.clicked || wasPressed('space')) pens.diveCommitted = true;
      if (pens.t > 1.15) {
        const diff = liveDiff(world);
        const corner = world.rng() < 0.5 ? m.yTop + 10 : m.yBot - 10;
        const aim = corner + (world.rng() - 0.5) * 2 * (14 + diff.shotErr * 60);
        shootoutShoot(world, aim, 0.55 + world.rng() * 0.4);
      }
    }
    // Keeper shuffles on his line while he waits.
    keeper.ty = pens.turn === 'wolves' ? pens.diveY : PITCH.cy + Math.sin(world.time * 3) * 6;
    stepPlayer(keeper, dt, false, false);
    stepPlayer(pens.shooter, dt, false, false);
    return;
  }

  if (pens.phase === 'flight') {
    // Keeper dives at his committed spot.
    const diveTarget = pens.turn === 'comets' ? pens.cpuDiveY : pens.diveY;
    keeper.ty = clamp(diveTarget, m.yTop - 12, m.yBot + 12);
    if (keeper.diveT <= 0) keeper.diveT = 0.4;
    stepPlayer(keeper, dt, true, false);
    stepBall(world.ball, dt);
    const ball = world.ball;
    if (ball.x >= PITCH.x1 - 2) {
      const inMouth = ball.y > m.yTop + 2 && ball.y < m.yBot - 2 && ball.z < 32;
      if (!inMouth) { resolveShootoutKick(world, 'missed'); return; }
      const reach = pens.turn === 'comets' ? liveDiff(world).gkReach + 10 : 34;
      const saved = Math.abs(ball.y - keeper.y) < reach;
      if (saved) {
        ball.vx = -ball.vx * 0.3;
        ball.vy = (ball.y < PITCH.cy ? -1 : 1) * 160;
        resolveShootoutKick(world, 'saved');
      } else {
        ball.x = PITCH.x1 + 14;
        resolveShootoutKick(world, 'goal');
      }
      return;
    }
    if (ballSpeed(ball) < 30 && pens.t > 0.8) resolveShootoutKick(world, 'missed');
    return;
  }

  if (pens.phase === 'result') {
    stepBall(world.ball, dt);
    stepPlayer(keeper, dt, false, false);
    if (pens.t > 1.5) {
      const winner = shootoutDecided(world);
      if (winner) {
        world.ball.dead = false;
        endMatch(world);
        return;
      }
      pens.turn = pens.turn === 'comets' ? 'wolves' : 'comets';
      if (pens.turn === 'comets') pens.round++;
      setupShootoutKick(world);
    }
  }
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
  if (world.offsideFlash) {
    world.offsideFlash.t -= dt;
    if (world.offsideFlash.t <= 0) world.offsideFlash = null;
  }
  if (world.replay) world.replay.t += dt;
  for (const p of world.players) p.touchCd = Math.max(0, (p.touchCd ?? 0) - dt);
  stepParticles(world, dt);
  updateCamera(world, dt);
  world.liveTackleSkill = liveDiff(world).tackleSkill;

  if (world.state === 'title' || world.state === 'fulltime') {
    // Gentle idle: players hold their spots with a soft bob.
    for (const p of world.players) {
      if (!p.active) continue;
      p.runPhase += dt * 1.4;
      stepPlayer(p, dt, false, false);
    }
    separatePlayers(world.players);
    return;
  }

  if (world.state === 'pens') {
    stepShootout(world, dt);
    return;
  }

  if (world.state === 'halftime') {
    world.stateT -= dt;
    for (const p of world.players) {
      if (!p.active) continue;
      p.tx = PITCH.cx + (p.team === 'comets' ? -80 : 80) + (p.index - 3) * 18;
      p.ty = PITCH.cy + 120;
      stepPlayer(p, dt, false, false);
    }
    separatePlayers(world.players);
    if (world.stateT <= 0) beginSecondHalf(world);
    return;
  }

  if (world.state === 'kickoff' || world.state === 'restart') {
    world.stateT -= dt;
    updateAI(world, dt);
    updateControl(world, dt);
    if (world.restartKind === 'penalty' && world.penaltyTaker?.controlled) {
      // The human penalty taker can already charge his kick.
      updateHuman(world, dt);
    }
    for (const p of world.players) {
      if (!p.active) continue;
      stepPlayer(p, dt, false, world.ball.owner === p);
    }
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
      if (!p.active) continue;
      if (scorer && p.team === scorer.team && p !== scorer) {
        p.tx = scorer.x + (p.index - 3) * 16;
        p.ty = scorer.y + 26;
        if (dist(p.x, p.y, scorer.x, scorer.y) < 60) p.celebrateT = Math.max(p.celebrateT, 0.4);
      }
      stepPlayer(p, dt, false, false);
    }
    separatePlayers(world.players);
    stepBall(world.ball, dt);
    if (world.stateT <= 0) {
      world.replay = null;
      if (world.pendingFulltime) { world.pendingFulltime = false; endMatch(world); }
      else setupKickoff(world, world.pendingKickoff);
    }
    return;
  }

  if (world.state !== 'play') return;

  // The clock runs; a live shot gets to finish before the whistle.
  world.clock += dt;
  if (world.ball.owner) world.stats.possession[world.ball.owner.team] += dt;

  // The CPU freshens a tired man late in the second half.
  world.cpuSubT -= dt;
  if (world.cpuSubT <= 0) {
    world.cpuSubT = 6;
    const tired = world.wolves.some((p) => p.active && p.role !== 'GK' && p.fatigue > 0.55);
    if (tired && world.clock > 120) {
      const sub = makeSubstitution(world, 'wolves');
      if (sub) showBanner(world, 'SUBSTITUTION', `${sub.on.name} on for ${sub.off.name} (${world.teams.wolves.name})`, 1.4, '#ff9aa5');
    }
  }

  updateControl(world, dt);
  updateHuman(world, dt);
  updateAI(world, dt);
  // CPU pace scales with the live difficulty.
  const diff = liveDiff(world);
  for (const p of world.players) {
    if (!p.active) continue;
    const speedScale = p.team === 'wolves' ? diff.cpuSpeed : 1;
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
  if (world.state !== 'play') return; // a foul may have whistled play dead
  receiveBall(world);

  const ballLive = world.ball.shot && ballSpeed(world.ball) > 120;
  if (world.phase === 'first' && world.clock >= HALF_LENGTH && !ballLive) {
    world.clock = HALF_LENGTH;
    startHalfTime(world);
  } else if (world.phase === 'second' && world.clock >= MATCH_LENGTH && !ballLive) {
    world.clock = MATCH_LENGTH;
    if (world.score.comets === world.score.wolves) beginExtraTime(world);
    else endMatch(world);
  } else if (world.phase === 'extra' && world.clock >= MATCH_LENGTH + EXTRA_LENGTH && !ballLive) {
    world.clock = MATCH_LENGTH + EXTRA_LENGTH;
    startShootout(world);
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
    world.mode = 'cup';
    world.cup = createCup();
    world.cup.results.push({ round: 'Quarter-final', opponent: 'Ember Wolves', comets: 2, wolves: 1, pens: null, won: true });
    world.cup.round = 1;
    applyCupOpponent(world);
    setupKickoff(world, 'comets', true);
    world.state = 'title';
    world.score = { comets: 0, wolves: 0 };
    world.clock = 0;
    return;
  }
  if (mode === 'play') {
    world.score = { comets: 2, wolves: 1 };
    world.clock = 67;
    world.scorers = [
      { name: 'Theo', team: 'comets', at: 24 },
      { name: 'Silas', team: 'wolves', at: 41 },
      { name: 'Elif', team: 'comets', at: 58 },
    ];
    world.stats.shots = { comets: 6, wolves: 4 };
    world.stats.onTarget = { comets: 3, wolves: 2 };
    world.stats.possession = { comets: 38, wolves: 29 };
    world.stats.fouls = { comets: 2, wolves: 3 };
    world.stats.corners = { comets: 3, wolves: 1 };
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
    theo.stamina = 0.62; theo.fatigue = 0.3;
    place(voss, 1146, 354, Math.PI);
    place(iker, 992, 434, Math.PI + 0.3);
    place(dario, 1012, 298, Math.PI - 0.25);
    place(petra, 876, 248, Math.PI - 0.2);
    place(jonas, 838, 522, Math.PI + 0.2);
    place(marek, 638, 298, Math.PI);
    place(silas, 662, 434, Math.PI);
    dario.runPhase = 2.9; iker.runPhase = 1.7; voss.runPhase = 0.2;
    dario.yellows = 1;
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
    world.camera = { x: 680, y: 360, zoom: 1.0 };
    return;
  }
  if (mode === 'goal') {
    world.score = { comets: 3, wolves: 1 };
    world.clock = 133;
    world.half = 2;
    world.phase = 'second';
    world.ball.defendsLeft = 'wolves';
    world.scorers = [
      { name: 'Theo', team: 'comets', at: 24 },
      { name: 'Silas', team: 'wolves', at: 41 },
      { name: 'Elif', team: 'comets', at: 58 },
      { name: 'Theo', team: 'comets', at: 133 },
    ];
    world.stats.shots = { comets: 8, wolves: 5 };
    world.stats.onTarget = { comets: 4, wolves: 2 };
    world.stats.possession = { comets: 74, wolves: 59 };
    world.stats.fouls = { comets: 3, wolves: 5 };
    world.stats.corners = { comets: 4, wolves: 2 };
    const [bram, kaito, milo, sana, rurik, elif, theo] = world.comets;
    const [voss, iker, dario, petra, jonas, marek, silas] = world.wolves;
    // Second half: the Comets attack the left goal.
    place(bram, 1110, 350, Math.PI);
    place(kaito, 720, 270, Math.PI);
    place(milo, 695, 460, Math.PI);
    place(sana, 400, 300, Math.PI + 0.3);
    place(rurik, 375, 450, Math.PI + 0.5);
    place(elif, 270, 400, Math.PI + 0.7);
    place(theo, 202, 296, Math.PI + 0.5);
    theo.celebrateT = 2;
    elif.celebrateT = 1.4;
    sana.celebrateT = 1;
    place(voss, 128, 408, 0.4);
    voss.diveT = 0.3;
    place(iker, 275, 455, 0);
    place(dario, 256, 330, 0);
    place(petra, 375, 240, 0);
    place(jonas, 420, 515, 0);
    place(marek, 620, 310, 0);
    place(silas, 600, 440, 0);
    placeBall(world.ball, PITCH.x0 - 15, 378);
    world.ball.owner = null;
    world.ball.lastKicker = theo;
    for (const p of world.players) p.controlled = false;
    theo.controlled = true;
    world.controlled = theo;
    theo.stamina = 0.58;
    // A bending flight path for the replay ghost.
    world.ball.trail = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      world.ball.trail.push({
        x: 330 - t * 235,
        y: 300 + t * 78 + Math.sin(t * Math.PI) * -34,
        z: Math.sin(t * Math.PI) * 22,
      });
    }
    world.replay = { trail: [...world.ball.trail], t: 0.55 };
    world.netRipple.left = 0.8;
    world.crowdExcitement = 1;
    spawnConfetti(world, PITCH.x0 + 60, PITCH.cy, 'comets');
    for (let i = 0; i < 26; i++) stepParticles(world, 1 / 60);
    showBanner(world, 'GOAL!', 'Theo · 2:13', 2.3, '#0fb5a3', true);
    world.banner.t = 1.9;
    world.state = 'goal';
    world.stateT = 2;
    return;
  }
  if (mode === 'end') {
    world.mode = 'cup';
    world.cup = createCup();
    world.cup.results.push({ round: 'Quarter-final', opponent: 'Ember Wolves', comets: 2, wolves: 1, pens: null, won: true });
    world.cup.results.push({ round: 'Semi-final', opponent: 'Granite Rovers', comets: 3, wolves: 1, pens: null, won: true });
    world.cup.round = 2;
    world.cupOutcome = 'advance';
    world.score = { comets: 3, wolves: 1 };
    world.clock = MATCH_LENGTH;
    world.half = 2;
    world.phase = 'second';
    world.winner = 'comets';
    world.scorers = [
      { name: 'Theo', team: 'comets', at: 24 },
      { name: 'Silas', team: 'wolves', at: 41 },
      { name: 'Elif', team: 'comets', at: 58 },
      { name: 'Theo', team: 'comets', at: 133 },
    ];
    world.stats.shots = { comets: 9, wolves: 6 };
    world.stats.onTarget = { comets: 5, wolves: 3 };
    world.stats.possession = { comets: 101, wolves: 79 };
    world.stats.fouls = { comets: 4, wolves: 6 };
    world.stats.cards = { comets: 1, wolves: 2 };
    world.stats.corners = { comets: 4, wolves: 2 };
    world.stats.offsides = { comets: 1, wolves: 2 };
    world.stats.subs = { comets: 2, wolves: 2 };
    setupKickoff(world, 'comets', true);
    world.state = 'fulltime';
    placeBall(world.ball, PITCH.cx + 30, PITCH.cy + 18);
    world.ball.owner = null;
  }
}
