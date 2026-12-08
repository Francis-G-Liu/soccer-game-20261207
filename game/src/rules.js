// rules.js — offside, fouls, cards, set pieces (with free-kick walls) and substitutions.
import { PITCH, clamp, dist } from "./config.js";
import { attacksRight, playerById, nearestPlayer, pushEvent, showBanner, snapshotPlayers, pushTimeline, adjustRating } from "./state.js";
import { pushCommentary, exciteCrowd } from "./commentary.js";

export function secondLastDefenderX(state, defendingTeam) {
  const right = attacksRight(state, 1 - defendingTeam); // direction attackers run
  const xs = state.players
    .filter((p) => p.team === defendingTeam && p.onPitch && !p.sentOff)
    .map((p) => p.x)
    .sort((a, b) => (right ? b - a : a - b));
  return xs.length > 1 ? xs[1] : xs[0];
}

export function isOffsidePosition(state, receiver) {
  const team = receiver.team;
  const right = attacksRight(state, team);
  const inOppHalf = right ? receiver.x > PITCH.w / 2 : receiver.x < PITCH.w / 2;
  if (!inOppHalf) return false;
  const line = secondLastDefenderX(state, 1 - team);
  return right ? receiver.x > line + 4 : receiver.x < line - 4;
}

// A defensive wall for free kicks within shooting range: three defenders
// line up between the ball and the goal, shoulder to shoulder.
export function buildWall(state, defendingTeam, bx, by) {
  const gx = defendingTeamOfGoal(state, "left") === defendingTeam ? 0 : PITCH.w;
  const distGoal = Math.abs(gx - bx);
  state.wall = [];
  if (distGoal > 320) return state.wall;
  const defenders = state.players
    .filter((p) => p.team === defendingTeam && p.onPitch && !p.sentOff && p.role !== "GK")
    .sort((a, b) => dist(a.x, a.y, bx, by) - dist(b.x, b.y, bx, by))
    .slice(0, 3);
  const ang = Math.atan2(PITCH.h / 2 - by, gx - bx);
  const wx = bx + Math.cos(ang) * 52;
  const wy = by + Math.sin(ang) * 52;
  const px = -Math.sin(ang), py = Math.cos(ang);
  defenders.forEach((p, i) => {
    p.x = clamp(wx + px * (i - 1) * 17, 12, PITCH.w - 12);
    p.y = clamp(wy + py * (i - 1) * 17, 12, PITCH.h - 12);
    p.vx = 0; p.vy = 0;
    p.face = Math.atan2(by - p.y, bx - p.x);
    state.wall.push(p.id);
  });
  if (state.wall.length === 3) state.testFlags.wall = true;
  return state.wall;
}

export function setupSetPiece(state, kind, team, x, y, note) {
  state.phase = "setpiece";
  state.phaseT = 0;
  state.setpiece = { kind, team, x: clamp(x, 8, PITCH.w - 8), y: clamp(y, 8, PITCH.h - 8), timer: 0, routine: "far" };
  state.ball.x = state.setpiece.x; state.ball.y = state.setpiece.y;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0;
  state.ball.owner = null; state.ball.passTarget = null; state.ball.shotBy = null;
  state.wall = [];
  const taker = kind === "goalkick"
    ? state.players.find((p) => p.team === team && p.role === "GK")
    : nearestPlayer(state, team, x, y, true);
  if (taker) {
    taker.x = state.setpiece.x - (attacksRight(state, team) ? 16 : -16);
    taker.y = state.setpiece.y;
    if (team === 0) state.controlled = taker.id;
  }
  if (kind === "freekick") buildWall(state, 1 - team, state.setpiece.x, state.setpiece.y);
  pushEvent(state, note);
  showBanner(state, note.split("—")[0].trim().toUpperCase(), 1.2);
}

export function decideOutOfBounds(state) {
  const b = state.ball;
  const last = b.lastTouch;
  if (b.y < 0 || b.y > PITCH.h) {
    const team = 1 - last;
    setupSetPiece(state, "throwin", team, clamp(b.x, 20, PITCH.w - 20), b.y < 0 ? 6 : PITCH.h - 6,
      `Throw-in — ${state.teams[team].name} ball. Press J to throw.`);
    return true;
  }
  if (b.x < 0 || b.x > PITCH.w) {
    const goalTeam = defendingTeamOfGoal(state, b.x < 0 ? "left" : "right");
    if (last === goalTeam) {
      const team = 1 - goalTeam;
      state.stats.corners[team] += 1;
      const cy = b.y < PITCH.h / 2 ? 8 : PITCH.h - 8;
      const cx = b.x < 0 ? 8 : PITCH.w - 8;
      setupSetPiece(state, "corner", team, cx, cy, `Corner — ${state.teams[team].name}. Aim with W/S: near or far post, then J.`);
      pushCommentary(state, "chance", state.teams[team].name);
    } else {
      setupSetPiece(state, "goalkick", goalTeam, goalTeamGoalX(state, goalTeam), PITCH.h / 2,
        `Goal kick — ${state.teams[goalTeam].name}. Press J to restart.`);
    }
    return true;
  }
  return false;
}

