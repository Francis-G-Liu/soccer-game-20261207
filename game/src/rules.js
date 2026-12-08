// Match laws for Floodlight Final II: clock and stoppage time, goals and the
// slow-motion replay, restarts with walls, fouls and cards, offside judged
// at the pass, advantage, substitutions, golden-goal extra time and the
// penalty shootout. The simulation calls in here; this file owns the rules.

import { MATCH, PITCH, clamp, dist } from "./config.js";
import { giveBall, kickPass, kickShot, movePlayerToward } from "./physics.js";
import { banner, goalX, keeperOf, placeForKickoff, playerById, recordEvent, say, swapSides, teamPlayers } from "./state.js";

function rollStoppage(match) {
  const rng = match.rng;
  match.stoppage = rng ? rng.int(1, MATCH.stoppageCap) : 3;
  match.stoppageRolled = true;
}

export function advanceClock(match, dt, audio, onFullTime) {
  if (match.phase !== "play" && match.phase !== "restart") return;
  const rate = (match.period === 3 ? MATCH.extraTimeMinutes : MATCH.halfGameMinutes) / match.halfSeconds;
  match.clockSeconds += dt;
  match.gameMinutes += dt * rate;
  if (match.period === 1) {
    if (match.gameMinutes >= 45 && !match.stoppageRolled) rollStoppage(match);
    if (match.gameMinutes >= 45 + match.stoppage) {
      banner(match, "HALF TIME", 3);
      say(match, "Half time. The teams change ends after the break.", 5);
      if (audio) audio.whistle(2);
      match.period = 2;
      match.gameMinutes = 45;
      match.stoppage = 0;
      match.stoppageRolled = false;
      swapSides(match);
      placeForKickoff(match, 1 - match.kickoffTeam);
      match.restartTimer = 2.2;
    }
  } else if (match.period === 2) {
    if (match.gameMinutes >= 90 && !match.stoppageRolled) rollStoppage(match);
    if (match.gameMinutes >= 90 + match.stoppage) {
      if (match.score[0] === match.score[1] && match.cup) {
        match.period = 3;
        match.gameMinutes = 90;
        match.stoppage = 0;
        match.stoppageRolled = false;
        banner(match, "EXTRA TIME — GOLDEN GOAL", 3.2);
        say(match, "Level at ninety! Golden-goal extra time: next goal wins the tie.", 5);
        if (audio) audio.whistle(2);
        placeForKickoff(match, match.kickoffTeam);
        match.restartTimer = 2.2;
      } else {
        finishMatch(match, audio, onFullTime);
      }
    }
  } else if (match.period === 3) {
    if (match.gameMinutes >= 90 + MATCH.extraTimeMinutes) {
      if (match.score[0] === match.score[1]) startShootout(match, audio);
      else finishMatch(match, audio, onFullTime);
    }
  }
}

export function finishMatch(match, audio, onFullTime) {
  match.phase = "fulltime";
  match.winner = match.score[0] === match.score[1] ? null : match.score[0] > match.score[1] ? 0 : 1;
  banner(match, "FULL TIME", 4);
  if (audio) audio.whistle(3);
  recordEvent(match, "Full time: " + match.score[0] + "-" + match.score[1]);
  if (onFullTime) onFullTime(match);
}

