// Match state for Floodlight Final II: players, ball, clock, cup bracket,
// replay buffer and saved settings. Simulation modules mutate this state;
// the renderer only reads it. New in this edition: keeper dive state, a
// crowd-energy meter that drives the Mexican wave, and a replay ring buffer
// that feeds the slow-motion goal replay.

import { FORMATION_442, MATCH, PITCH, TEAMS } from "./config.js";

const SETTINGS_KEY = "floodlight-final-settings-v10";

export function loadSettings() {
  const fallback = { difficulty: "pro", halfSeconds: 120, night: true, rain: false, muted: false, cup: true };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...fallback };
    return { ...fallback, ...JSON.parse(raw) };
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
    thinkTimer: (index * 0.037) % 0.3,
    runPhase: index * 1.7,
    // Keeper-only dive state (ignored for outfield players).
    dive: 0, // 0 standing .. 1 fully stretched
    diveDirY: 0, // -1 dive toward low y, +1 toward high y
    diveTimer: 0,
    diveCooldown: 0,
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
      shotPower: 0,
      passTarget: null,
      passFrom: null,
      offsideWatch: null,
      spin: 0,
    },
    attackDir: attackDirs,
    kickoffTeam: 0,
    restart: null,
    restartTimer: 0,
    advantage: null,
    message: "",
    messageTimer: 0,
    commentary: "Welcome to Floodlight Final II. Press Enter to kick off.",
    commentaryTimer: 0,
    stats: [
      { possession: 0, shots: 0, onTarget: 0, fouls: 0, corners: 0, passes: 0, saves: 0 },
      { possession: 0, shots: 0, onTarget: 0, fouls: 0, corners: 0, passes: 0, saves: 0 },
    ],
    momentum: 0,
    crowdEnergy: 0.35, // 0 quiet .. 1 full Mexican wave
    crowdWave: 0, // phase of the wave sweeping the stands
    subsUsed: [0, 0],
    bench: [[], []],
    humanTeam: 0,
    controlledId: null,
    charge: 0,
    chargeActive: false,
    pressCall: 0,
    replay: [],
    replayMode: null, // { timer, frames } while the slow-mo replay plays
    celebrateTimer: 0,
    lastScorer: null,
    halfSeconds: settings.halfSeconds,
    difficulty: settings.difficulty,
    night: settings.night,
    rain: settings.rain,
    paused: false,
    elapsed: 0,
    winner: null,
    events: [],
    cup: null,
    cupRound: cupRound || 0,
    rng: rng || null,
    attract: false, // true while the title screen runs an AI-vs-AI demo
  };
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
  let bestD = Infinity;
  for (const p of teamPlayers(match, teamId)) {
    if (p.role === "GK") continue;
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) {
      bestD = d;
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
  match.kickoffTeam = kickoffTeam;
  for (const p of match.players) {
    const dir = match.attackDir[p.team];
    const slot = FORMATION_442[p.index];
    const fx = dir > 0 ? slot.fx : 1 - slot.fx;
    const fy = dir > 0 ? slot.fy : 1 - slot.fy;
    p.homeX = fx * PITCH.length;
    p.homeY = fy * PITCH.width;
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.face = dir > 0 ? 0 : Math.PI;
    p.dive = 0;
    p.diveTimer = 0;
  }
  const taker = match.players.find((p) => p.team === kickoffTeam && p.index === 9);
  if (taker) {
    taker.x = PITCH.length / 2 - match.attackDir[kickoffTeam] * 0.8;
    taker.y = PITCH.width / 2;
  }
  match.ball.x = PITCH.length / 2;
  match.ball.y = PITCH.width / 2;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  match.ball.vz = 0;
  match.ball.owner = taker ? taker.id : null;
  match.ball.shotBy = null;
  match.ball.passTarget = null;
  match.ball.offsideWatch = null;
  match.restart = { type: "kickoff", team: kickoffTeam, x: PITCH.length / 2, y: PITCH.width / 2 };
  match.restartTimer = 0.9;
  match.phase = "restart";
}