export function defendingTeamOfGoal(state, side) {
  // Team 0 defends the left goal in half 1, the right goal in half 2.
  const team0Left = state.half === 1;
  return side === "left" ? (team0Left ? 0 : 1) : (team0Left ? 1 : 0);
}

export function goalTeamGoalX(state, team) {
  const left = defendingTeamOfGoal(state, "left") === team;
  return left ? 46 : PITCH.w - 46;
}

export function inPenaltyBox(state, x, y, defendingTeam) {
  const left = defendingTeamOfGoal(state, "left") === defendingTeam;
  const inX = left ? x < PITCH.boxW : x > PITCH.w - PITCH.boxW;
  const inY = Math.abs(y - PITCH.h / 2) < PITCH.boxH / 2;
  return inX && inY;
}

export function issueCard(state, player, severe, sound) {
  player.yellow += severe ? 2 : 1;
  state.stats.cards[player.team] += 1;
  if (sound) sound.card();
  if (player.yellow >= 2) {
    player.sentOff = true;
    player.onPitch = false;
    player.x = -80; player.y = -80;
    if (state.ball.owner === player.id) state.ball.owner = null;
    adjustRating(state, player, -1.2);
    showBanner(state, "RED CARD!", 1.6);
    pushEvent(state, `Red card! ${state.teams[player.team].name} #${player.num} is sent off.`);
    pushTimeline(state, "red", `RED ${state.teams[player.team].short} #${player.num}`);
    pushCommentary(state, "card");
    state.testFlags.redCard = true;
    return "red";
  }
  adjustRating(state, player, -0.5);
  showBanner(state, "YELLOW CARD", 1.3);
  pushEvent(state, `Yellow card for ${state.teams[player.team].name} #${player.num}.`);
  pushTimeline(state, "yellow", `YEL ${state.teams[player.team].short} #${player.num}`);
  pushCommentary(state, "card");
  state.testFlags.yellowCard = true;
  return "yellow";
}

export function awardFoul(state, offender, victim, sound) {
  state.stats.fouls[offender.team] += 1;
  adjustRating(state, offender, -0.2);
  if (sound) sound.whistle(1);
  const severe = state.rng() < 0.18;
  const bookable = severe || state.rng() < 0.34;
  if (bookable) issueCard(state, offender, severe, sound);
  const penalty = inPenaltyBox(state, victim.x, victim.y, offender.team);
  state.testFlags.foul = true;
  if (penalty) {
    const team = victim.team;
    const spotX = defendingTeamOfGoal(state, "left") === offender.team ? 110 : PITCH.w - 110;
    setupSetPiece(state, "penalty", team, spotX, PITCH.h / 2,
      `Penalty — ${state.teams[team].name}! Hold L, aim, release to shoot.`);
    pushTimeline(state, "penalty", `PEN ${state.teams[team].short}`);
    pushCommentary(state, "penalty");
    exciteCrowd(state, 0.35);
    state.testFlags.penalty = true;
  } else {
    setupSetPiece(state, "freekick", victim.team, victim.x, victim.y,
      `Free kick — ${state.teams[victim.team].name}. J to pass, hold L to shoot over the wall.`);
    pushCommentary(state, "foul");
  }
}

export function callOffside(state, receiver, sound) {
  if (sound) sound.whistle(1);
  state.testFlags.offside = true;
  state.offsideLineX = secondLastDefenderX(state, 1 - receiver.team);
  state.offsideFlashT = 1.4;
  pushCommentary(state, "offside");
  setupSetPiece(state, "freekick", 1 - receiver.team, receiver.x, receiver.y,
    `Offside — ${state.teams[receiver.team].name} #${receiver.num} was beyond the last line.`);
}

export function makeSubstitution(state, team, sound) {
  if (state.subsLeft[team] <= 0) { pushEvent(state, "No substitutions left."); return false; }
  const candidates = state.players.filter((p) => p.team === team && p.onPitch && !p.sentOff && p.role !== "GK");
  if (!candidates.length) return false;
  candidates.sort((a, b) => a.stamina - b.stamina);
  const off = candidates[0];
  off.stamina = 1;
  off.yellow = 0;
  state.subsLeft[team] -= 1;
  state.subsUsed[team].push(off.num);
  if (sound) sound.whistle(1);
  pushEvent(state, `Substitution: fresh legs for ${state.teams[team].name} #${off.num}. ${state.subsLeft[team]} left.`);
  pushTimeline(state, "sub", `SUB ${state.teams[team].short} #${off.num}`);
  pushCommentary(state, "sub");
  showBanner(state, "SUBSTITUTION", 1.1);
  state.testFlags.substitution = true;
  snapshotPlayers(state);
  return true;
}

export function teamEnergy(state, team) {
  const ps = state.players.filter((p) => p.team === team && p.onPitch);
  if (!ps.length) return 0;
  return ps.reduce((s, p) => s + p.stamina, 0) / ps.length;
}
