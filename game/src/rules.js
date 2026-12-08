// Laws of the game: clock and periods, goals, fouls and cards, offside,
// advantage, and every restart from throw-in to penalty shootout.

import { MATCH, PITCH, clamp } from "./config.js";
import { giveBall, kickPass, releaseBall } from "./physics.js";
import { banner, goalX, keeperOf, nearestOutfield, placeForKickoff, recordEvent, say, swapSides, teamPlayers } from "./state.js";

export function advanceClock(match, dt, audio, onFullTime) {
  if (match.phase !== "play" && match.phase !== "restart") return;
  const gameRate = (MATCH.halfGameMinutes * 60) / match.halfSeconds;
  const prevMinutes = match.gameMinutes;
  match.gameMinutes += (dt * gameRate) / 60;
  if (!match.stoppageRolled) {
    const periodEnd = match.period === 1 ? 45 : match.period === 2 ? 90 : 100;
    if (match.gameMinutes > periodEnd - 1) {
      match.stoppage = match.rng.int(1, MATCH.stoppageCap);
      match.stoppageRolled = true;
    }
  }
  const endMinute = match.period === 1 ? 45 + match.stoppage : match.period === 2 ? 90 + match.stoppage : 100;
  if (match.gameMinutes >= endMinute) {
    if (match.period === 1) {
      endHalf(match, audio);
    } else if (match.period === 2) {
      if (match.score[0] === match.score[1] && match.cup) {
        startExtraTime(match, audio);
      } else {
        finishMatch(match, audio, onFullTime);
      }
    } else {
      if (match.score[0] === match.score[1]) startShootout(match, audio);
      else finishMatch(match, audio, onFullTime);
    }
  }
  if (Math.floor(prevMinutes) !== Math.floor(match.gameMinutes) && match.gameMinutes > 89 && match.period === 2) {
    say(match, "Into the closing minutes. Every touch matters now.", 4);
  }
}

function endHalf(match, audio) {
  if (audio) audio.whistle(2);
  swapSides(match);
  match.period = 2;
  match.gameMinutes = 45;
  match.stoppage = 0;
  match.stoppageRolled = false;
  banner(match, "HALF TIME", 3);
  say(match, "Half time. The teams switch ends for the second half.", 5);
  recordEvent(match, "Half time " + match.score[0] + "-" + match.score[1]);
  placeForKickoff(match, 1 - match.kickoffTeam);
  match.restartTimer = 2.2;
}

function startExtraTime(match, audio) {
  if (audio) audio.whistle(2);
  match.period = 3;
  match.gameMinutes = 90;
  match.stoppage = 0;
  match.stoppageRolled = true;
  banner(match, "EXTRA TIME - GOLDEN GOAL", 3.2);
  say(match, "Level at full time. Golden goal extra time: next goal wins.", 6);
  placeForKickoff(match, match.rng.int(0, 1));
  match.restartTimer = 2.2;
}

export function finishMatch(match, audio, onFullTime) {
  if (audio) audio.whistle(3);
  match.phase = "fulltime";
  const shootoutWinner = match.shootout && match.shootout.done ? match.winner : null;
  match.winner = shootoutWinner !== null ? shootoutWinner : match.score[0] > match.score[1] ? 0 : match.score[1] > match.score[0] ? 1 : null;
  match.endReason = match.winner === null ? "Honours even at full time." : "Full time.";
  banner(match, "FULL TIME", 4);
  say(match, "Full time: Harbor City " + match.score[0] + ", Ember Town " + match.score[1] + ".", 8);
  recordEvent(match, "Full time " + match.score[0] + "-" + match.score[1]);
  if (onFullTime) onFullTime(match);
}