export function swapSides(match) {
  match.attackDir = [-match.attackDir[0], -match.attackDir[1]];
  for (const p of match.players) {
    p.x = PITCH.length - p.x;
    p.y = PITCH.width - p.y;
    p.homeX = PITCH.length - p.homeX;
    p.homeY = PITCH.width - p.homeY;
    p.vx = -p.vx;
    p.vy = -p.vy;
    p.face += Math.PI;
  }
  match.ball.x = PITCH.length - match.ball.x;
  match.ball.y = PITCH.width - match.ball.y;
}

export function formatClock(match) {
  const total = Math.max(0, Math.floor(match.gameMinutes));
  const mm = String(Math.min(total, 99)).padStart(2, "0");
  const ss = String(Math.floor((match.gameMinutes - Math.floor(match.gameMinutes)) * 60)).padStart(2, "0");
  let label = mm + ":" + ss;
  if (match.period === 1 && match.gameMinutes > 45) label = "45+" + Math.min(Math.floor(match.gameMinutes - 45 + 1), 9);
  if (match.period === 2 && match.gameMinutes > 90) label = "90+" + Math.min(Math.floor(match.gameMinutes - 90 + 1), 9);
  if (match.period === 3) label = "ET " + mm + ":" + ss;
  return label;
}

export function periodLabel(match) {
  if (match.phase === "shootout") return "PENALTIES";
  if (match.period === 1) return "1ST HALF";
  if (match.period === 2) return "2ND HALF";
  if (match.period === 3) return "EXTRA TIME";
  return "FULL TIME";
}

export function createCup(rng) {
  const others = ["Northvale", "Kingsport", "Aldermere", "Port Sable", "Westfield", "Millbrook"];
  const shuffled = others.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return {
    round: 0,
    roundNames: ["Quarter-final", "Semi-final", "Final"],
    bracket: [
      [{ home: "Harbor City", away: shuffled[0], score: null }, { home: shuffled[1], away: shuffled[2], score: null }, { home: shuffled[3], away: shuffled[4], score: null }, { home: shuffled[5], away: "Ember Town", score: null }],
      [{ home: "Harbor City", away: "TBD", score: null }, { home: "TBD", away: "TBD", score: null }],
      [{ home: "Harbor City", away: "TBD", score: null }],
    ],
    playerAlive: true,
    champion: null,
  };
}

export function simulateOtherCupTies(cup, rng, playerScore) {
  const round = cup.round;
  const ties = cup.bracket[round];
  ties[0].score = playerScore.slice();
  const winners = [playerScore[0] >= playerScore[1] ? ties[0].home : ties[0].away];
  cup.playerAlive = winners[0] === "Harbor City";
  for (let i = 1; i < ties.length; i++) {
    const a = rng.int(0, 3);
    const b = rng.int(0, 3);
    ties[i].score = a === b ? [a + 1, b] : [a, b];
    winners.push(ties[i].score[0] > ties[i].score[1] ? ties[i].home : ties[i].away);
  }
  if (round === 2) {
    cup.champion = winners[0];
    return;
  }
  const next = cup.bracket[round + 1];
  for (let i = 0; i < next.length; i++) {
    next[i].home = winners[i * 2] || "TBD";
    next[i].away = winners[i * 2 + 1] || "TBD";
    if (next[i].home !== "Harbor City" && next[i].away === "Harbor City") {
      const tmp = next[i].home;
      next[i].home = next[i].away;
      next[i].away = tmp;
    }
  }
  if (!cup.playerAlive) cup.champion = winners[0];
}

export function recordEvent(match, text) {
  match.events.push({ minute: Math.floor(match.gameMinutes), text });
  if (match.events.length > 12) match.events.shift();
}

export function say(match, text, seconds) {
  match.commentary = text;
  match.commentaryTimer = seconds || 4;
}

export function banner(match, text, seconds) {
  match.message = text;
  match.messageTimer = seconds || 2.4;
}

export { TEAMS, MATCH };
