// Match simulation: two halves, stoppage time, golden-goal extra time,
// penalty shootouts, set pieces, cards, stamina and substitutions.
import { PITCH, FORMATIONS, ROLES, DIFFICULTY, TACTICS, COMMENTARY, clamp, dist, makeRng, FIRST_NAMES, LAST_NAMES } from './config.js';
import { anchorFor, nearestPlayers, decideCarrierAI, keeperTarget, keeperSaveChance, supportRun } from './ai.js';
import { isOffside, judgeTackle, applyCard, sendOff, setPieceSpot, wallPositions, inBox } from './rules.js';

let uid = 1;
export function buildTeam(def, idx, formation, dir, rng) {
  const shape = FORMATIONS[formation];
  const players = shape.map((home, i) => ({
    id: uid++, x: home[0] * dir, y: home[1], vx: 0, vy: 0, home: { x: home[0], y: home[1] },
    role: ROLES[i], number: i + 1, name: `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`,
    stamina: 1, yellows: 0, sentOff: false, tackleCd: 0, decideCd: rng() * 0.4, team: null, kickAnim: 0,
  }));
  const team = { def, idx, dir, formation, players, score: 0, subsLeft: 3, stats: { shots: 0, onTarget: 0, fouls: 0, corners: 0, possession: 0 } };
  players.forEach((p) => { p.team = team; });
  return team;
}

export function createMatch(opts) {
  const rng = makeRng(opts.seed || 12345);
  const diff = DIFFICULTY[opts.difficulty || 'pro'];
  const human = buildTeam(opts.home, 0, opts.formation || '4-4-2', 1, rng);
  const cpu = buildTeam(opts.away, 1, opts.awayFormation || '4-3-3', -1, rng);
  const s = {
    opts, rng, diff, tactic: TACTICS[opts.tactic || 'balanced'],
    teams: [human, cpu], humanIdx: 0,
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, curve: 0, passTarget: null, offsideFlag: false },
    phase: 'kickoff', phaseT: 0, half: 1, clock: 0, stoppage: 0, inStoppage: false,
    halfReal: (opts.matchMinutes || 4) * 30, // real seconds per half
    controlled: human.players[9], charge: 0, charging: false,
    commentary: [], banner: '', bannerT: 0, hint: '', hintT: 0, coachT: 0,
    setpiece: null, shootout: null, replay: null, history: [], histT: 0,
    momentum: 0, momWindow: [], advantage: null, ended: false, winner: null,
    cup: opts.cup || null, goldenGoal: false, events: [], crowdHeat: 0.3, rain: opts.weather === 'rain',
  };
  resetKickoff(s, 0);
  say(s, pick(s, COMMENTARY.kickoff));
  s.hint = 'WASD move · J pass · K through ball · hold L to shoot'; s.hintT = 8;
  return s;
}

function pick(s, arr) { return arr[Math.floor(s.rng() * arr.length)]; }
export function say(s, text) { s.commentary.unshift({ text, t: s.clock }); s.commentary = s.commentary.slice(0, 5); }
export function banner(s, text, dur = 2.2) { s.banner = text; s.bannerT = dur; }

export function resetKickoff(s, kickTeamIdx) {
  for (const t of s.teams) for (const p of t.players) {
    if (p.sentOff) { p.x = 0; p.y = PITCH.h / 2 + 8; continue; }
    const a = anchorFor(p, { x: 0, y: 0 }, s.tactic, false);
    p.x = a.x; p.y = a.y; p.vx = 0; p.vy = 0;
  }
  const kt = s.teams[kickTeamIdx];
  const taker = kt.players.filter((p) => !p.sentOff && p.role === 'FW')[0] || kt.players[9];
  taker.x = -kt.dir * 0.6; taker.y = 0;
  s.ball.x = 0; s.ball.y = 0; s.ball.z = 0; s.ball.vx = 0; s.ball.vy = 0; s.ball.vz = 0;
  s.ball.owner = taker; s.ball.lastTouch = kt; s.ball.passTarget = null;
  s.phase = 'kickoff'; s.phaseT = 1.4;
  if (kickTeamIdx === s.humanIdx) s.controlled = taker;
}

function controlledPick(s) {
  const human = s.teams[s.humanIdx];
  if (s.ball.owner && s.ball.owner.team === human) { s.controlled = s.ball.owner; return; }
  const cands = human.players.filter((p) => !p.sentOff && p.role !== 'GK');
  cands.sort((a, b) => dist(a.x, a.y, s.ball.x, s.ball.y) - dist(b.x, b.y, s.ball.x, s.ball.y));
  if (!s.controlled || s.controlled.sentOff || dist(s.controlled.x, s.controlled.y, s.ball.x, s.ball.y) > dist(cands[0].x, cands[0].y, s.ball.x, s.ball.y) + 6) s.controlled = cands[0];
}

