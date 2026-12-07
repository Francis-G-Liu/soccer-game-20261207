// referee.js — Verdant Derby's laws of the game: fouls judged on tackles,
// yellow and red cards, free kicks and penalties, the offside whistle, and
// substitutions. The match engine calls in; this layer decides and sets the
// restart up so the flow of a real match is always one whistle away.

import { PITCH, inPenaltyBox, penaltySpot } from './pitch.js';
import { attackDirOf } from './players.js';
import { defendSide, offsideLineX } from './ai.js';
import { clamp, dist } from './rng.js';
import { playWhistle, playCard, crowdDip } from './audio.js';

// Judge a lunge that reached the carrier: clean win, foul, or missed man.
// From behind and late lunges are fouls; a foul in the box is a penalty.
export function judgeTackle(world, tackler, carrier) {
  const fromFront = Math.cos(Math.atan2(tackler.y - carrier.y, tackler.x - carrier.x) - carrier.facing) > 0.1;
  const skill = tackler.controlled ? 0.82 : world.liveTackleSkill ?? 0.65;
  let winChance = skill + (fromFront ? 0.1 : -0.16);
  const carrierSpeed = Math.hypot(carrier.vx, carrier.vy);
  if (carrierSpeed > 240) winChance += 0.08; // a sprinting carrier is easier to rob
  const roll = world.rng();
  if (roll < winChance) return { result: 'won' };
  // Beaten: mostly a stumble, sometimes the referee's whistle.
  const foulChance = fromFront ? 0.18 : 0.52;
  if (world.rng() < foulChance) return { result: 'foul', fromBehind: !fromFront };
  return { result: 'missed' };
}

// Book a player: yellow, and a second yellow (or a reckless lunge) is red.
// A sent-off man leaves his team a player short for the rest of the match.
export function bookPlayer(world, p, reckless) {
  p.yellows++;
  world.stats.cards[p.team]++;
  const red = p.yellows >= 2 || reckless;
  playCard(red);
  if (red) {
    p.sentOff = true;
    p.active = false;
    p.controlled = false;
    if (world.controlled === p) world.controlled = null;
    return 'red';
  }
  return 'yellow';
}

// Set up the restart after a foul: penalty spot if the foul was in the box
// the tackler defends, otherwise a free kick where it happened.
export function awardFoul(world, tackler, carrier, verdict) {
  const foulTeam = tackler.team;
  const winTeam = carrier.team;
  world.stats.fouls[foulTeam]++;
  playWhistle(false);
  crowdDip();
  const card = bookPlayer(world, tackler, verdict.fromBehind && world.rng() < 0.35);
  const side = defendSide(world, foulTeam);
  const inBox = inPenaltyBox(side, carrier.x, carrier.y);
  const cardText = card === 'red' ? ` · RED CARD ${tackler.name}` : ` · ${tackler.name} booked`;
  if (inBox) {
    setupPenalty(world, winTeam, carrier);
    return { kind: 'penalty', card, text: `PENALTY${cardText}` };
  }
  setupFreeKick(world, winTeam, carrier.x, carrier.y);
  return { kind: 'freekick', card, text: `FREE KICK${cardText}` };
}