export function onGoal(match, scoringTeam, audio) {
  match.score[scoringTeam] += 1;
  match.ball.owner = null;
  match.ball.shotBy = null;
  const scorer = playerById(match, match.ball.lastTouchPlayer);
  match.lastScorer = scorer && scorer.team === scoringTeam ? scorer : null;
  const scorerName = match.lastScorer ? "No. " + match.lastScorer.number : "The attack";
  banner(match, "GOAL! " + (scoringTeam === 0 ? "HARBOR CITY" : "EMBER TOWN"), 3.4);
  say(match, scorerName + " scores! " + match.score[0] + "-" + match.score[1] + ". The crowd wave rolls around the ground!", 5);
  recordEvent(match, "Goal for " + (scoringTeam === 0 ? "Harbor City" : "Ember Town") + " (" + match.score[0] + "-" + match.score[1] + ")");
  match.crowdEnergy = 1;
  match.momentum = clamp(match.momentum + (scoringTeam === 0 ? 0.45 : -0.45), -1, 1);
  for (const p of match.players) {
    if (p.team === scoringTeam && p.onPitch) p.celebrate = 2.6;
  }
  // Slow-motion replay of the last few seconds, then the celebration.
  const frames = match.replay.slice(-180);
  match.replayMode = frames.length > 30 ? { timer: 0, frames, scoringTeam } : null;
  match.phase = "celebrate";
  match.celebrateTimer = match.replayMode ? MATCH.replaySeconds + 1.6 : 3.4;
  if (audio) {
    audio.goal();
    audio.crowdSwell();
  }
  if (match.period === 3) {
    // Golden goal: the next kickoff never comes.
    match.celebrateTimer = match.replayMode ? MATCH.replaySeconds + 1.2 : 3;
    match.goldenGoal = scoringTeam;
  }
}

export function afterCelebration(match, audio, onFullTime) {
  match.replayMode = null;
  for (const p of match.players) p.celebrate = 0;
  if (match.goldenGoal !== undefined && match.goldenGoal !== null) {
    match.winner = match.goldenGoal;
    finishMatch(match, audio, onFullTime);
    return;
  }
  if (match.period === 3 && match.score[0] !== match.score[1]) {
    finishMatch(match, audio, onFullTime);
    return;
  }
  placeForKickoff(match, 1 - (match.lastScorer ? match.lastScorer.team : match.kickoffTeam));
  say(match, "Back to the centre circle. " + match.score[0] + "-" + match.score[1] + ".", 3.5);
}

export function handleOutOfBounds(match, kind, audio) {
  const ball = match.ball;
  const lastTeam = ball.lastTouchTeam;
  if (kind === "throwin") {
    const team = 1 - lastTeam;
    const y = ball.y < 0 ? 0.6 : PITCH.width - 0.6;
    setupRestart(match, "throwin", team, clamp(ball.x, 2, PITCH.length - 2), y, audio);
    say(match, "Throw-in. Quick hands keep the tempo up.", 2.6);
    return;
  }
  // Goal line: corner if a defender touched last, goal kick otherwise.
  const atRight = ball.x > PITCH.length / 2;
  const defendingTeam = atRight ? (match.attackDir[0] > 0 ? 1 : 0) : (match.attackDir[0] > 0 ? 0 : 1);
  if (lastTeam === defendingTeam) {
    const team = 1 - defendingTeam;
    match.stats[team].corners += 1;
    const cx = atRight ? PITCH.length - 0.6 : 0.6;
    const cy = ball.y < PITCH.width / 2 ? 0.6 : PITCH.width - 0.6;
    setupRestart(match, "corner", team, cx, cy, audio);
    say(match, "Corner! Everyone up for this one.", 3);
  } else {
    const gx = atRight ? PITCH.length - PITCH.sixLength : PITCH.sixLength;
    setupRestart(match, "goalkick", defendingTeam, gx, PITCH.width / 2, audio);
    say(match, "Goal kick. The keeper takes his time.", 2.6);
  }
}