function movePlayer(s, p, tx, ty, speedMul, dt) {
  const staminaF = 0.62 + p.stamina * 0.38;
  const maxSpeed = 7.6 * speedMul * staminaF * (p.role === 'FW' ? 1.06 : p.role === 'DF' ? 0.96 : 1);
  const dx = tx - p.x, dy = ty - p.y; const d = Math.hypot(dx, dy);
  if (d < 0.05) { p.vx *= 0.7; p.vy *= 0.7; return; }
  const sp = Math.min(maxSpeed, d / Math.max(dt, 0.001));
  p.vx = (dx / d) * sp; p.vy = (dy / d) * sp;
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.x = clamp(p.x, -PITCH.w / 2 - 2, PITCH.w / 2 + 2); p.y = clamp(p.y, -PITCH.h / 2 - 2, PITCH.h / 2 + 2);
  if (sp > 6) p.stamina = clamp(p.stamina - dt * 0.006, 0.15, 1);
}

function kickBall(s, p, tx, ty, speed, lift = 0, curve = 0) {
  const dx = tx - s.ball.x, dy = ty - s.ball.y; const d = Math.hypot(dx, dy) || 1;
  s.ball.vx = (dx / d) * speed; s.ball.vy = (dy / d) * speed; s.ball.vz = lift;
  s.ball.curve = curve; s.ball.owner = null; s.ball.lastTouch = p.team; p.kickAnim = 0.25;
  s.events.push({ type: 'kick', power: clamp(speed / 30, 0.1, 1) });
}

function passTo(s, p, target, through) {
  const dir = p.team.dir;
  const lead = through ? 6.5 : 1.2;
  const tx = target.x + dir * lead + target.vx * 0.25, ty = target.y + target.vy * 0.25;
  const d = dist(p.x, p.y, tx, ty);
  const defTeam = s.teams[1 - p.team.idx];
  s.ball.offsideFlag = isOffside(target, defTeam, dir, s.ball.x);
  s.ball.passTarget = target;
  kickBall(s, p, tx, ty, clamp(d * 1.9, 9, 26), d > 22 ? 2.2 : 0.4);
  if (through) say(s, 'Threaded through the gap!');
}

function shoot(s, p, aimY, power, curve) {
  const dir = p.team.dir; const goalX = dir * PITCH.w / 2;
  const tx = goalX + dir * 1.5, ty = clamp(aimY, -PITCH.goalW / 2 - 1.5, PITCH.goalW / 2 + 1.5);
  const d = dist(p.x, p.y, tx, ty);
  kickBall(s, p, tx, ty, 17 + power * 17, power > 0.55 ? (power - 0.4) * 7 : 1.2, curve);
  p.team.stats.shots++; s.ball.shotBy = p; s.ball.shotTeam = p.team;
  say(s, d > 24 ? 'He lets fly from distance!' : 'The shot is away!');
}

function headerBall(s, p, aimY) {
  const dir = p.team.dir;
  kickBall(s, p, dir * PITCH.w / 2, clamp(aimY, -3, 3), 15, 1.5);
  p.team.stats.shots++; s.ball.shotBy = p; s.ball.shotTeam = p.team;
  say(s, 'A towering header!');
}

function startSetPiece(s, kind, team, spot, extra = {}) {
  s.phase = 'setpiece'; s.phaseT = 0;
  s.setpiece = { kind, team, spot, t: 0, ...extra };
  s.ball.x = spot.x; s.ball.y = spot.y; s.ball.z = 0; s.ball.vx = 0; s.ball.vy = 0; s.ball.vz = 0; s.ball.owner = null;
  const taker = team.players.filter((p) => !p.sentOff && p.role !== 'GK').sort((a, b) => dist(a.x, a.y, spot.x, spot.y) - dist(b.x, b.y, spot.x, spot.y))[0];
  s.setpiece.taker = taker;
  if (kind === 'freekick') {
    const defs = s.teams[1 - team.idx].players.filter((p) => !p.sentOff && p.role === 'DF').slice(0, 3);
    s.setpiece.wall = defs.map((d, i) => ({ p: d, at: wallPositions(spot, team.dir * PITCH.w / 2)[i] }));
  }
  if (kind === 'penalty') {
    const gk = s.teams[1 - team.idx].players[0];
    s.setpiece.keeper = gk; s.setpiece.aimY = 0; s.setpiece.dive = 0;
    banner(s, 'PENALTY!', 1.8);
  }
  if (team.idx === s.humanIdx && taker) s.controlled = taker;
}

