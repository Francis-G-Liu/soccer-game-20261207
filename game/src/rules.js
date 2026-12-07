// Rules: passes, shots, tackles, fouls and cards, offside, set pieces, goals and period flow.
import { PITCH, TIMING, DIFFICULTY } from "./config.js";
import { onPitchPlayers, allOnPitch, goalX, ownGoalX, resetKickoff, subsLeft, accrueAddedTime, spawnGoalConfetti } from "./state.js";
import { kickBall, dist, ballSpeed } from "./physics.js";
import { sfx } from "./audio.js";

export function nearestPlayer(match, team, x, y, exclude) {
  let best = null, bd = 1e9;
  for (const p of onPitchPlayers(match, team)) {
    if (p === exclude) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function openness(match, p) {
  let md = 1e9;
  for (const o of onPitchPlayers(match, 1 - p.team)) md = Math.min(md, dist(p.x, p.y, o.x, o.y));
  return md;
}

// Momentum is a simple pressure meter: shots and goals push it toward the
// attacking side, possession and territory drift it between events.
export function pushMomentum(match, team, amount) {
  const sign = team === 0 ? 1 : -1;
  match.momentum = Math.max(-1, Math.min(1, (match.momentum || 0) + sign * amount));
  return match.momentum;
}

export function shotAimPoint(match, shooter, aimY) {
  // Where a shot from here is headed, shared by the shooter and the aim arrow.
  const gx = goalX(match, shooter.team);
  const cy = PITCH.height / 2;
  const side = shooter.y < cy ? 1 : -1;
  let ty = cy + side * PITCH.goalHalf * 0.72 + (aimY || 0) * 2.2;
  ty = Math.max(cy - PITCH.goalHalf - 1.6, Math.min(cy + PITCH.goalHalf + 1.6, ty));
  return { x: gx, y: ty };
}

function offsideLineX(match, attackingTeam) {
  const dir = match.attackDir[attackingTeam];
  const defenders = onPitchPlayers(match, 1 - attackingTeam)
    .map((p) => (dir > 0 ? p.x : PITCH.width - p.x))
    .sort((a, b) => b - a);
  // Second-last defender (the goalkeeper usually counts as one).
  return defenders.length > 1 ? defenders[1] : defenders[0] || 0;
}

export function choosePassTarget(match, passer, aimX, aimY, through) {
  const dir = match.attackDir[passer.team];
  let best = null, bestScore = -1e9;
  for (const mate of onPitchPlayers(match, passer.team)) {
    if (mate === passer) continue;
    const dx = mate.x - passer.x, dy = mate.y - passer.y;
    const d = Math.hypot(dx, dy);
    if (d < 3) continue;
    const forward = (dx * dir) / d;
    const aimDot = (aimX || aimY) ? (dx * aimX + dy * aimY) / (d * (Math.hypot(aimX, aimY) || 1)) : 0;
    const open = Math.min(12, openness(match, mate));
    let score = forward * 3.2 + aimDot * 3.4 + open * 0.22 - d * 0.03;
    if (mate.role === "GK") score -= 3.5;
    if (through) score += forward * 2.4 + (mate.role === "ST" || mate.role === "LM" || mate.role === "RM" ? 1.2 : 0);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

export function doPass(match, passer, aimX, aimY, through) {
  const target = choosePassTarget(match, passer, aimX, aimY, through);
  if (!target) return false;
  const dir = match.attackDir[passer.team];
  let tx = target.x, ty = target.y;
  if (through) {
    // Play it into the space the runner is attacking.
    tx += dir * 7 + target.vx * 0.5;
    ty += target.vy * 0.5;
    tx = Math.max(2, Math.min(PITCH.width - 2, tx));
    ty = Math.max(2, Math.min(PITCH.height - 2, ty));
  } else {
    tx += target.vx * 0.35; ty += target.vy * 0.35;
  }
  const d = dist(passer.x, passer.y, tx, ty);
  const power = Math.min(0.9, 0.25 + d / 45);
  recordPassForOffside(match, passer, target);
  kickBall(match, passer, tx - passer.x, ty - passer.y, power, through ? 0.05 : 0.12, 0);
  match.ball.intended = target;
  match.passFlash = { x: tx, y: ty, t: 0, through: !!through };
  match.stats[passer.team].passes++;
  sfx.pass();
  return true;
}

function recordPassForOffside(match, passer, receiver) {
  const dir = match.attackDir[passer.team];
  const line = offsideLineX(match, passer.team);
  const ballProg = dir > 0 ? match.ball.x : PITCH.width - match.ball.x;
  const offsideSet = new Set();
  for (const mate of onPitchPlayers(match, passer.team)) {
    if (mate === passer) continue;
    const prog = dir > 0 ? mate.x : PITCH.width - mate.x;
    if (prog > PITCH.width / 2 && prog > line + 0.4 && prog > ballProg + 0.4) offsideSet.add(mate);
  }
  match.lastPass = { team: passer.team, offsideSet, time: match.time };
}

export function checkOffsideTouch(match, player) {
  const lp = match.lastPass;
  if (!lp) return false;
  if (player.team !== lp.team) { match.lastPass = null; return false; }
  if (lp.offsideSet.has(player)) {
    match.lastPass = null;
    return true;
  }
  match.lastPass = null;
  return false;
}

export function doShoot(match, shooter, power, curl, aimY) {
  const gx = goalX(match, shooter.team);
  const dir = match.attackDir[shooter.team];
  // Aim at the far corner, shifted by the player's aim input.
  const ty = shotAimPoint(match, shooter, aimY).y;
  const d = dist(shooter.x, shooter.y, gx, ty);
  const lift = power > 0.55 ? (power - 0.5) * 0.9 : 0.08;
  kickBall(match, shooter, gx + dir * 1.5 - shooter.x, ty - shooter.y, 0.35 + power * 0.65, lift, curl || 0);
  match.ball.shotBy = shooter;
  match.ball.shotTeam = shooter.team;
  match.stats[shooter.team].shots++;
  pushMomentum(match, shooter.team, 0.3);
  sfx.kick(power);
  return d;
}

export function tryTackle(match, tackler, slide) {
  const carrier = match.ball.owner;
  if (!carrier || carrier.team === tackler.team) return "none";
  if (tackler.tackleCooldown > 0) return "none";
  tackler.tackleCooldown = slide ? 1.1 : 0.7;
  const d = dist(tackler.x, tackler.y, carrier.x, carrier.y);
  const range = slide ? 2.6 : 1.9;
  if (d > range) {
    if (slide) { tackler.stumble = 0.7; tackler.x += tackler.vx * 0.15; tackler.y += tackler.vy * 0.15; }
    return "miss";
  }
  const dir = match.attackDir[carrier.team];
  const fromBehind = (tackler.x - carrier.x) * dir < -0.4;
  const carrierSpeed = Math.hypot(carrier.vx, carrier.vy);
  let winP = slide ? 0.58 : 0.46;
  winP += (1 - carrier.stamina) * 0.12 - carrierSpeed * 0.015;
  if (fromBehind) winP -= 0.14;
  const roll = match.rng();
  match.stats[tackler.team].tackles++;
  if (roll < winP) {
    // Clean win: ball spills loose or straight to the tackler.
    carrier.stumble = 0.45;
    match.ball.owner = null;
    match.ball.lastTouch = tackler.team;
    match.ball.vx = (tackler.x - carrier.x) * 2 + tackler.vx * 0.4;
    match.ball.vy = (tackler.y - carrier.y) * 2 + tackler.vy * 0.4;
    match.ball.curve = 0;
    match.lastPass = null;
    sfx.tackle();
    return "won";
  }
  // Mistimed: foul risk rises for slides and challenges from behind.
  let foulP = slide ? 0.62 : 0.3;
  if (fromBehind) foulP += 0.22;
  if (match.rng() < foulP) {
    awardFoul(match, tackler, carrier, slide, fromBehind);
    return "foul";
  }
  carrier.stumble = 0.25;
  sfx.tackle();
  return "beaten";
}

export function awardFoul(match, offender, victim, slide, fromBehind) {
  const team = victim.team;
  match.stats[offender.team].fouls++;
  sfx.whistle(1);
  // Cards: reckless slides draw yellows; a slide from behind can be a straight red.
  let card = null;
  if (slide && fromBehind && match.rng() < 0.3) card = "red";
  else if ((slide && match.rng() < 0.5) || (fromBehind && match.rng() < 0.35)) card = "yellow";
  if (card === "yellow") {
    offender.yellows++;
    if (offender.yellows >= 2) card = "red";
  }
  if (card === "red") {
    offender.sentOff = true;
    offender.onPitch = false;
    sfx.card();
    showBanner(match, "RED CARD", offender.name + " is sent off");
  } else if (card === "yellow") {
    sfx.card();
    showBanner(match, "Yellow card", offender.name + " — " + (slide ? "reckless slide" : "late challenge"));
  } else {
    showBanner(match, "Free kick", "Foul by " + offender.name);
  }
  match.ball.owner = null;
  match.ball.vx = 0; match.ball.vy = 0;
  // Penalty if the foul is inside the offender's box.
  const ogx = ownGoalX(match, offender.team);
  const inBox = Math.abs(victim.x - ogx) < PITCH.boxW && Math.abs(victim.y - PITCH.height / 2) < PITCH.boxH / 2;
  if (inBox) {
    startPenalty(match, team);
  } else {
    startSetpiece(match, "freekick", team, victim.x, victim.y);
  }
}

export function showBanner(match, title, sub) {
  match.banner = { title, sub: sub || "", t: 0 };
}

export function startSetpiece(match, kind, team, x, y) {
  match.phase = "setpiece";
  match.phaseT = 0;
  match.ball.x = Math.max(1, Math.min(PITCH.width - 1, x));
  match.ball.y = Math.max(1, Math.min(PITCH.height - 1, y));
  match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0; match.ball.vz = 0; match.ball.owner = null;
  match.ball.lastTouch = team;
  match.lastPass = null;
  const taker = kind === "goalkick"
    ? onPitchPlayers(match, team).find((p) => p.role === "GK")
    : nearestPlayer(match, team, match.ball.x, match.ball.y, null);
  match.setpiece = { kind, team, taker, ready: false };
  accrueAddedTime(match, kind === "corner" ? 0.9 : 0.6);
  if (kind === "corner") match.stats[team].corners++;
  if (kind === "offside") showBanner(match, "OFFSIDE", "Free kick to the defence");
}

export function startPenalty(match, team) {
  match.phase = "penalty";
  match.phaseT = 0;
  const gx = goalX(match, team);
  const dir = match.attackDir[team];
  match.ball.x = gx - dir * PITCH.spot;
  match.ball.y = PITCH.height / 2;
  match.ball.vx = 0; match.ball.vy = 0; match.ball.owner = null;
  const shooter = nearestPlayer(match, team, match.ball.x, match.ball.y, null);
  const gk = onPitchPlayers(match, 1 - team).find((p) => p.role === "GK");
  match.setpiece = { kind: "penalty", team, taker: shooter, gk, aimed: false };
  accrueAddedTime(match, 1.2);
  showBanner(match, "PENALTY", "Foul in the box");
  sfx.whistle(1);
}

export function executeSetpiece(match, aimX, aimY, shootPower, curl) {
  const sp = match.setpiece;
  if (!sp || !sp.taker) return;
  const taker = sp.taker;
  taker.x = match.ball.x - match.attackDir[sp.team] * 0.8;
  taker.y = match.ball.y;
  match.ball.owner = taker;
  match.phase = "play";
  match.setpiece = null;
  if (sp.kind === "corner") {
    const gx = goalX(match, sp.team);
    const dir = match.attackDir[sp.team];
    kickBall(match, taker, gx - dir * 10 - taker.x, PITCH.height / 2 - taker.y, 0.55, 0.85, dir * 0.5);
    sfx.kick(0.5);
  } else if (sp.kind === "goalkick") {
    const dir = match.attackDir[sp.team];
    kickBall(match, taker, dir * 40, (match.rng() - 0.5) * 22, 0.8, 0.9, 0);
    sfx.kick(0.7);
  } else if (sp.kind === "freekick" && shootPower !== null && shootPower !== undefined) {
    doShoot(match, taker, shootPower, curl, aimY);
  } else {
    doPass(match, taker, aimX, aimY, false);
  }
}

export function onGoal(match, scoringTeam) {
  match.score[scoringTeam]++;
  match.stats[scoringTeam].onTarget++;
  const scorer = match.ball.shotBy;
  match.scorer = scorer;
  accrueAddedTime(match, 2.2);
  pushMomentum(match, scoringTeam, 0.45);
  spawnGoalConfetti(match, scoringTeam);
  sfx.goal();
  sfx.whistle(1);
  showBanner(match, "GOAL!", (scorer ? scorer.name + " scores" : "It is in") + " — " + match.score[0] + " : " + match.score[1]);
  match.phase = "goal";
  match.phaseT = 0;
  match.ball.owner = null;
  match.ball.vx *= 0.2; match.ball.vy *= 0.2;
  if (match.golden) {
    match.winner = scoringTeam;
  }
}

export function onOutOfBounds(match, ev) {
  const last = match.ball.lastTouch;
  const cy = PITCH.height / 2;
  if (ev.type === "out-touchline") {
    const team = 1 - last;
    startSetpiece(match, "throwin", team, match.ball.x, ev.side === 0 ? 1.2 : PITCH.height - 1.2);
    showBanner(match, "Throw-in", "");
    return;
  }
  // Goal line: corner if the defending team touched last, else goal kick.
  const defendingTeam = match.attackDir[0] > 0 ? (ev.side === 1 ? 1 : 0) : (ev.side === 1 ? 0 : 1);
  if (last === defendingTeam) {
    const cx = ev.side === 1 ? PITCH.width - 1.2 : 1.2;
    const cyy = match.ball.y < cy ? 1.2 : PITCH.height - 1.2;
    startSetpiece(match, "corner", 1 - defendingTeam, cx, cyy);
    showBanner(match, "Corner", "");
  } else {
    const gx = ev.side === 1 ? PITCH.width - PITCH.sixW : PITCH.sixW;
    startSetpiece(match, "goalkick", defendingTeam, gx, cy);
    showBanner(match, "Goal kick", "");
  }
}

export function endPeriod(match) {
  sfx.whistle(2);
  if (match.half === 1 && !match.golden) {
    match.phase = "halftime";
    match.phaseT = 0;
    showBanner(match, "HALF TIME", match.score[0] + " : " + match.score[1] + " — teams switch ends");
    return;
  }
  if (match.score[0] !== match.score[1]) {
    finishMatch(match, match.score[0] > match.score[1] ? 0 : 1);
    return;
  }
  if (!match.golden) {
    match.golden = true;
    match.clock = 0;
    match.addedReal = 0;
    match.periodLength = TIMING.goldenSeconds;
    showBanner(match, "GOLDEN GOAL", "Next goal wins — or penalties");
    resetKickoff(match, 1);
    return;
  }
  startShootout(match);
}

export function startSecondHalf(match) {
  match.half = 2;
  match.clock = 0;
  match.addedReal = 0;
  match.periodLength = TIMING.halfSeconds;
  match.attackDir = [-match.attackDir[0], -match.attackDir[1]];
  for (const t of [0, 1]) for (const p of match.teams[t].players) p.stamina = Math.min(1, p.stamina + 0.25);
  resetKickoff(match, 1);
  showBanner(match, "2nd Half", "Teams have switched ends");
}

export function startShootout(match) {
  match.phase = "pens";
  match.phaseT = 0;
  match.pens = { round: 0, turn: 0, state: "aim", t: 0, aim: { x: 0, y: 0 }, result: "" };
  showBanner(match, "PENALTY SHOOTOUT", "Five kicks each");
  sfx.whistle(1);
}

export function finishMatch(match, winner) {
  match.winner = winner;
  match.phase = "fulltime";
  match.phaseT = 0;
  match.ended = true;
  sfx.whistle(3);
}

export function applySubstitution(match, team, outPlayer, inPlayer) {
  if (subsLeft(match, team) <= 0) return false;
  inPlayer.onPitch = true;
  inPlayer.x = outPlayer.x; inPlayer.y = outPlayer.y;
  inPlayer.home = outPlayer.home;
  inPlayer.role = outPlayer.role;
  inPlayer.stamina = 1;
  outPlayer.onPitch = false;
  const t = match.teams[team];
  t.bench = t.bench.filter((p) => p !== inPlayer);
  t.bench.push(outPlayer);
  t.players = t.players.filter((p) => p !== inPlayer);
  if (!t.players.includes(inPlayer)) t.players.push(inPlayer);
  t.subsUsed++;
  if (match.ball.owner === outPlayer) match.ball.owner = inPlayer;
  if (match.active === outPlayer) match.active = inPlayer;
  return true;
}

export function tryGainPossession(match, player) {
  const b = match.ball;
  if (b.owner || player.kickCooldown > 0 || player.stumble > 0.3) return false;
  const d = dist(player.x, player.y, b.x, b.y);
  const reach = player.role === "GK" ? 2.1 : (b.intended === player ? 1.9 : 1.55);
  if (d > reach) return false;
  const sp = ballSpeed(b);
  const isShot = b.shotTeam !== undefined && b.shotTeam !== player.team && sp > 13;
  if (player.role === "GK" && isShot) {
    // Goalkeeper save: parry or catch depending on pace and placement. The
    // computer keeper's reach grows with difficulty; yours stays honest.
    const gx = ownGoalX(match, player.team);
    const tToGoal = Math.abs(gx - b.x) / Math.max(4, Math.abs(b.vx));
    const predY = b.y + b.vy * tToGoal;
    const reachScale = player.team === match.humanTeam ? 1 : DIFFICULTY[match.difficulty].gkReach;
    const reachY = (2.2 + player.stamina) * reachScale;
    if (Math.abs(predY - player.y) < reachY && b.z < 2.4) {
      player.diveT = 0.6;
      player.diveDir = Math.sign(predY - player.y) || 1;
      match.crowdExcitement = Math.max(match.crowdExcitement || 0, 0.7);
      sfx.save();
      if (sp < 19 || match.rng() < 0.45) {
        b.owner = player; b.vx = 0; b.vy = 0; b.shotTeam = undefined;
        match.stats[b.shotBy ? b.shotBy.team : 1 - player.team].onTarget++;
      } else {
        b.vx = -b.vx * 0.25 + (match.rng() - 0.5) * 6;
        b.vy = (predY - player.y) * 3 + (match.rng() - 0.5) * 6;
        b.shotTeam = undefined;
        match.stats[1 - player.team].onTarget++;
      }
      b.lastTouch = player.team;
      match.lastPass = null;
      return true;
    }
    return false;
  }
  if (sp > 17 && b.z > 1.2) return false; // too hot and high to control
  if (checkOffsideTouch(match, player)) {
    sfx.whistle(1);
    startSetpiece(match, "offside", 1 - player.team, player.x, player.y);
    return true;
  }
  b.owner = player;
  b.vx = 0; b.vy = 0; b.shotTeam = undefined; b.shotBy = undefined;
  b.lastTouch = player.team;
  b.intended = null;
  return true;
}
