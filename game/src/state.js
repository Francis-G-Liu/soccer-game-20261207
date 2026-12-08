// state.js — match state creation, formations, kickoff resets and cup bracket data.
import { PITCH, TEAMS, DIFFICULTIES, makeRng, clamp } from "./config.js";
import { formationSlots } from "./tactics.js";
import { createTutorial } from "./tutorial.js";

export function formationPoint(team, slot, half) {
  // Team 0 attacks +x in the first half; sides switch after half time.
  const attacksRight = (team === 0) === (half === 1);
  const nx = attacksRight ? slot.x : 1 - slot.x;
  return { x: nx * PITCH.w, y: slot.y * PITCH.h, attacksRight };
}

export function makePlayers(teamIdx, half, formationName) {
  const slots = formationSlots(formationName);
  return slots.map((slot, i) => {
    const p = formationPoint(teamIdx, slot, half);
    return {
      id: teamIdx * 11 + i, team: teamIdx, slot: i, role: slot.role, num: slot.num, name: slot.name,
      x: p.x, y: p.y, vx: 0, vy: 0, tx: p.x, ty: p.y, face: p.attacksRight ? 0 : Math.PI,
      stamina: 1, yellow: 0, sentOff: false, onPitch: true, react: 0, dive: 0,
      rating: 6.0, goals: 0, assists: 0, runPhase: 0, celebrate: 0,
      baseSpeed: slot.role === "GK" ? 205 : slot.role === "ST" ? 252 : 238,
    };
  });
}

export function createState(settings) {
  const rng = makeRng(settings.seed || 20261208);
  const formations = [settings.formation || "442", settings.awayFormation || "442"];
  const state = {
    settings,
    rng,
    diff: DIFFICULTIES[settings.difficulty] || DIFFICULTIES.pro,
    teams: [TEAMS[settings.homeTeam], TEAMS[settings.awayTeam]],
    formations,
    tactics: [settings.tactic || "balanced", "balanced"],
    players: [...makePlayers(0, 1, formations[0]), ...makePlayers(1, 1, formations[1])],
    ball: { x: PITCH.w / 2, y: PITCH.h / 2, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: 0, curve: 0, passTarget: null, shotBy: null, offsideCheck: null, lastPasser: null, rot: 0, header: false },
    ballTrail: [],
    score: [0, 0],
    half: 1,
    clockMin: 0,
    stoppage: 1 + Math.floor(rng() * 3),
    phase: "kickoff", // kickoff | play | setpiece | goal | replay | halftime | shootout | fulltime
    phaseT: 0,
    setpiece: null,
    wall: [],
    stats: { poss: [0, 0], shots: [0, 0], target: [0, 0], fouls: [0, 0], corners: [0, 0], cards: [0, 0] },
    momentum: 0,
    crowd: 0.3,
    commentary: { queue: [], current: "Welcome to Aurora League — a full championship match awaits!", t: 4 },
    timeline: [],
    subsLeft: [3, 3],
    subsUsed: [[], []],
    controlled: 9,
    charge: 0,
    charging: false,
    aimY: 0,
    mouseAim: null,
    banner: "",
    bannerT: 0,
    log: "Kick-off! Move with WASD, pass with J.",
    replayBuf: [],
    replayIdx: 0,
    particles: [],
    shootout: null,
    kickoffTeam: 0,
    goldenGoal: false,
    events: [],
    testFlags: {},
    tutorial: createTutorial(),
    tutorialEvents: {},
    celebration: null,
    netRipple: null,
    shake: 0,
    counterPress: { team: -1, until: 0 },
    advantageT: 0,
    motm: null,
    aiSubDone: { half: false, late: false },
    lastOwnerTeam: -1,
    goalFlashT: 0,
  };
  resetKickoff(state, 0);
  return state;
}

export function attacksRight(state, team) {
  return (team === 0) === (state.half === 1 || state.phase === "shootout");
}