function resolveSetPiece(s, input) {
  const sp = s.setpiece; if (!sp) return;
  sp.t += 1 / 60;
  const taker = sp.taker;
  if (taker) movePlayer(s, taker, sp.spot.x - sp.team.dir * 1.2, sp.spot.y, 0.8, 1 / 60);
  if (sp.wall) for (const w of sp.wall) movePlayer(s, w.p, w.at.x, w.at.y, 0.9, 1 / 60);
  const humanTurn = sp.team.idx === s.humanIdx;
  const ready = sp.t > 1.1;
  if (sp.kind === 'penalty') {
    const gk = sp.keeper; if (gk) movePlayer(s, gk, -sp.team.dir * (PITCH.w / 2 - 0.4), 0, 1, 1 / 60);
    if (humanTurn && input) sp.aimY = clamp(sp.aimY + input.axis().y * 0.09, -3.4, 3.4);
    if (ready && ((humanTurn && input && input.shootHeld) || (!humanTurn && sp.t > 2.2) || sp.t > 6)) {
      sp.dive = (s.rng() * 2 - 1) * 3.2;
      const aim = humanTurn ? sp.aimY : (s.rng() * 2 - 1) * 3.1;
      s.ball.owner = taker; shoot(s, taker, aim, 0.85, 0);
      s.ball.penaltyDive = sp.dive; s.phase = 'play'; s.setpiece = null;
    }
    return;
  }
  if (!ready) return;
  const auto = !humanTurn ? sp.t > 2.0 : sp.t > 5;
  const act = humanTurn && input && (input.pass || input.through || input.shootHeld);
  if (auto || act) {
    s.ball.owner = taker;
    if (sp.kind === 'corner') { kickBall(s, taker, sp.team.dir * (PITCH.w / 2 - 8), (s.rng() * 2 - 1) * 5, 19, 5.5, sp.team.dir * 1.4); say(s, 'The corner swings in!'); }
    else if (sp.kind === 'goalkick') { const fw = sp.team.players.filter((p) => !p.sentOff && p.role === 'FW')[0]; if (fw) passTo(s, taker, fw, false); }
    else if (sp.kind === 'throwin') { const m = sp.team.players.filter((p) => !p.sentOff && p !== taker).sort((a, b) => dist(a.x, a.y, sp.spot.x, sp.spot.y) - dist(b.x, b.y, sp.spot.x, sp.spot.y))[0]; if (m) passTo(s, taker, m, false); }
    else if (sp.kind === 'freekick') {
      const dGoal = dist(sp.spot.x, sp.spot.y, sp.team.dir * PITCH.w / 2, 0);
      if (dGoal < 30 && (act || s.rng() < 0.6)) shoot(s, taker, (s.rng() * 2 - 1) * 2.8, 0.8, 2.2);
      else { const m = sp.team.players.filter((p) => !p.sentOff && p.role === 'FW')[0]; if (m) passTo(s, taker, m, true); }
    }
    s.phase = 'play'; s.setpiece = null;
  }
}

function onGoal(s, scoringTeam) {
  scoringTeam.score++;
  s.crowdHeat = 1;
  s.events.push({ type: 'goal' });
  say(s, pick(s, COMMENTARY.goal));
  const scorer = s.ball.shotBy;
  banner(s, `GOAL! ${scoringTeam.def.short} ${s.teams[0].score}–${s.teams[1].score}`, 3);
  if (scorer) say(s, `${scorer.name} scores for ${scoringTeam.def.name}!`);
  s.phase = 'goal'; s.phaseT = 3.2;
  s.replay = { frames: s.history.slice(-70), i: 0, active: false };
  if (s.goldenGoal) { endMatch(s, scoringTeam); }
}

function endMatch(s, winner) {
  s.ended = true; s.winner = winner; s.phase = 'ended';
  s.events.push({ type: 'whistle', long: true });
  banner(s, winner ? `${winner.def.name} win ${s.teams[0].score}–${s.teams[1].score}!` : 'Full time — honours even', 4);
}