export function onGoal(match, scoringTeam, audio) {
  match.score[scoringTeam] += 1;
  match.lastScorer = scoringTeam;
  match.celebrateTimer = 3.4;
  match.phase = "celebrate";
  match.momentum = clamp(match.momentum + (scoringTeam === 0 ? 0.35 : -0.35), -1, 1);
  const scorer = match.ball.lastTouchPlayer;
  for (const p of match.players) {
    if (p.team === scoringTeam) p.celebrate = 2.6;
  }
  if (audio) audio.goal();
  banner(match, "GOAL! " + (scoringTeam === 0 ? "HARBOR CITY" : "EMBER TOWN"), 3.2);
  say(match, "Goal! The crowd erupts as the ball ripples the net.", 5);
  recordEvent(match, "Goal " + match.score[0] + "-" + match.score[1]);
  match.replayMode = { timer: 0, duration: 3.2, scorerId: scorer };
  match.ball.owner = null;
  match.ball.vx *= 0.25;
  match.ball.vy *= 0.25;
  if (match.period === 3) {
    match.endReason = "Golden goal winner.";
    setTimeout(() => {}, 0);
  }
}

export function afterCelebration(match, audio, onFullTime) {
  match.replayMode = null;
  if (match.period === 3) {
    finishMatch(match, audio, onFullTime);
    return;
  }
  placeForKickoff(match, 1 - match.lastScorer);
  match.restartTimer = 1.1;
}

export function handleOutOfBounds(match, kind, audio) {
  const ball = match.ball;
  const lastTeam = ball.lastTouchTeam;
  const other = 1 - lastTeam;
  if (kind === "touchline") {
    const y = ball.y < PITCH.width / 2 ? 0.4 : PITCH.width - 0.4;
    setupRestart(match, "throw", other, clamp(ball.x, 1, PITCH.length - 1), y, audio);
    say(match, "Out for a throw-in.", 2.6);
    return;
  }
  const exitedLeft = ball.x < PITCH.length / 2;
  const defendingTeam = exitedLeft ? (match.attackDir[0] > 0 ? 0 : 1) : (match.attackDir[0] > 0 ? 1 : 0);
  if (lastTeam === defendingTeam) {
    const gx = exitedLeft ? 0 : PITCH.length;
    const cy = ball.y < PITCH.width / 2 ? 0.5 : PITCH.width - 0.5;
    match.stats[other].corners += 1;
    setupRestart(match, "corner", other, gx + (exitedLeft ? 0.5 : -0.5), cy, audio);
    say(match, "Corner kick. Big chance from the flag.", 3.2);
  } else {
    const gx = exitedLeft ? PITCH.sixLength : PITCH.length - PITCH.sixLength;
    setupRestart(match, "goalkick", defendingTeam, gx, PITCH.width / 2, audio);
    say(match, "Goal kick. The keeper resets play.", 2.8);
  }
}

export function setupRestart(match, type, team, x, y, audio) {
  const taker = type === "goalkick" || type === "penalty" ? keeperOrNearest(match, team, x, y, type) : nearestOutfield(match, team, x, y);
  match.ball.x = x;
  match.ball.y = y;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.vz = 0;
  match.ball.owner = null;
  match.ball.shotBy = null;
  match.ball.passTarget = null;
  match.ball.offsideWatch = null;
  if (taker) {
    taker.x = x - match.attackDir[team] * (type === "penalty" ? 1.4 : 0.7);
    taker.y = y;
    taker.vx = 0;
    taker.vy = 0;
    match.ball.owner = taker.id;
  }
  match.restart = { type, team, x, y, takerId: taker ? taker.id : null };
  match.restartTimer = type === "penalty" ? 1.6 : 1.0;
  match.phase = "restart";
  if (audio) audio.whistle(1);
  if (type === "freekick") arrangeWall(match, team, x, y);
  spreadForRestart(match, type, team, x, y);
}

function keeperOrNearest(match, team, x, y, type) {
  if (type === "goalkick") return keeperOf(match, team);
  return nearestOutfield(match, team, x, y);
}

