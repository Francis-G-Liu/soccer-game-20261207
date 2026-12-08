// Match state: players, ball, clock, cup bracket and saved settings.
// The simulation modules mutate this state; the renderer only reads it.

import { FORMATION_442, MATCH, PITCH, TEAMS } from "./config.js";

const SETTINGS_KEY = "floodlight-final-settings-v9";

export function loadSettings() {
  const fallback = { difficulty: "pro", halfSeconds: 120, night: true, rain: false, muted: false, cup: true };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...fallback };
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed };
  } catch (err) {
    return { ...fallback };
  }
}

export function saveSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    // Storage can be unavailable in some embeds; the game still plays.
  }
}

function buildPlayer(teamId, slot, index, attackDir) {
  const fx = attackDir > 0 ? slot.fx : 1 - slot.fx;
  const fy = attackDir > 0 ? slot.fy : 1 - slot.fy;
  return {
    id: teamId * 100 + index,
    team: teamId,
    index,
    number: index + 1,
    role: slot.role,
    homeX: fx * PITCH.length,
    homeY: fy * PITCH.width,
    x: fx * PITCH.length,
    y: fy * PITCH.width,
    vx: 0,
    vy: 0,
    face: attackDir > 0 ? 0 : Math.PI,
    pace: slot.pace,
    skill: slot.skill,
    stamina: 1,
    yellows: 0,
    sentOff: false,
    onPitch: true,
    tackleCooldown: 0,
    kickCooldown: 0,
    celebrate: 0,
    slide: 0,
    isHuman: false,
    targetX: fx * PITCH.length,
    targetY: fy * PITCH.width,
    thinkTimer: Math.random() * 0.3,
  };
}

export function buildTeam(teamId, attackDir) {
  return FORMATION_442.map((slot, index) => buildPlayer(teamId, slot, index, attackDir));
}

export function createMatch(settings, rng, cupRound) {
  const attackDirs = [1, -1];
  const players = [...buildTeam(0, attackDirs[0]), ...buildTeam(1, attackDirs[1])];
  const match = {
    phase: "title",
    period: 1,
    clockSeconds: 0,
    gameMinutes: 0,
    stoppage: 0,
    stoppageRolled: false,
    score: [0, 0],
    shootout: null,
    players,
    ball: {
      x: PITCH.length / 2,
      y: PITCH.width / 2,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      owner: null,
      lastTouchTeam: 0,
      lastTouchPlayer: null,
      curve: 0,
      shotBy: null,
      passTarget: null,
      passFrom: null,
      offsideWatch: null,
    },
    attackDir: attackDirs,
    kickoffTeam: 0,
    restart: null,
    restartTimer: 0,
    advantage: null,
    message: "",
    messageTimer: 0,
    commentary: "Welcome to Floodlight Final. Press Enter to kick off.",
    commentaryTimer: 0,
    stats: [
      { possession: 0, shots: 0, onTarget: 0, fouls: 0, corners: 0, passes: 0 },
      { possession: 0, shots: 0, onTarget: 0, fouls: 0, corners: 0, passes: 0 },
    ],
    momentum: 0,
    subsUsed: [0, 0],
    bench: [[], []],
    humanTeam: 0,
    controlledId: null,
    charge: 0,
    chargeActive: false,
    pressCall: 0,
    replay: [],
    replayMode: null,
    celebrateTimer: 0,
    lastScorer: null,
    halfSeconds: settings.halfSeconds,
    difficulty: settings.difficulty,
    night: settings.night,
    rain: settings.rain,
    cupRound: cupRound || 0,
    cup: null,
    winner: null,
    endReason: "",
    seed: rng ? 1 : 1,
    elapsed: 0,
    paused: false,
    shotMode: null,
    events: [],
  };
  match.controlledId = nearestOutfield(match, 0, match.ball.x, match.ball.y).id;
  placeForKickoff(match, 0);
  return match;
}

export function teamPlayers(match, teamId) {
  return match.players.filter((p) => p.team === teamId && p.onPitch && !p.sentOff);
}

export function playerById(match, id) {
  return match.players.find((p) => p.id === id) || null;
}

export function keeperOf(match, teamId) {
  return match.players.find((p) => p.team === teamId && p.role === "GK" && p.onPitch) || null;
}