export function setupRestart(match, type, team, x, y, audio) {
  match.restart = { type, team, x, y };
  match.restartTimer = type === "penalty" ? 1.6 : 1.1;
  match.phase = "restart";
  match.ball.owner = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.vz = 0;
  match.ball.shotBy = null;
  match.ball.x = x;
  match.ball.y = y;
  // Move a taker to the ball and clear opponents for free kicks / penalties.
  const taker = type === "penalty"
    ? teamPlayers(match, team).filter((p) => p.role === "ST")[0] || teamPlayers(match, team)[9]
    : teamPlayers(match, team).filter((p) => p.role !== "GK").sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0];
  if (taker) {
    taker.x = x - match.attackDir[team] * 1.2;
    taker.y = y;
    taker.face = Math.atan2(PITCH.width / 2 - y, goalX(match, team, false) - x);
    match.ball.owner = taker.id;
    match.restart.takerId = taker.id;
  }
  if (type === "freekick" || type === "penalty") {
    const gx = goalX(match, team, false);
    const dirToGoal = Math.sign(gx - x) || 1;
    const wallX = x + dirToGoal * 9.15;
    const defenders = teamPlayers(match, 1 - team).filter((p) => p.role !== "GK").sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y));
    const wallCount = type === "penalty" ? 0 : 3;
    for (let i = 0; i < defenders.length; i++) {
      const d = defenders[i];
      if (i < wallCount) {
        d.x = clamp(wallX, 1, PITCH.length - 1);
        d.y = clamp(y + (i - 1) * 0.9, 1, PITCH.width - 1);
      } else if (type === "penalty") {
        d.x = clamp(x - dirToGoal * 6, 1, PITCH.length - 1);
        d.y = clamp(PITCH.width / 2 + (i % 2 === 0 ? -12 : 12), 1, PITCH.width - 1);
      } else if (dist(d.x, d.y, x, y) < 9.15) {
        d.x = clamp(x + dirToGoal * 9.6, 1, PITCH.length - 1);
      }
    }
    const keeper = keeperOf(match, 1 - team);
    if (keeper) {
      keeper.x = gx - dirToGoal * 0.8;
      keeper.y = PITCH.width / 2;
      keeper.dive = 0;
    }
  }
  if (audio) audio.whistle(1);
}

export function takeRestart(match, audio) {
  const restart = match.restart;
  if (!restart) {
    match.phase = "play";
    return;
  }
  const taker = playerById(match, restart.takerId) || teamPlayers(match, restart.team).filter((p) => p.role !== "GK")[0];
  match.phase = "play";
  if (!taker) return;
  const dir = match.attackDir[restart.team];
  if (restart.type === "kickoff") {
    const mate = teamPlayers(match, restart.team).filter((p) => p.id !== taker.id && p.role === "CM")[0];
    if (mate) kickPass(match, taker, mate.x, mate.y, 11, 0);
    return;
  }
  if (restart.type === "penalty") {
    const gx = goalX(match, restart.team, false);
    const rng = match.rng;
    const aimY = PITCH.width / 2 + (rng && rng.chance(0.5) ? 2.9 : -2.9);
    kickShot(match, taker, gx, aimY, 0.92, 0.15);
    banner(match, "PENALTY!", 2);
    if (audio) audio.kick(1);
    return;
  }
  if (restart.type === "corner") {
    const gx = goalX(match, restart.team, false);
    kickPass(match, taker, gx - dir * 7, PITCH.width / 2 + (restart.y < PITCH.width / 2 ? 2 : -2), 15, 5.5);
    if (audio) audio.pass();
    return;
  }
  if (restart.type === "freekick") {
    const gx = goalX(match, restart.team, false);
    const distGoal = dist(taker.x, taker.y, gx, PITCH.width / 2);
    if (distGoal < 30) {
      kickShot(match, taker, gx, PITCH.width / 2 + (taker.y < PITCH.width / 2 ? 2.4 : -2.4), 0.8, 0.55);
      say(match, "Free kick curled over the wall!", 3);
      if (audio) audio.kick(0.9);
    } else {
      const mate = teamPlayers(match, restart.team).filter((p) => p.id !== taker.id && p.role !== "GK").sort((a, b) => dist(a.x, a.y, gx, PITCH.width / 2) - dist(b.x, b.y, gx, PITCH.width / 2))[0];
      if (mate) kickPass(match, taker, mate.x, mate.y, 13, 2);
    }
    return;
  }
  // Throw-in / goal kick: simple distribution to a teammate.
  const mates = teamPlayers(match, restart.team).filter((p) => p.id !== taker.id && p.role !== "GK");
  mates.sort((a, b) => dist(a.x, a.y, taker.x, taker.y) - dist(b.x, b.y, taker.x, taker.y));
  const mate = restart.type === "goalkick" ? mates[Math.min(3, mates.length - 1)] : mates[0];
  if (mate) kickPass(match, taker, mate.x, mate.y, restart.type === "goalkick" ? 17 : 10, restart.type === "goalkick" ? 4 : 0);
  if (audio) audio.pass();
}