function arrangeWall(match, attackingTeam, x, y) {
  const defending = 1 - attackingTeam;
  const gx = goalX(match, defending, true);
  const towardGoal = Math.atan2(PITCH.width / 2 - y, gx - x);
  const wallX = x + Math.cos(towardGoal) * 9.15;
  const wallY = y + Math.sin(towardGoal) * 9.15;
  const defenders = teamPlayers(match, defending)
    .filter((p) => p.role !== "GK")
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
    .slice(0, 4);
  defenders.forEach((p, i) => {
    const side = i - (defenders.length - 1) / 2;
    p.x = wallX + Math.cos(towardGoal + Math.PI / 2) * side * 0.8;
    p.y = wallY + Math.sin(towardGoal + Math.PI / 2) * side * 0.8;
    p.face = towardGoal + Math.PI;
    p.vx = 0;
    p.vy = 0;
  });
}

function spreadForRestart(match, type, team, x, y) {
  for (const p of match.players) {
    if (!p.onPitch || p.sentOff) continue;
    if (match.restart && p.id === match.restart.takerId) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    const minDist = type === "kickoff" ? 9.15 : type === "penalty" ? 9.15 : 4;
    if (d < minDist) {
      const away = Math.atan2(p.y - y, p.x - x);
      p.x = clamp(x + Math.cos(away) * minDist, 1, PITCH.length - 1);
      p.y = clamp(y + Math.sin(away) * minDist, 1, PITCH.width - 1);
    }
    if (type === "penalty" && p.role === "GK" && p.team !== team) {
      const gx = goalX(match, p.team, true);
      p.x = gx + (gx === 0 ? 0.4 : -0.4);
      p.y = PITCH.width / 2;
    }
  }
}

export function takeRestart(match, audio) {
  const restart = match.restart;
  if (!restart) {
    match.phase = "play";
    return;
  }
  const taker = match.players.find((p) => p.id === restart.takerId);
  if (!taker) {
    match.phase = "play";
    match.restart = null;
    return;
  }
  const dir = match.attackDir[restart.team];
  if (restart.type === "penalty") {
    const gx = goalX(match, restart.team, false);
    const aimY = PITCH.width / 2 + match.rng.sign() * match.rng.range(1.6, 3.1);
    releaseBall(match, dir * 24, (aimY - match.ball.y) * 2.2, 1.4, match.rng.range(-0.25, 0.25));
    match.ball.shotBy = taker.id;
    match.ball.lastTouchTeam = restart.team;
    match.ball.lastTouchPlayer = taker.id;
    match.stats[restart.team].shots += 1;
    match.stats[restart.team].onTarget += 1;
    if (audio) audio.kick(1);
    say(match, "Penalty struck toward the corner!", 3.4);
  } else if (restart.type === "corner") {
    const gx = goalX(match, restart.team, false);
    kickPass(match, taker, gx - dir * match.rng.range(6, 11), PITCH.width / 2 + match.rng.range(-4, 4), 15, 4.6);
    if (audio) audio.kick(0.7);
    say(match, "Whipped in from the corner!", 3.2);
  } else if (restart.type === "goalkick") {
    kickPass(match, taker, taker.x + dir * match.rng.range(28, 40), PITCH.width / 2 + match.rng.range(-12, 12), 20, 5.4);
    if (audio) audio.kick(0.8);
  } else if (restart.type === "throw") {
    const mate = nearestOutfield(match, restart.team, taker.x + dir * 6, taker.y + (taker.y < PITCH.width / 2 ? 5 : -5));
    if (mate && mate.id !== taker.id) kickPass(match, taker, mate.x, mate.y, 10, 1.6);
    else kickPass(match, taker, taker.x + dir * 7, taker.y + (taker.y < PITCH.width / 2 ? 5 : -5), 10, 1.6);
    if (audio) audio.pass();
  } else if (restart.type === "freekick") {
    const gx = goalX(match, restart.team, false);
    const dGoal = Math.abs(gx - match.ball.x);
    if (dGoal < 34) {
      releaseBall(match, dir * 23, (PITCH.width / 2 + match.rng.range(-2.8, 2.8) - match.ball.y) * 1.7, 4.2, match.rng.range(-0.5, 0.5));
      match.ball.shotBy = taker.id;
      match.ball.lastTouchTeam = restart.team;
      match.ball.lastTouchPlayer = taker.id;
      match.stats[restart.team].shots += 1;
      if (audio) audio.kick(0.95);
      say(match, "Curled over the wall!", 3.4);
    } else {
      kickPass(match, taker, taker.x + dir * 12, taker.y + match.rng.range(-6, 6), 13, 1.2);
      if (audio) audio.pass();
    }
  } else {
    const mate = nearestOutfield(match, restart.team, taker.x - dir * 6, taker.y + 4);
    if (mate && mate.id !== taker.id) kickPass(match, taker, mate.x, mate.y, 11, 0);
    else giveBall(match, taker);
    if (audio) audio.pass();
    say(match, "We are under way.", 2.6);
  }
  match.restart = null;
  match.phase = "play";
}