function ballOutOfPlay(s) {
  const b = s.ball, hw = PITCH.w / 2, hh = PITCH.h / 2;
  if (Math.abs(b.y) > hh + 0.3 && Math.abs(b.x) <= hw) {
    const team = s.teams[1 - (b.lastTouch ? b.lastTouch.idx : 0)];
    say(s, 'Out for a throw-in.');
    startSetPiece(s, 'throwin', team, setPieceSpot('throwin', b, team));
    return true;
  }
  if (Math.abs(b.x) > hw + 0.3) {
    const defendingIdx = b.x > 0 ? (s.teams[0].dir > 0 ? 1 : 0) : (s.teams[0].dir > 0 ? 0 : 1);
    const defTeam = s.teams[defendingIdx], attTeam = s.teams[1 - defendingIdx];
    const lastByDefender = b.lastTouch === defTeam;
    if (lastByDefender) { attTeam.stats.corners++; say(s, 'Deflected behind — corner kick.'); startSetPiece(s, 'corner', attTeam, setPieceSpot('corner', b, attTeam)); }
    else { say(s, pick(s, COMMENTARY.miss)); startSetPiece(s, 'goalkick', defTeam, setPieceSpot('goalkick', b, defTeam)); }
    s.ball.shotBy = null;
    return true;
  }
  return false;
}

function stepBall(s, dt) {
  const b = s.ball;
  if (b.owner) {
    const o = b.owner;
    b.x = o.x + o.team.dir * 0.55; b.y = o.y; b.z = 0; b.vx = o.vx; b.vy = o.vy;
    return;
  }
  b.x += b.vx * dt; b.y += b.vy * dt;
  b.vy += b.curve * dt * 2.2; b.curve *= (1 - dt * 0.6);
  if (b.z > 0 || b.vz > 0) { b.z += b.vz * dt; b.vz -= 22 * dt; if (b.z < 0) { b.z = 0; b.vz = Math.abs(b.vz) > 3 ? -b.vz * 0.35 : 0; } }
  const fric = b.z > 0.1 ? 0.995 : 0.985;
  b.vx *= Math.pow(fric, dt * 60); b.vy *= Math.pow(fric, dt * 60);
  const hw = PITCH.w / 2;
  // goal-line crossing
  if (Math.abs(b.x) >= hw) {
    const scoring = b.x > 0 ? s.teams.find((t) => t.dir > 0) : s.teams.find((t) => t.dir < 0);
    if (Math.abs(b.y) < PITCH.goalW / 2 && b.z < 2.44) { onGoal(s, scoring); return; }
    if (Math.abs(Math.abs(b.y) - PITCH.goalW / 2) < 0.22 && b.z < 2.6) { b.vx = -b.vx * 0.55; b.x = Math.sign(b.x) * (hw - 0.3); s.events.push({ type: 'post' }); say(s, 'Off the woodwork!'); return; }
  }
  // keeper interaction
  for (const t of s.teams) {
    const gk = t.players[0]; if (gk.sentOff) continue;
    const goalX = -t.dir * hw;
    if (Math.abs(b.x - goalX) < 14 && Math.sign(b.vx) === -t.dir && b.z < 2.3) {
      const reach = b.penaltyDive !== undefined ? Math.abs(b.y - b.penaltyDive) < 1.1 : dist(gk.x, gk.y, b.x, b.y) < 2.4;
      if (reach && s.rng() < keeperSaveChance(gk, b, t.idx === s.humanIdx ? { keeper: 0.8 } : s.diff)) {
        b.vx = t.dir * (6 + s.rng() * 6); b.vy = (s.rng() * 2 - 1) * 9; b.z = 0.4; b.vz = 2;
        b.lastTouch = t; if (b.shotTeam) b.shotTeam.stats.onTarget++;
        s.events.push({ type: 'save' }); say(s, pick(s, COMMENTARY.save)); s.crowdHeat = Math.min(1, s.crowdHeat + 0.35);
        b.penaltyDive = undefined; b.shotBy = null;
        return;
      }
    }
  }
  // reception / interception
  const speed = Math.hypot(b.vx, b.vy);
  for (const t of s.teams) for (const p of t.players) {
    if (p.sentOff || p.role === 'GK') continue;
    const d = dist(p.x, p.y, b.x, b.y);
    const canHead = b.z > 1.1 && b.z < 2.4;
    const trapRadius = b.passTarget === p ? 1.6 : 1.1;
    const trapSpeed = b.passTarget === p ? 24 : 17;
    if (d < trapRadius && b.z < 1.1 && speed < trapSpeed) {
      if (b.passTarget === p && b.offsideFlag) {
        s.events.push({ type: 'whistle' }); say(s, pick(s, COMMENTARY.offside));
        banner(s, 'OFFSIDE', 1.6);
        const def = s.teams[1 - t.idx];
        startSetPiece(s, 'freekick', def, { x: clamp(p.x, -50, 50), y: p.y });
        return;
      }
      b.owner = p; b.passTarget = null; b.offsideFlag = false; b.shotBy = null;
      if (t.idx === s.humanIdx) s.controlled = p;
      return;
    }
    if (canHead && d < 1.2 && p.team.idx !== s.humanIdx && s.rng() < 0.5) { headerBall(s, p, (s.rng() * 2 - 1) * 2.5); return; }
  }
  if (ballOutOfPlay(s)) return;
}