export function isInPenaltyBox(match, defendingTeam, x, y) {
  const gx = goalX(match, defendingTeam, true);
  const inX = gx === 0 ? x <= PITCH.boxLength : x >= PITCH.length - PITCH.boxLength;
  const inY = Math.abs(y - PITCH.width / 2) <= PITCH.boxWidth / 2;
  return inX && inY;
}

export function onFoul(match, offender, victim, fromBehind, audio) {
  if (!offender || !victim) return;
  match.stats[offender.team].fouls += 1;
  // A foul in the box is always a penalty: advantage never applies there.
  if (isInPenaltyBox(match, offender.team, victim.x, victim.y)) {
    applyFoul(match, offender, victim, fromBehind, audio);
    return;
  }
  // Advantage: if the fouled side keeps a promising attack, play on briefly.
  const victimTeam = victim.team;
  const dir = match.attackDir[victimTeam];
  const promising = (victim.x * dir > PITCH.length * 0.3 * dir + (dir > 0 ? 0 : PITCH.length * 0.4)) || dist(victim.x, victim.y, goalX(match, victimTeam, false), PITCH.width / 2) < 32;
  if (promising && !fromBehind && match.ball.owner === victim.id) {
    match.advantage = { team: victimTeam, timer: 2.2, x: victim.x, y: victim.y, offenderId: offender.id, fromBehind };
    say(match, "Advantage played! The referee lets it flow.", 2.6);
    return;
  }
  applyFoul(match, offender, victim, fromBehind, audio);
}

function applyFoul(match, offender, victim, fromBehind, audio) {
  const rng = match.rng;
  const reckless = fromBehind || (rng ? rng.chance(0.3) : false);
  if (reckless) {
    offender.yellows += 1;
    if (offender.yellows >= MATCH.yellowLimit) {
      offender.sentOff = true;
      offender.onPitch = false;
      banner(match, "RED CARD — No. " + offender.number + " SENT OFF", 3);
      say(match, "Second yellow! " + (offender.team === 0 ? "Harbor City" : "Ember Town") + " are down to ten.", 4.5);
      recordEvent(match, "Red card: No. " + offender.number + " (" + (offender.team === 0 ? "HAR" : "EMB") + ")");
      if (match.controlledId === offender.id) match.controlledId = null;
    } else {
      banner(match, "YELLOW CARD — No. " + offender.number, 2.6);
      say(match, "Booked for the challenge. One more and he walks.", 3.5);
      recordEvent(match, "Yellow card: No. " + offender.number + " (" + (offender.team === 0 ? "HAR" : "EMB") + ")");
    }
    if (audio) audio.card();
  }
  if (audio) audio.whistle(1);
  if (isInPenaltyBox(match, offender.team, victim.x, victim.y)) {
    const gx = goalX(match, victim.team, false);
    const spotX = gx === 0 ? PITCH.spotDistance : PITCH.length - PITCH.spotDistance;
    setupRestart(match, "penalty", victim.team, spotX, PITCH.width / 2, audio);
    banner(match, "PENALTY!", 2.6);
    say(match, "Foul in the box — penalty! The keeper readies his dive.", 4);
    recordEvent(match, "Penalty to " + (victim.team === 0 ? "Harbor City" : "Ember Town"));
  } else {
    setupRestart(match, "freekick", victim.team, clamp(victim.x, 1, PITCH.length - 1), clamp(victim.y, 1, PITCH.width - 1), audio);
    say(match, "Free kick. The wall shuffles back 9.15 metres.", 3.2);
  }
}

export function resolveAdvantage(match, audio) {
  if (!match.advantage) return;
  match.advantage.timer -= 1 / 60;
  const adv = match.advantage;
  const ownerStill = match.ball.owner !== null && playerById(match, match.ball.owner) && playerById(match, match.ball.owner).team === adv.team;
  if (adv.timer <= 0) {
    match.advantage = null;
    if (!ownerStill) {
      const offender = playerById(match, adv.offenderId);
      const victim = { team: adv.team, x: adv.x, y: adv.y, id: -1 };
      if (offender) applyFoul(match, offender, victim, adv.fromBehind, audio);
    } else {
      say(match, "Advantage over — well played by the referee.", 2.4);
    }
  }
}