export function nearestOutfield(match, teamId, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const p of teamPlayers(match, teamId)) {
    if (p.role === "GK") continue;
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export function goalX(match, teamId, defending) {
  const dir = match.attackDir[teamId];
  if (defending) return dir > 0 ? 0 : PITCH.length;
  return dir > 0 ? PITCH.length : 0;
}

export function placeForKickoff(match, kickoffTeam) {
  for (const p of match.players) {
    if (!p.onPitch) continue;
    const dir = match.attackDir[p.team];
    const slot = FORMATION_442[p.index];
    p.homeX = (dir > 0 ? slot.fx : 1 - slot.fx) * PITCH.length;
    p.homeY = (dir > 0 ? slot.fy : 1 - slot.fy) * PITCH.width;
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.face = dir > 0 ? 0 : Math.PI;
    p.slide = 0;
    p.celebrate = 0;
  }
  match.ball.x = PITCH.length / 2;
  match.ball.y = PITCH.width / 2;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.vz = 0;
  match.ball.owner = null;
  match.ball.shotBy = null;
  match.ball.passTarget = null;
  match.ball.offsideWatch = null;
  match.kickoffTeam = kickoffTeam;
  const taker = nearestOutfield(match, kickoffTeam, match.ball.x, match.ball.y);
  if (taker) {
    taker.x = match.ball.x - match.attackDir[kickoffTeam] * 0.8;
    taker.y = match.ball.y;
    match.ball.owner = taker.id;
  }
  match.restart = { type: "kickoff", team: kickoffTeam, x: match.ball.x, y: match.ball.y, takerId: taker ? taker.id : null };
  match.restartTimer = 0.7;
  match.phase = "restart";
}

export function swapSides(match) {
  match.attackDir = [-match.attackDir[0], -match.attackDir[1]];
  for (const p of match.players) {
    p.stamina = Math.min(1, p.stamina + 0.25);
  }
}

export function formatClock(match) {
  const totalGameSeconds = match.gameMinutes * 60;
  const mm = Math.floor(totalGameSeconds / 60);
  const ss = Math.floor(totalGameSeconds % 60);
  const base = String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
  if (match.stoppage > 0 && match.gameMinutes > MATCH.halfGameMinutes) {
    return base + " +" + match.stoppage + "'";
  }
  return base;
}

export function periodLabel(match) {
  if (match.shootout) return "PENALTIES";
  if (match.period === 1) return "1ST HALF";
  if (match.period === 2) return "2ND HALF";
  if (match.period === 3) return "EXTRA TIME";
  return "FULL TIME";
}

export function createCup(rng) {
  const names = ["Harbor City", "Northvale", "Ember Town", "Kingsport", "Aldermere", "Port Sable", "Westfield", "Millbrook"];
  return {
    round: 0,
    roundNames: ["Quarter-final", "Semi-final", "Final"],
    bracket: [
      [{ home: names[0], away: names[1], score: null }, { home: names[2], away: names[3], score: null },
       { home: names[4], away: names[5], score: null }, { home: names[6], away: names[7], score: null }],
      [{ home: "TBD", away: "TBD", score: null }, { home: "TBD", away: "TBD", score: null }],
      [{ home: "TBD", away: "TBD", score: null }],
    ],
    champion: null,
    playerAlive: true,
  };
}

export function simulateOtherCupTies(cup, rng, playerScore) {
  const round = cup.round;
  const ties = cup.bracket[round];
  ties.forEach((tie, i) => {
    if (i === 0) {
      tie.score = playerScore;
      return;
    }
    const homeGoals = rng.int(0, 3);
    let awayGoals = rng.int(0, 3);
    if (homeGoals === awayGoals) awayGoals += rng.chance(0.5) ? 1 : -1;
    if (awayGoals < 0) awayGoals = 1;
    tie.score = [homeGoals, awayGoals];
  });
  const winners = ties.map((tie) => (tie.score[0] > tie.score[1] ? tie.home : tie.away));
  if (round === 0) {
    cup.bracket[1][0].home = winners[0];
    cup.bracket[1][0].away = winners[1];
    cup.bracket[1][1].home = winners[2];
    cup.bracket[1][1].away = winners[3];
  } else if (round === 1) {
    cup.bracket[2][0].home = winners[0];
    cup.bracket[2][0].away = winners[1];
  } else {
    cup.champion = winners[0];
  }
  cup.playerAlive = winners[0] === TEAMS[0].name;
  return cup.playerAlive;
}

export function recordEvent(match, text) {
  match.events.push({ minute: Math.floor(match.gameMinutes), text });
  if (match.events.length > 24) match.events.shift();
}

export function say(match, text, seconds) {
  match.commentary = text;
  match.commentaryTimer = seconds || 5;
}

export function banner(match, text, seconds) {
  match.message = text;
  match.messageTimer = seconds || 2.4;
}