export function onFoul(match, offender, victim, fromBehind, audio) {
  match.stats[offender.team].fouls += 1;
  const inBox = isInPenaltyBox(match, offender.team, victim.x, victim.y);
  const advantagePossible = match.ball.owner === victim.id && victim.x * match.attackDir[victim.team] > 0;
  const attackingThird = match.attackDir[victim.team] > 0 ? victim.x > PITCH.length * 0.62 : victim.x < PITCH.length * 0.38;
  if (!inBox && attackingThird && match.rng.chance(0.45)) {
    match.advantage = { team: victim.team, timer: 2.2, offenderId: offender.id, x: victim.x, y: victim.y, fromBehind };
    banner(match, "ADVANTAGE", 1.6);
    say(match, "Play on! The referee waves advantage.", 3.4);
    return;
  }
  applyCard(match, offender, fromBehind, inBox, audio);
  if (inBox) {
    const gx = goalX(match, victim.team, false);
    const spotX = gx === 0 ? PITCH.spotDistance : PITCH.length - PITCH.spotDistance;
    setupRestart(match, "penalty", victim.team, spotX, PITCH.width / 2, audio);
    banner(match, "PENALTY!", 2.6);
    say(match, "Penalty! The foul was inside the box.", 4);
    recordEvent(match, "Penalty to " + (victim.team === 0 ? "Harbor" : "Ember"));
  } else {
    setupRestart(match, "freekick", victim.team, victim.x, victim.y, audio);
    banner(match, "FREE KICK", 2);
    say(match, "Free kick. The wall lines up at 9.15 metres.", 3.6);
  }
}

function applyCard(match, offender, fromBehind, inBox, audio) {
  const severity = (fromBehind ? 0.55 : 0.2) + (inBox ? 0.15 : 0) + match.rng.next() * 0.3;
  if (severity > 0.92) {
    offender.sentOff = true;
    banner(match, "RED CARD", 2.8);
    say(match, "Straight red! The offender walks.", 4.4);
    recordEvent(match, "Red card " + (offender.team === 0 ? "Harbor" : "Ember"));
    if (audio) audio.card();
    return;
  }
  if (severity > 0.5) {
    offender.yellows += 1;
    if (offender.yellows >= MATCH.yellowLimit) {
      offender.sentOff = true;
      banner(match, "SECOND YELLOW - OFF", 2.8);
      say(match, "Second yellow. He is sent off.", 4.4);
      recordEvent(match, "Sent off " + (offender.team === 0 ? "Harbor" : "Ember"));
    } else {
      banner(match, "YELLOW CARD", 2.2);
      say(match, "Yellow card. One more and he walks.", 3.6);
      recordEvent(match, "Yellow card " + (offender.team === 0 ? "Harbor" : "Ember"));
    }
    if (audio) audio.card();
  }
}