export function armOffsideWatch(match, passer, targetX) {
  const dir = match.attackDir[passer.team];
  const defenders = teamPlayers(match, 1 - passer.team);
  const sorted = defenders.map((p) => p.x * dir).sort((a, b) => b - a);
  const line = sorted.length > 1 ? sorted[1] : sorted[0] || 0;
  match.ball.offsideWatch = { team: passer.team, line, passX: passer.x * dir, targetX: targetX * dir };
}

export function checkOffsideOnCollect(match, collector, audio) {
  const watch = match.ball.offsideWatch;
  if (!watch || collector.team !== watch.team) return false;
  match.ball.offsideWatch = null;
  const dir = match.attackDir[collector.team];
  const beyond = collector.x * dir > watch.line + 0.2 && collector.x * dir > watch.passX && (dir > 0 ? collector.x > PITCH.length / 2 : collector.x < PITCH.length / 2);
  if (!beyond) return false;
  banner(match, "OFFSIDE", 2.4);
  say(match, "Flag up! Offside judged at the moment of the pass.", 3.5);
  recordEvent(match, "Offside against " + (collector.team === 0 ? "Harbor City" : "Ember Town"));
  setupRestart(match, "freekick", 1 - collector.team, clamp(collector.x, 1, PITCH.length - 1), clamp(collector.y, 1, PITCH.width - 1), audio);
  return true;
}

export function startShootout(match, audio) {
  match.phase = "shootout";
  match.shootout = {
    kicks: [[], []],
    round: 0,
    turn: 0,
    state: "aim",
    timer: 1.2,
    done: false,
    current: null,
  };
  banner(match, "PENALTY SHOOTOUT", 3.2);
  say(match, "Best of five from the spot. Sudden death if level. Nerves of steel required.", 5);
  if (audio) audio.whistle(2);
  setupShootoutKick(match);
}

function setupShootoutKick(match) {
  const so = match.shootout;
  const team = so.turn;
  const gx = PITCH.length;
  const spotX = gx - PITCH.spotDistance;
  const taker = teamPlayers(match, team).filter((p) => p.role !== "GK")[so.round % 10] || teamPlayers(match, team)[9];
  const keeper = keeperOf(match, 1 - team);
  for (const p of match.players) {
    if (p.id === taker.id) {
      p.x = spotX - 2.2;
      p.y = PITCH.width / 2;
      p.face = 0;
    } else if (keeper && p.id === keeper.id) {
      p.x = gx - 0.7;
      p.y = PITCH.width / 2;
      p.face = Math.PI;
      p.dive = 0;
    } else {
      p.x = PITCH.length / 2 + (p.index % 5) * 1.4;
      p.y = 8 + p.index * 2.2;
    }
  }
  match.ball.x = spotX;
  match.ball.y = PITCH.width / 2;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.owner = taker.id;
  so.current = { takerId: taker.id, keeperId: keeper ? keeper.id : null, team };
  so.state = "aim";
  so.timer = team === match.humanTeam && !match.attract ? 6 : 1.1;
}