function tryTackle(s, tackler) {
  const b = s.ball;
  if (!b.owner || b.owner.team === tackler.team || tackler.tackleCd > 0) return;
  const d = dist(tackler.x, tackler.y, b.owner.x, b.owner.y);
  if (d > 2.0) return;
  tackler.tackleCd = 1.1;
  const verdict = judgeTackle(tackler, b.owner, b, s.rng);
  const winChance = 0.55 + (tackler.team.idx === s.humanIdx ? 0.05 : s.diff.aiReact * 0.15);
  if (verdict.foul) {
    tackler.team.stats.fouls++;
    s.events.push({ type: 'whistle' }); say(s, pick(s, COMMENTARY.foul));
    const inDefBox = inBox(b.x, b.y, -tackler.team.dir);
    if (verdict.card === 'red') { sendOff(tackler); banner(s, `RED CARD — ${tackler.name}`, 2.4); s.events.push({ type: 'card' }); say(s, 'He is off! Down to ten men.'); }
    else if (verdict.card === 'yellow') { const r = applyCard(tackler); s.events.push({ type: 'card' }); banner(s, r === 'second-yellow' ? `SECOND YELLOW — ${tackler.name} OFF` : `YELLOW CARD — ${tackler.name}`, 2); }
    const att = b.owner.team;
    if (inDefBox) startSetPiece(s, 'penalty', att, setPieceSpot('penalty', b, att));
    else if (s.rng() < 0.25 && att.players.some((p) => dist(p.x, p.y, b.x, b.y) < 6)) { s.advantage = { t: 2.5, team: att }; say(s, 'Advantage played!'); }
    else startSetPiece(s, 'freekick', att, setPieceSpot('freekick', b, att));
    return;
  }
  if (s.rng() < winChance) {
    b.owner = tackler; b.lastTouch = tackler.team;
    if (tackler.team.idx === s.humanIdx) s.controlled = tackler;
    say(s, 'Won back cleanly!');
  } else {
    b.vx = tackler.team.dir * 3; b.vy = (s.rng() * 2 - 1) * 4; b.owner = null;
  }
}

function autoSubs(s, team) {
  if (team.subsLeft <= 0 || s.phase !== 'play') return;
  const tired = team.players.filter((p) => !p.sentOff && p.role !== 'GK').sort((a, b) => a.stamina - b.stamina)[0];
  if (tired && tired.stamina < 0.32) {
    tired.stamina = 1; tired.yellows = 0; team.subsLeft--;
    say(s, `Substitution for ${team.def.name}: fresh legs on.`);
    banner(s, `SUB — ${team.def.short} (${team.subsLeft} left)`, 1.6);
  }
}