export function resolveAdvantage(match, audio) {
  if (!match.advantage) return;
  match.advantage.timer -= 1 / 60;
  const adv = match.advantage;
  const owner = match.ball.owner === null ? null : match.players.find((p) => p.id === match.ball.owner);
  if (owner && owner.team === adv.team) {
    if (adv.timer <= 0) {
      say(match, "Advantage over. Good refereeing.", 2.8);
      match.advantage = null;
    }
    return;
  }
  const offender = match.players.find((p) => p.id === adv.offenderId);
  match.advantage = null;
  if (offender) {
    applyCard(match, offender, adv.fromBehind, false, audio);
    setupRestart(match, "freekick", adv.team, adv.x, adv.y, audio);
    say(match, "No advantage gained. Back for the free kick.", 3.6);
  }
}

export function isInPenaltyBox(match, defendingTeam, x, y) {
  const gx = goalX(match, defendingTeam, true);
  const inLength = gx === 0 ? x <= PITCH.boxLength : x >= PITCH.length - PITCH.boxLength;
  const inWidth = Math.abs(y - PITCH.width / 2) <= PITCH.boxWidth / 2;
  return inLength && inWidth;
}

export function armOffsideWatch(match, passer, targetX) {
  const dir = match.attackDir[passer.team];
  const defenders = teamPlayers(match, 1 - passer.team);
  const lineX = defenders
    .map((p) => p.x)
    .sort((a, b) => (dir > 0 ? b - a : a - b))[1];
  const beyondBall = dir > 0 ? targetX > match.ball.x : targetX < match.ball.x;
  const beyondLine = dir > 0 ? targetX > lineX + 0.3 : targetX < lineX - 0.3;
  const inOppHalf = dir > 0 ? targetX > PITCH.length / 2 : targetX < PITCH.length / 2;
  match.ball.offsideWatch = beyondBall && beyondLine && inOppHalf ? { team: passer.team, x: targetX } : null;
}

export function checkOffsideOnCollect(match, collector, audio) {
  const watch = match.ball.offsideWatch;
  if (!watch) return false;
  match.ball.offsideWatch = null;
  if (collector.team !== watch.team || collector.role === "GK") return false;
  const dir = match.attackDir[collector.team];
  const defenders = teamPlayers(match, 1 - collector.team);
  const lineX = defenders.map((p) => p.x).sort((a, b) => (dir > 0 ? b - a : a - b))[1];
  const offside = dir > 0 ? collector.x > lineX + 0.3 && collector.x > PITCH.length / 2 : collector.x < lineX - 0.3 && collector.x < PITCH.length / 2;
  if (!offside) return false;
  banner(match, "OFFSIDE", 2.2);
  say(match, "Flag up for offside. The run was a touch early.", 3.8);
  setupRestart(match, "freekick", 1 - collector.team, collector.x, collector.y, audio);
  return true;
}

export function startShootout(match, audio) {
  match.phase = "shootout";
  match.shootout = {
    kicks: [[], []],
    turn: 0,
    round: 0,
    timer: 1.4,
    currentTaker: null,
    result: "",
    done: false,
  };
  banner(match, "PENALTY SHOOTOUT", 3.4);
  say(match, "Level after extra time. Penalties decide it: best of five, then sudden death.", 6);
  if (audio) audio.whistle(2);
  placeShootoutBall(match);
}

function placeShootoutBall(match) {
  const so = match.shootout;
  const team = so.turn;
  const spotX = PITCH.length - PITCH.spotDistance;
  const takers = teamPlayers(match, team).filter((p) => p.role !== "GK");
  const taker = takers[so.kicks[team].length % takers.length];
  so.currentTaker = taker ? taker.id : null;
  match.ball.x = spotX;
  match.ball.y = PITCH.width / 2;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.owner = null;
  match.ball.shotBy = null;
  if (taker) {
    taker.x = spotX - 2.2;
    taker.y = PITCH.width / 2;
    taker.face = 0;
  }
  const keeper = keeperOf(match, 1 - team);
  if (keeper) {
    keeper.x = PITCH.length - 0.4;
    keeper.y = PITCH.width / 2;
    keeper.face = Math.PI;
  }
  for (const p of match.players) {
    if (taker && p.id === taker.id) continue;
    if (keeper && p.id === keeper.id) continue;
    if (p.onPitch) {
      p.x = PITCH.length / 2 + (p.team === 0 ? -4 : 4);
      p.y = 8 + (p.index % 10) * 5.4;
    }
  }
  so.timer = 1.5;
}