export function stepShootout(match, dt, audio, onFullTime) {
  const so = match.shootout;
  if (!so || so.done) return;
  so.timer -= dt;
  const current = so.current;
  if (so.state === "aim") {
    if (so.timer <= 0) {
      const taker = playerById(match, current.takerId);
      const keeper = playerById(match, current.keeperId);
      const rng = match.rng;
      const side = rng && rng.chance(0.5) ? 1 : -1;
      const aimY = PITCH.width / 2 + side * (2.2 + (rng ? rng.range(0, 1.1) : 0.5));
      kickShot(match, taker, PITCH.length, aimY, 0.9, side * 0.12);
      if (keeper) {
        const guessRight = rng ? rng.chance(0.45) : false;
        keeper.diveDirY = guessRight ? side : -side;
        keeper.diveTimer = 0.42;
        keeper.vy = keeper.diveDirY * 8.5;
      }
      if (audio) audio.kick(1);
      so.state = "flight";
      so.timer = 1.3;
    }
    return;
  }
  if (so.state === "flight") {
    const keeper = playerById(match, current.keeperId);
    if (keeper) {
      keeper.x += keeper.vx * dt;
      keeper.y += keeper.vy * dt;
      keeper.vy *= 0.9;
      keeper.dive = clamp(keeper.dive + dt * 5.5, 0, 1);
    }
    match.ball.x += match.ball.vx * dt;
    match.ball.y += match.ball.vy * dt;
    match.ball.z = Math.max(0, match.ball.z + match.ball.vz * dt);
    match.ball.vz -= 14 * dt;
    let scored = null;
    if (match.ball.x > PITCH.length && Math.abs(match.ball.y - PITCH.width / 2) < PITCH.goalWidth / 2 && match.ball.z < 2.44) scored = true;
    if (keeper && dist(match.ball.x, match.ball.y, keeper.x, keeper.y + keeper.diveDirY * keeper.dive * 1.4) < 2.1 && match.ball.x > PITCH.length - 4) scored = false;
    if (scored === null && so.timer <= 0) scored = false;
    if (scored !== null) {
      so.kicks[current.team].push(scored ? 1 : 0);
      banner(match, scored ? "SCORED!" : "SAVED!", 1.8);
      say(match, scored ? "Buried in the corner!" : "The keeper reads it — what a dive!", 3);
      if (audio) scored ? audio.goal() : audio.save();
      so.state = "pause";
      so.timer = 1.2;
    }
    return;
  }
  if (so.state === "pause" && so.timer <= 0) {
    const taken = [so.kicks[0].length, so.kicks[1].length];
    const scoredCount = [so.kicks[0].reduce((a, b) => a + b, 0), so.kicks[1].reduce((a, b) => a + b, 0)];
    const roundsDone = Math.min(taken[0], taken[1]);
    let decided = false;
    if (roundsDone >= 5 && taken[0] === taken[1] && scoredCount[0] !== scoredCount[1]) decided = true;
    if (roundsDone < 5) {
      const remaining0 = 5 - taken[0];
      const remaining1 = 5 - taken[1];
      if (scoredCount[0] > scoredCount[1] + remaining1 || scoredCount[1] > scoredCount[0] + remaining0) decided = true;
    }
    if (decided) {
      so.done = true;
      match.winner = scoredCount[0] > scoredCount[1] ? 0 : 1;
      match.score = match.score.slice();
      banner(match, (match.winner === 0 ? "HARBOR CITY" : "EMBER TOWN") + " WIN ON PENALTIES", 4);
      recordEvent(match, "Shootout: " + scoredCount[0] + "-" + scoredCount[1]);
      finishMatch(match, audio, onFullTime);
      return;
    }
    so.turn = 1 - so.turn;
    if (so.turn === 0) so.round += 1;
    setupShootoutKick(match);
  }
}

export function makeSubstitution(match, team, audio) {
  if (match.subsUsed[team] >= MATCH.subsAllowed) {
    say(match, "No substitutions left.", 2.4);
    return false;
  }
  const candidates = teamPlayers(match, team).filter((p) => p.role !== "GK").sort((a, b) => a.stamina - b.stamina);
  const tired = candidates[0];
  if (!tired) return false;
  tired.stamina = 1;
  tired.yellows = 0;
  tired.number = 12 + match.subsUsed[team];
  match.subsUsed[team] += 1;
  banner(match, "SUBSTITUTION — FRESH LEGS No. " + tired.number, 2.4);
  say(match, "Fresh legs on for " + (team === 0 ? "Harbor City" : "Ember Town") + ". " + (MATCH.subsAllowed - match.subsUsed[team]) + " changes left.", 3.5);
  recordEvent(match, "Substitution (" + (team === 0 ? "HAR" : "EMB") + ")");
  if (audio) audio.ui();
  return true;
}

export { giveBall, movePlayerToward };