function stepAI(s, dt) {
  const cpu = s.teams[1 - s.humanIdx], human = s.teams[s.humanIdx];
  const chasing = cpu.score < human.score && s.clock > 60;
  const pressers = nearestPlayers(cpu, s.ball, s.diff.press > 0.8 ? 2 : 1);
  for (const p of cpu.players) {
    if (p.sentOff) continue;
    p.tackleCd = Math.max(0, p.tackleCd - dt); p.decideCd -= dt; p.kickAnim = Math.max(0, p.kickAnim - dt);
    if (p.role === 'GK') { const t = keeperTarget(p, s.ball, s); movePlayer(s, p, t.x, t.y, 0.95, dt); continue; }
    if (s.ball.owner === p) {
      if (p.decideCd <= 0) {
        p.decideCd = 0.35 + s.rng() * 0.4 / s.diff.aiReact;
        const act = decideCarrierAI(p, s, s.diff, s.rng);
        if (act.type === 'shoot') shoot(s, p, act.aimY + (s.rng() * 2 - 1) * s.diff.aiError * 14, act.power, (s.rng() * 2 - 1) * 1.5);
        else if (act.type === 'pass' || act.type === 'through') passTo(s, p, act.target, act.type === 'through');
        else movePlayer(s, p, act.tx, act.ty, s.diff.aiSpeed, dt);
      } else movePlayer(s, p, p.x + cpu.dir * 6, p.y * 0.8, s.diff.aiSpeed * 0.9, dt);
      continue;
    }
    if (s.ball.owner && s.ball.owner.team === human && pressers.includes(p)) {
      movePlayer(s, p, s.ball.owner.x, s.ball.owner.y, s.diff.aiSpeed * 1.02, dt);
      tryTackle(s, p);
      continue;
    }
    if (!s.ball.owner && nearestPlayers(cpu, s.ball, 1)[0] === p) { movePlayer(s, p, s.ball.x, s.ball.y, s.diff.aiSpeed, dt); continue; }
    const a = s.ball.owner && s.ball.owner.team === cpu ? supportRun(p, s.ball) : anchorFor(p, s.ball, s.tactic, chasing);
    movePlayer(s, p, a.x, a.y, s.diff.aiSpeed * 0.82, dt);
  }
  // human teammates: shape + support, keeper follows play
  for (const p of human.players) {
    if (p.sentOff || p === s.controlled || s.ball.owner === p) continue;
    p.kickAnim = Math.max(0, p.kickAnim - dt);
    if (p.role === 'GK') { const t = keeperTarget(p, s.ball, s); movePlayer(s, p, t.x, t.y, 0.9, dt); continue; }
    const a = s.ball.owner && s.ball.owner.team === human ? supportRun(p, s.ball) : anchorFor(p, s.ball, s.tactic, human.score < cpu.score && s.clock > 60);
    movePlayer(s, p, a.x, a.y, 0.85, dt);
  }
}

function stepHuman(s, input, dt) {
  const p = s.controlled; if (!p || p.sentOff) { controlledPick(s); return; }
  const ax = input.axis();
  const sprinting = input.sprint && p.stamina > 0.2;
  const speed = sprinting ? 1.28 : 0.95;
  if (ax.x || ax.y) movePlayer(s, p, p.x + ax.x * 10, p.y + ax.y * 10, speed, dt);
  else { p.vx *= 0.75; p.vy *= 0.75; }
  if (sprinting) p.stamina = clamp(p.stamina - dt * 0.02, 0.15, 1);
  if (input.switchPlayer) {
    const cands = s.teams[s.humanIdx].players.filter((q) => !q.sentOff && q.role !== 'GK' && q !== p)
      .sort((a, b) => dist(a.x, a.y, s.ball.x, s.ball.y) - dist(b.x, b.y, s.ball.x, s.ball.y));
    if (cands[0]) s.controlled = cands[0];
  }
  const hasBall = s.ball.owner === p;
  if (hasBall) {
    const mates = p.team.players.filter((q) => q !== p && !q.sentOff && q.role !== 'GK');
    const aimDir = (ax.x || ax.y) ? ax : { x: p.team.dir, y: 0 };
    const pickMate = () => mates.map((m) => {
      const dx = m.x - p.x, dy = m.y - p.y; const d = Math.hypot(dx, dy) || 1;
      return { m, score: (dx / d) * aimDir.x + (dy / d) * aimDir.y - d * 0.008 };
    }).sort((a, b) => b.score - a.score)[0]?.m;
    if (input.pass) { const m = pickMate(); if (m) passTo(s, p, m, false); }
    else if (input.through) { const m = pickMate(); if (m) passTo(s, p, m, true); }
    else if (input.shootHeld) {
      s.charging = true; s.charge = clamp(s.charge + dt * 1.6, 0, 1);
    } else if (s.charging) {
      const aimY = clamp(s.ball.y * 0.4 + (s.aimWorldY ?? 0) * 0.35, -4.2, 4.2);
      const curve = clamp((s.aimWorldY ?? 0) * 0.25, -3, 3);
      shoot(s, p, aimY, 0.35 + s.charge * 0.65, curve);
      s.charging = false; s.charge = 0;
    }
    if (s.ball.z > 1.1 && input.pass) headerBall(s, p, 0);
  } else {
    s.charging = false; s.charge = 0;
    if (input.tackle) tryTackle(s, p);
  }
  if (input.hit('t')) autoSubs(s, s.teams[s.humanIdx]);
}