export function stepShootout(match, dt, audio, onFullTime) {
  const so = match.shootout;
  if (!so || so.done) return;
  so.timer -= dt;
  if (so.timer > 0) return;
  const team = so.turn;
  const taker = match.players.find((p) => p.id === so.currentTaker);
  const keeper = keeperOf(match, 1 - team);
  const aimSide = match.rng.sign();
  const aimY = PITCH.width / 2 + aimSide * match.rng.range(1.4, 3.4);
  const keeperGuess = match.rng.sign();
  const keeperDive = keeperGuess === aimSide ? match.rng.range(1.8, 3.4) : match.rng.range(-1, 1);
  if (keeper) keeper.y = PITCH.width / 2 + keeperDive * aimSide * (keeperGuess === aimSide ? 1 : -0.4);
  const onTarget = Math.abs(aimY - PITCH.width / 2) <= PITCH.goalWidth / 2;
  const saved = onTarget && keeperGuess === aimSide && Math.abs(keeperDive - Math.abs(aimY - PITCH.width / 2)) < 1.1;
  const scored = onTarget && !saved;
  so.kicks[team].push(scored ? 1 : 0);
  so.result = scored ? "SCORED" : saved ? "SAVED" : "MISSED";
  match.ball.x = PITCH.length + 0.6;
  match.ball.y = aimY;
  match.ball.z = 0.8;
  if (audio) {
    audio.kick(1);
    if (scored) audio.goal();
    else audio.groan();
  }
  say(match, (team === 0 ? "Harbor" : "Ember") + " penalty " + so.result.toLowerCase() + ". Shootout " + so.kicks[0].reduce((a, b) => a + b, 0) + "-" + so.kicks[1].reduce((a, b) => a + b, 0) + ".", 4);
  if (shootoutDecided(so)) {
    so.done = true;
    match.winner = so.kicks[0].reduce((a, b) => a + b, 0) > so.kicks[1].reduce((a, b) => a + b, 0) ? 0 : 1;
    match.endReason = "Won on penalties.";
    setTimeout(() => {}, 0);
    finishMatch(match, audio, onFullTime);
    return;
  }
  so.turn = 1 - so.turn;
  if (so.turn === 0) so.round += 1;
  placeShootoutBall(match);
}

function shootoutDecided(so) {
  const a = so.kicks[0];
  const b = so.kicks[1];
  const aGoals = a.reduce((x, y) => x + y, 0);
  const bGoals = b.reduce((x, y) => x + y, 0);
  if (a.length >= 5 && b.length >= 5) return a.length === b.length && aGoals !== bGoals;
  const aLeft = 5 - a.length;
  const bLeft = 5 - b.length;
  if (aGoals > bGoals + bLeft) return true;
  if (bGoals > aGoals + aLeft) return true;
  return false;
}

export function makeSubstitution(match, team, audio) {
  if (match.subsUsed[team] >= MATCH.subsAllowed) {
    say(match, "All three substitutions are used.", 3);
    return false;
  }
  const tired = teamPlayers(match, team)
    .filter((p) => p.role !== "GK")
    .sort((a, b) => a.stamina - b.stamina)[0];
  if (!tired) return false;
  tired.stamina = 1;
  tired.yellows = 0;
  tired.number = 12 + match.subsUsed[team];
  match.subsUsed[team] += 1;
  banner(match, "SUBSTITUTION", 2.2);
  say(match, "Fresh legs on for " + (team === 0 ? "Harbor City" : "Ember Town") + " (" + match.subsUsed[team] + " of 3 used).", 4);
  recordEvent(match, "Substitution " + (team === 0 ? "Harbor" : "Ember"));
  if (audio) audio.ui();
  return true;
}
