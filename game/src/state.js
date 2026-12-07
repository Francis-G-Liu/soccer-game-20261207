// Match state: builds teams and players, owns the score, clock, stats and phase machine data.
import { FORMATION, FIRST_NAMES, LAST_NAMES, PITCH, TIMING, LIMITS } from "./config.js";

let nameCursor = 0;
function nextName(rng) {
  nameCursor = (nameCursor + 7) % (FIRST_NAMES.length * LAST_NAMES.length);
  const f = FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)];
  const l = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)];
  return f + " " + l;
}

export function makeRng(seed) {
  let s = (seed >>> 0) || 123456789;
  return function rng() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makePlayer(teamIdx, spot, num, rng, bench) {
  return {
    team: teamIdx,
    num,
    name: nextName(rng),
    role: spot.role,
    home: { x: spot.x, y: spot.y },
    x: 0, y: 0, vx: 0, vy: 0,
    face: 1,
    speed: spot.role === "GK" ? 6.4 : 7.2 + rng() * 1.3,
    stamina: 1,
    yellows: 0,
    sentOff: false,
    onPitch: !bench,
    kickCooldown: 0,
    tackleCooldown: 0,
    stumble: 0,
    diveT: 0,
    diveDir: 0,
    target: { x: 0, y: 0 },
    aiThink: rng() * 0.3,
  };
}

export function buildTeam(teamIdx, rng) {
  const players = FORMATION.map((spot, i) => makePlayer(teamIdx, spot, i + 1, rng, false));
  const benchSpots = [FORMATION[9], FORMATION[6], FORMATION[2], FORMATION[5], FORMATION[10]];
  const bench = benchSpots.map((spot, i) => makePlayer(teamIdx, spot, 12 + i, rng, true));
  return { players, bench, subsUsed: 0 };
}

export function createMatch(opts) {
  const rng = makeRng(opts.seed || 20261207);
  const teams = [buildTeam(0, rng), buildTeam(1, rng)];
  return {
    rng,
    mode: opts.mode, // "quick" | "cup"
    cupRound: opts.cupRound || 0,
    cupResults: opts.cupResults || [], // finished cup rounds, for the bracket
    cupRecorded: false,
    difficulty: opts.difficulty,
    weather: opts.weather || "clear", // "clear" | "rain" | "floodlit"
    teamIdx: [opts.playerTeam, opts.opponentTeam],
    humanTeam: 0,
    teams,
    score: [0, 0],
    pensScore: [0, 0],
    pensTaken: [[], []],
    half: 1,
    clock: 0, // seconds of real play elapsed in this period
    periodLength: TIMING.halfSeconds,
    addedReal: 0, // stoppage time accrued this period, real seconds
    momentum: 0, // -1 (away pressure) .. +1 (home pressure)
    golden: false,
    phase: "kickoff", // kickoff | play | goal | replay | setpiece | halftime | pens | fulltime
    phaseT: 0,
    attackDir: [1, -1], // team 0 attacks +x in the first half
    ball: { x: PITCH.width / 2, y: PITCH.height / 2, vx: 0, vy: 0, z: 0, vz: 0, curve: 0, owner: null, lastTouch: 0, looseT: 0 },
    active: null, // the human-controlled player
    charge: 0,
    charging: false,
    chargeCurl: 0,
    stats: [
      { shots: 0, onTarget: 0, fouls: 0, corners: 0, possession: 0, passes: 0, tackles: 0 },
      { shots: 0, onTarget: 0, fouls: 0, corners: 0, possession: 0, passes: 0, tackles: 0 },
    ],
    setpiece: null, // { kind, team, x, y, taker }
    lastPass: null, // { team, x, fromX, time } for offside judgement
    replayBuf: [],
    replayT: 0,
    scorer: null,
    message: "",
    pens: null,
    winner: null,
    ended: false,
    kickoffTeam: 0,
    kickoffWait: TIMING.kickoffSeconds, // brisk after a goal, see resetKickoff
    aimY: 0, // live shot aim while charging, for the aim arrow
    passFlash: null, // { x, y, t, through } marker where the last pass is headed
    trail: [], // recent ball positions for the speed streak
    fx: [], // confetti particles after a goal
    shake: 0, // small camera shake on goals and posts
    crowdExcitement: 0, // 0..1, lifts the crowd after a goal or a big save
    coach: { seen: {}, current: null, t: 0 }, // one-line first-touch hints
    camera: { x: PITCH.width / 2, y: PITCH.height / 2, zoom: 1, wide: 1 },
    paused: false,
    statsOpen: false,
    time: 0,
  };
}

// Stoppage time: goals and set pieces add real seconds to the period, capped,
// and the clock shows them as 45+2 once regulation time is up.
export function accrueAddedTime(match, seconds) {
  match.addedReal = Math.min(TIMING.addedCapSeconds, (match.addedReal || 0) + seconds);
  return match.addedReal;
}

export function periodEndReal(match) {
  return match.periodLength + (match.addedReal || 0);
}

export function addedMinutes(match) {
  const over = match.clock - match.periodLength;
  if (over <= 0) return 0;
  const minutesPerSecond = (match.golden ? 5 : 45) / match.periodLength;
  return Math.max(1, Math.ceil(over * minutesPerSecond));
}

export function spawnGoalConfetti(match, scoringTeam) {
  const gx = match.attackDir[scoringTeam] > 0 ? PITCH.width : 0;
  const cy = PITCH.height / 2;
  const colours = ["#ffd94d", "#ffffff", "#7ee787", "#ff8fa3", "#90caf9"];
  for (let i = 0; i < 70; i++) {
    const a = match.rng() * Math.PI * 2;
    const sp = 3 + match.rng() * 9;
    match.fx.push({
      x: gx + (match.rng() - 0.5) * 4, y: cy + (match.rng() - 0.5) * 8,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2,
      t: 0, life: 1.4 + match.rng() * 1.6,
      colour: colours[i % colours.length], spin: match.rng() * 6.28,
    });
  }
  if (match.fx.length > 220) match.fx.splice(0, match.fx.length - 220);
  match.crowdExcitement = 1;
  match.shake = Math.max(match.shake, 0.45);
}

export function onPitchPlayers(match, team) {
  return match.teams[team].players.filter((p) => p.onPitch && !p.sentOff);
}

export function allOnPitch(match) {
  return [...onPitchPlayers(match, 0), ...onPitchPlayers(match, 1)];
}

export function goalX(match, team) {
  // The goal this team attacks.
  return match.attackDir[team] > 0 ? PITCH.width : 0;
}

export function ownGoalX(match, team) {
  return match.attackDir[team] > 0 ? 0 : PITCH.width;
}

export function homeSpot(match, player) {
  const dir = match.attackDir[player.team];
  const fx = dir > 0 ? player.home.x : 1 - player.home.x;
  return { x: fx * PITCH.width, y: player.home.y * PITCH.height };
}

export function resetKickoff(match, kickoffTeam, quick) {
  match.kickoffTeam = kickoffTeam;
  match.kickoffWait = quick ? TIMING.quickKickoffSeconds : TIMING.kickoffSeconds;
  match.passFlash = null;
  match.trail = [];
  match.ball.x = PITCH.width / 2;
  match.ball.y = PITCH.height / 2;
  match.ball.vx = 0; match.ball.vy = 0; match.ball.z = 0; match.ball.vz = 0; match.ball.curve = 0;
  match.ball.owner = null;
  match.ball.lastTouch = kickoffTeam;
  match.lastPass = null;
  for (const team of [0, 1]) {
    const list = onPitchPlayers(match, team);
    list.forEach((p, i) => {
      const spot = homeSpot(match, p);
      p.x = spot.x; p.y = spot.y; p.vx = 0; p.vy = 0; p.stumble = 0; p.diveT = 0;
      p.face = match.attackDir[team];
    });
    // Two forwards stand at the centre spot for the team kicking off.
    if (team === kickoffTeam) {
      const fwds = list.filter((p) => p.role === "ST");
      fwds.forEach((p, i) => {
        p.x = PITCH.width / 2 - match.attackDir[team] * 1.2;
        p.y = PITCH.height / 2 + (i === 0 ? -1.4 : 1.4);
      });
    }
  }
  match.phase = "kickoff";
  match.phaseT = 0;
  match.camera.wide = 1;
}

export function clockLabel(match) {
  const periodMinutes = match.golden ? 5 : 45;
  const base = match.golden ? 90 : (match.half - 1) * 45;
  const added = addedMinutes(match);
  if (added > 0) return (base + periodMinutes) + "+" + added;
  const frac = Math.min(1, match.clock / match.periodLength);
  const total = base + frac * periodMinutes;
  const m = Math.floor(total);
  const s = Math.floor((total - m) * 60);
  return m + ":" + String(s).padStart(2, "0");
}

export function clockIsLate(match) {
  // Last five match-minutes of the period (or any added time): clock turns amber.
  if (addedMinutes(match) > 0) return true;
  const periodMinutes = match.golden ? 5 : 45;
  const remaining = (1 - match.clock / match.periodLength) * periodMinutes;
  return match.phase === "play" && remaining <= 5;
}

export function phaseLabel(match) {
  if (match.phase === "pens") return "Penalties";
  if (match.golden) return "Golden Goal";
  if (match.phase === "fulltime") return "Full Time";
  if (match.phase === "halftime") return "Half Time";
  return match.half === 1 ? "1st Half" : "2nd Half";
}

export function subsLeft(match, team) {
  return LIMITS.maxSubs - match.teams[team].subsUsed;
}