function advanceClock(s, dt) {
  const rate = 45 / s.halfReal; // game-minutes per real second
  s.clock += dt * rate;
  const halfEnd = s.half === 1 ? 45 : s.goldenGoal ? 120 : 90;
  if (!s.inStoppage && s.clock >= halfEnd) { s.inStoppage = true; s.stoppage = 1 + Math.floor(s.rng() * 4); say(s, `${s.stoppage} minutes of added time.`); }
  if (s.inStoppage && s.clock >= halfEnd + s.stoppage) {
    s.events.push({ type: 'whistle', long: s.half === 2 });
    if (s.half === 1) {
      s.half = 2; s.inStoppage = false; s.clock = 45;
      for (const t of s.teams) { t.dir *= -1; }
      banner(s, 'HALF TIME — teams switch ends', 3);
      say(s, 'Half time. The teams change ends.');
      resetKickoff(s, 1);
      s.phase = 'halftime'; s.phaseT = 2.6;
    } else if (s.teams[0].score === s.teams[1].score && s.opts.knockout) {
      if (!s.goldenGoal) { s.goldenGoal = true; s.inStoppage = false; s.clock = 90; banner(s, 'EXTRA TIME — GOLDEN GOAL', 3); say(s, 'Golden goal extra time!'); resetKickoff(s, 0); }
      else startShootout(s);
    } else {
      endMatch(s, s.teams[0].score === s.teams[1].score ? null : (s.teams[0].score > s.teams[1].score ? s.teams[0] : s.teams[1]));
    }
  }
  if (s.clock > 80 && s.teams[0].score !== s.teams[1].score && s.rng() < dt * 0.05) say(s, pick(s, COMMENTARY.late));
}

export function startShootout(s) {
  s.phase = 'shootout';
  s.shootout = { round: 0, turn: 0, kicks: [[], []], t: 0, aimY: 0, dive: 0, state: 'aim', result: '' };
  banner(s, 'PENALTY SHOOTOUT', 3);
  say(s, pick(s, COMMENTARY.shootout));
  s.events.push({ type: 'whistle' });
}

function stepShootout(s, input, dt) {
  const so = s.shootout; so.t += dt;
  const team = s.teams[so.turn];
  const taker = team.players.filter((p) => !p.sentOff && p.role !== 'GK')[so.round % 5] || team.players[9];
  const gk = s.teams[1 - so.turn].players[0];
  s.ball.x = team.dir * (PITCH.w / 2 - PITCH.spot); s.ball.y = 0; s.ball.z = 0;
  taker.x = s.ball.x - team.dir * 1.4; taker.y = 0.6;
  gk.x = team.dir * (PITCH.w / 2 - 0.4); gk.y = so.state === 'flight' ? so.dive * clamp(so.t * 3, 0, 1) : 0;
  if (so.state === 'aim') {
    if (so.turn === s.humanIdx && input) so.aimY = clamp(so.aimY + input.axis().y * dt * 7, -3.4, 3.4);
    const go = so.turn === s.humanIdx ? (input && input.shootHeld) || so.t > 6 : so.t > 1.6;
    if (go) {
      so.dive = (s.rng() * 2 - 1) * 3.3;
      so.shotY = so.turn === s.humanIdx ? so.aimY : (s.rng() * 2 - 1) * 3.2;
      so.state = 'flight'; so.t = 0;
      s.events.push({ type: 'kick', power: 0.8 });
    }
  } else if (so.state === 'flight') {
    const k = clamp(so.t * 3.2, 0, 1);
    s.ball.x += team.dir * dt * 26; s.ball.y = so.shotY * k; s.ball.z = Math.sin(k * Math.PI) * 0.8;
    if (so.t > 0.42) {
      const scored = Math.abs(so.shotY) < PITCH.goalW / 2 && Math.abs(so.shotY - so.dive) > 1.15;
      so.kicks[so.turn].push(scored);
      so.result = scored ? 'GOAL!' : 'SAVED / MISSED!';
      if (scored) { s.events.push({ type: 'goal' }); s.crowdHeat = 1; }
      so.state = 'pause'; so.t = 0;
      const a = so.kicks[0].filter(Boolean).length, b = so.kicks[1].filter(Boolean).length;
      const takenA = so.kicks[0].length, takenB = so.kicks[1].length;
      let decided = false;
      if (takenA <= 5 && takenB <= 5) {
        if (a > b + (5 - takenB)) decided = true;
        if (b > a + (5 - takenA)) decided = true;
        if (takenA === 5 && takenB === 5 && a !== b) decided = true;
      } else if (takenA === takenB && a !== b) decided = true;
      if (decided) { endMatch(s, a > b ? s.teams[0] : s.teams[1]); banner(s, `${s.winner.def.name} win the shootout ${a}–${b}!`, 5); }
    }
  } else if (so.t > 1.5) {
    so.turn = 1 - so.turn; if (so.turn === 0) so.round++;
    so.state = 'aim'; so.t = 0; so.aimY = 0; so.result = '';
  }
}