export function resetKickoff(state, teamWithBall) {
  state.players = [...makePlayers(0, state.half, state.formations[0]), ...makePlayers(1, state.half, state.formations[1])];
  // Preserve cards, stamina, ratings and substitutions across kickoffs.
  if (state._keep) {
    for (const p of state.players) {
      const old = state._keep.find((o) => o.id === p.id);
      if (old) {
        p.yellow = old.yellow; p.sentOff = old.sentOff; p.onPitch = old.onPitch; p.stamina = old.stamina;
        p.rating = old.rating; p.goals = old.goals; p.assists = old.assists;
      }
    }
  }
  state.ball = { x: PITCH.w / 2, y: PITCH.h / 2, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: teamWithBall, curve: 0, passTarget: null, shotBy: null, offsideCheck: null, lastPasser: null, rot: 0, header: false };
  state.ballTrail = [];
  const taker = state.players.find((p) => p.team === teamWithBall && p.slot === 9);
  taker.x = PITCH.w / 2 - (attacksRight(state, teamWithBall) ? 14 : -14);
  taker.y = PITCH.h / 2;
  state.ball.owner = taker.id;
  state.controlled = teamWithBall === 0 ? taker.id : nearestPlayer(state, 0, state.ball.x, state.ball.y).id;
  state.phase = "kickoff";
  state.phaseT = 0;
  state.setpiece = null;
  state.wall = [];
  state.celebration = null;
  state.replayBuf = [];
}

export function snapshotPlayers(state) {
  state._keep = state.players.map((p) => ({
    id: p.id, yellow: p.yellow, sentOff: p.sentOff, onPitch: p.onPitch, stamina: p.stamina,
    rating: p.rating, goals: p.goals, assists: p.assists,
  }));
}

export function nearestPlayer(state, team, x, y, excludeGK = false) {
  let best = null, bd = Infinity;
  for (const p of state.players) {
    if (p.team !== team || !p.onPitch || p.sentOff) continue;
    if (excludeGK && p.role === "GK") continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export function playerById(state, id) { return state.players.find((p) => p.id === id) || null; }

export function makeCup(homeTeamIdx, rng) {
  const ids = [0, 1, 2, 3, 4, 5, 6, 7];
  const others = ids.filter((i) => i !== homeTeamIdx);
  const order = [homeTeamIdx, others[0], others[1], others[2], others[3], others[4], others[5], others[6]];
  const ties = [];
  for (let i = 0; i < 4; i++) ties.push({ round: 0, a: order[i * 2], b: order[i * 2 + 1], score: null, winner: null });
  return { round: 0, ties, champion: null, rngState: Math.floor(rng() * 1e9) };
}

export function simulateTie(cup, tie, rng) {
  const aGoals = Math.floor(rng() * 4), bGoals = Math.floor(rng() * 4);
  tie.score = [aGoals, bGoals];
  tie.winner = aGoals === bGoals ? (rng() < 0.5 ? tie.a : tie.b) : (aGoals > bGoals ? tie.a : tie.b);
  if (aGoals === bGoals) tie.pens = true;
  return tie;
}

export function advanceCup(cup, rng) {
  const roundTies = cup.ties.filter((t) => t.round === cup.round);
  if (roundTies.some((t) => t.winner === null)) return false;
  if (cup.round >= 2) { cup.champion = roundTies[0].winner; return true; }
  cup.round += 1;
  for (let i = 0; i < roundTies.length; i += 2) {
    cup.ties.push({ round: cup.round, a: roundTies[i].winner, b: roundTies[i + 1].winner, score: null, winner: null });
  }
  return true;
}

export function clockLabel(state) {
  const base = state.half === 1 ? 0 : 45;
  const m = Math.floor(state.clockMin);
  if (m >= 45) return `${base + 45}+${Math.min(state.stoppage, m - 44)}'`;
  return `${base + m}'`;
}

export function inStoppage(state) {
  return Math.floor(state.clockMin) >= 45;
}

export function pushEvent(state, text) {
  state.log = text;
  state.events.push(text);
  if (state.events.length > 40) state.events.shift();
}

// The match timeline shown beside the stats: goals, cards, subs, penalties.
export function pushTimeline(state, kind, text) {
  state.timeline.push({ min: clockLabel(state), kind, text });
  if (state.timeline.length > 30) state.timeline.shift();
}

export function showBanner(state, text, secs = 1.6) {
  state.banner = text;
  state.bannerT = secs;
}

export function clampToPitch(p, margin = 14) {
  p.x = clamp(p.x, -30, PITCH.w + 30);
  p.y = clamp(p.y, margin, PITCH.h - margin);
}

// Live player ratings: goals, assists, saves and tackles lift a rating;
// fouls and cards drag it down. Man of the match is the highest at full time.
export function adjustRating(state, player, delta) {
  if (!player) return;
  player.rating = clamp(player.rating + delta, 3, 10);
}

export function computeManOfMatch(state) {
  let best = null;
  for (const p of state.players) {
    if (!best || p.rating > best.rating) best = p;
  }
  state.motm = best ? { id: best.id, team: best.team, num: best.num, name: best.name, rating: best.rating } : null;
  return state.motm;
}