function placeTaker(world, teamId, x, y) {
  const squad = (teamId === 'comets' ? world.comets : world.wolves).filter((p) => p.active && p.role !== 'GK');
  let best = null, bestD = Infinity;
  for (const p of squad) {
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (!best) return null;
  const dir = attackDirOf(world, teamId);
  best.x = x - dir * 14;
  best.y = y;
  best.tx = best.x; best.ty = best.y;
  best.vx = 0; best.vy = 0;
  best.facing = Math.atan2(PITCH.cy - y, (dir > 0 ? PITCH.x1 : PITCH.x0) - x);
  return best;
}

// A direct free kick: ball placed, taker over it, defenders shuffled back.
export function setupFreeKick(world, teamId, x, y) {
  const ball = world.ball;
  const fx = clamp(x, PITCH.x0 + 16, PITCH.x1 - 16);
  const fy = clamp(y, PITCH.y0 + 14, PITCH.y1 - 14);
  ball.x = fx; ball.y = fy; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.shot = false; ball.intendedFor = null; ball.offsideArmed = null;
  const taker = placeTaker(world, teamId, fx, fy);
  ball.owner = taker;
  ball.lastTouch = teamId;
  ball.lastKicker = taker;
  // Push nearby defenders back to a respectful distance.
  for (const p of world.players) {
    if (!p.active || p.team === teamId) continue;
    const d = dist(p.x, p.y, fx, fy);
    if (d < 66 && d > 0.01) {
      const push = (66 - d) / d;
      p.x += (p.x - fx) * push;
      p.y += (p.y - fy) * push;
      p.tx = p.x; p.ty = p.y;
    }
  }
  world.restartKind = 'freekick';
  world.state = 'restart';
  world.stateT = 0.9;
  world.charge.active = false;
}

// A penalty kick in open play: taker on the spot, keeper on the line,
// everyone else outside the box. The taker shoots with the normal controls.
export function setupPenalty(world, teamId, fouledPlayer) {
  const side = teamId === 'comets'
    ? (attackDirOf(world, 'comets') > 0 ? 'right' : 'left')
    : (attackDirOf(world, 'wolves') > 0 ? 'right' : 'left');
  const spot = penaltySpot(side);
  const ball = world.ball;
  ball.x = spot.x; ball.y = spot.y; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.shot = false; ball.intendedFor = null; ball.offsideArmed = null;
  const taker = fouledPlayer && fouledPlayer.active ? fouledPlayer : placeTaker(world, teamId, spot.x, spot.y);
  const dir = attackDirOf(world, teamId);
  taker.x = spot.x - dir * 16;
  taker.y = spot.y;
  taker.tx = taker.x; taker.ty = taker.y;
  taker.facing = dir > 0 ? 0 : Math.PI;
  ball.owner = taker;
  ball.lastTouch = teamId;
  // Keeper on his line, the rest on the edge of the box.
  const defTeam = teamId === 'comets' ? 'wolves' : 'comets';
  const defs = (defTeam === 'comets' ? world.comets : world.wolves).filter((p) => p.active);
  const gk = defs.find((p) => p.role === 'GK');
  if (gk) {
    gk.x = (side === 'left' ? PITCH.x0 : PITCH.x1) + (side === 'left' ? 8 : -8);
    gk.y = PITCH.cy; gk.tx = gk.x; gk.ty = gk.y;
  }
  defs.filter((p) => p.role !== 'GK').forEach((p, i) => {
    p.x = spot.x - dir * 62;
    p.y = PITCH.cy - 90 + i * 36;
    p.tx = p.x; p.ty = p.y;
  });
  world.restartKind = 'penalty';
  world.penaltyTaker = taker;
  world.state = 'restart';
  world.stateT = 1.1;
  world.charge.active = false;
}

// The offside whistle: the receiver was beyond the line when the ball was
// played. Indirect free kick to the defence where he touched it.
export function awardOffside(world, receiver) {
  playWhistle(false);
  crowdDip();
  world.stats.offsides[receiver.team]++;
  const lineX = offsideLineX(world, receiver.team);
  world.offsideFlash = { x: lineX, t: 1.6 };
  const defTeam = receiver.team === 'comets' ? 'wolves' : 'comets';
  setupFreeKick(world, defTeam, receiver.x, receiver.y);
  world.restartKind = 'offside';
  return { kind: 'offside', text: `OFFSIDE · ${receiver.name}` };
}

// Bring on a substitute: the fresh man takes the tired man's place, role
// anchor and shirt slot, with full legs. Returns the pair, or null.
export function makeSubstitution(world, teamId) {
  const bench = teamId === 'comets' ? world.benchComets : world.benchWolves;
  const squad = teamId === 'comets' ? world.comets : world.wolves;
  const fresh = bench.find((p) => !p.usedSub);
  if (!fresh) return null;
  // The most fatigued outfield man comes off (never the carrier mid-dribble
  // for the human's team unless he is clearly spent).
  const candidates = squad.filter((p) => p.active && p.role !== 'GK');
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.fatigue - a.fatigue);
  const off = candidates[0];
  fresh.usedSub = true;
  fresh.active = true;
  fresh.index = off.index;
  fresh.role = off.role;
  fresh.x = off.x; fresh.y = off.y; fresh.tx = off.x; fresh.ty = off.y;
  fresh.vx = 0; fresh.vy = 0;
  fresh.stamina = 1; fresh.fatigue = 0;
  fresh.facing = off.facing;
  off.active = false;
  off.controlled = false;
  // Swap the fresh man into the squad list the match engine iterates.
  const squadIdx = squad.indexOf(off);
  squad[squadIdx] = fresh;
  const allIdx = world.players.indexOf(off);
  if (allIdx >= 0) world.players[allIdx] = fresh;
  if (world.ball.owner === off) world.ball.owner = fresh;
  if (world.controlled === off) { fresh.controlled = true; world.controlled = fresh; }
  world.stats.subs[teamId]++;
  return { on: fresh, off };
}