export function stepMatch(s, input, dt) {
  s.bannerT = Math.max(0, s.bannerT - dt);
  s.hintT = Math.max(0, s.hintT - dt);
  s.crowdHeat = clamp(s.crowdHeat - dt * 0.08, 0.25, 1);
  s.coachT += dt;
  if (s.coachT > 12 && s.coachT < 12.1 && s.phase === 'play') { s.hint = 'Coach: switch play with K through balls — shape the move, do not chase it.'; s.hintT = 6; }
  if (s.coachT > 30 && s.coachT < 30.1 && s.phase === 'play') { s.hint = 'Coach: hold L to charge, aim with the mouse to bend it. Q switches player.'; s.hintT = 6; }
  if (s.phase === 'ended') return;
  if (s.phase === 'shootout') { stepShootout(s, input, dt); return; }
  if (s.phase === 'goal') {
    s.phaseT -= dt;
    for (const t of s.teams) for (const p of t.players) { if (!p.sentOff) movePlayer(s, p, p.x + (t.score > 0 && p.team === s.ball.shotTeam ? 0 : 0), p.y, 0.4, dt); }
    if (s.replay && s.phaseT < 1.6 && !s.replay.active) s.replay.active = true;
    if (input && input.confirm && s.replay?.active) s.phaseT = Math.min(s.phaseT, 0.1);
    if (s.phaseT <= 0 && !s.ended) { s.replay = null; resetKickoff(s, s.ball.shotTeam ? 1 - s.ball.shotTeam.idx : 0); }
    return;
  }
  if (s.phase === 'halftime') { s.phaseT -= dt; if (s.phaseT <= 0) { s.phase = 'kickoff'; s.phaseT = 1.2; } return; }
  if (s.phase === 'kickoff') {
    s.phaseT -= dt;
    if (s.phaseT <= 0) {
      s.phase = 'play';
      const owner = s.ball.owner;
      if (owner && owner.team.idx !== s.humanIdx) { const m = owner.team.players[6]; passTo(s, owner, m, false); }
      else if (owner) { const m = owner.team.players[6]; passTo(s, owner, m, false); }
      s.events.push({ type: 'whistle' });
    }
    return;
  }
  if (s.phase === 'setpiece') { resolveSetPiece(s, input); stepBallIdle(s); return; }
  // play
  controlledPick(s);
  stepHuman(s, input, dt);
  stepAI(s, dt);
  stepBall(s, dt);
  if (s.phase !== 'play') return;
  if (s.advantage) { s.advantage.t -= dt; if (s.advantage.t <= 0) s.advantage = null; }
  const possTeam = s.ball.owner ? s.ball.owner.team : s.ball.lastTouch;
  if (possTeam) possTeam.stats.possession += dt;
  s.momWindow.push({ t: s.clock, v: clamp(s.ball.x / (PITCH.w / 2), -1, 1) * (possTeam ? (possTeam.idx === 0 ? 1 : -1) * 0.4 + 0.6 : 0) });
  s.momWindow = s.momWindow.filter((m) => s.clock - m.t < 8);
  s.momentum = s.momWindow.reduce((a, m) => a + m.v, 0) / Math.max(1, s.momWindow.length);
  s.histT += dt;
  if (s.histT > 0.05) { s.histT = 0; s.history.push(snapshot(s)); if (s.history.length > 160) s.history.shift(); }
  if (s.rng() < dt * 0.02) autoSubs(s, s.teams[1 - s.humanIdx]);
  advanceClock(s, dt);
}

function stepBallIdle(s) { /* ball rests at the spot during set pieces */ }

export function snapshot(s) {
  return {
    ball: { x: s.ball.x, y: s.ball.y, z: s.ball.z },
    players: s.teams.flatMap((t) => t.players.map((p) => ({ x: p.x, y: p.y, team: t.idx, num: p.number, sentOff: p.sentOff }))),
  };
}

export function clockLabel(s) {
  const halfEnd = s.half === 1 ? 45 : s.goldenGoal ? 120 : 90;
  if (s.inStoppage) return `${halfEnd}+${Math.max(1, Math.floor(s.clock - halfEnd) + 1)}'`;
  return `${Math.floor(s.clock)}'`;
}
