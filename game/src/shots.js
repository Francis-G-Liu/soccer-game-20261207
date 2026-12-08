// Screenshot staging: ?shot=play|start|goal|end&seed=1 poses a real match moment.
// Every pose keeps the full pitch, both goals, the scoreboard and the clock in frame.

import { PITCH } from "./config.js";
import { placeForKickoff } from "./state.js";

function spreadIntoPlay(match, ballX, ballY, ownerTeam) {
  for (const p of match.players) {
    const dir = match.attackDir[p.team];
    const shift = (ballX - PITCH.length / 2) * 0.34;
    const jitterX = ((p.index * 7) % 5 - 2) * 0.8;
    const jitterY = ((p.index * 3) % 5 - 2) * 1.0 + (p.team === 1 ? 2.0 : -1.4);
    p.x = clampPitch(p.homeX + shift + (p.role === "ST" ? dir * 5 : 0) + jitterX);
    p.y = clampWidth(p.homeY + (ballY - PITCH.width / 2) * 0.16 + jitterY);
    p.face = dir > 0 ? 0 : Math.PI;
  }
  match.ball.x = ballX;
  match.ball.y = ballY;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.z = 0;
  const carrier = match.players
    .filter((p) => p.team === ownerTeam && p.role !== "GK")
    .sort((a, b) => Math.hypot(a.x - ballX, a.y - ballY) - Math.hypot(b.x - ballX, b.y - ballY))[0];
  if (carrier) {
    carrier.x = ballX - match.attackDir[ownerTeam] * 0.7;
    carrier.y = ballY;
    match.ball.owner = carrier.id;
    match.ball.lastTouchTeam = ownerTeam;
    match.ball.lastTouchPlayer = carrier.id;
    match.controlledId = carrier.id;
  }
  match.phase = "play";
  match.restart = null;
}

function clampPitch(x) {
  return Math.max(2, Math.min(PITCH.length - 2, x));
}
function clampWidth(y) {
  return Math.max(2, Math.min(PITCH.width - 2, y));
}

export function stageShot(match, shot) {
  match.shotMode = shot;
  match.night = true;
  match.rain = false;
  if (shot === "start") {
    match.score = [0, 0];
    match.period = 1;
    match.gameMinutes = 0;
    match.stoppage = 0;
    placeForKickoff(match, 0);
    match.phase = "play";
    match.restart = null;
    match.message = "";
    match.messageTimer = 0;
    match.commentary = "Kick-off under the floodlights. Harbor City in teal, Ember Town in amber.";
    match.stats[0] = { possession: 1, shots: 0, onTarget: 0, fouls: 0, corners: 0, passes: 0 };
    match.stats[1] = { possession: 1, shots: 0, onTarget: 0, fouls: 0, corners: 0, passes: 0 };
    match.momentum = 0;
    return;
  }
  if (shot === "play") {
    match.score = [1, 1];
    match.period = 2;
    match.gameMinutes = 63.4;
    match.stoppage = 0;
    spreadIntoPlay(match, 78, 30, 0);
    match.stats[0] = { possession: 62, shots: 7, onTarget: 4, fouls: 5, corners: 4, passes: 118 };
    match.stats[1] = { possession: 51, shots: 5, onTarget: 2, fouls: 7, corners: 2, passes: 97 };
    match.momentum = 0.45;
    match.message = "";
    match.messageTimer = 0;
    match.commentary = "Harbor build down the right. The through ball is on if the runner times it.";
    return;
  }
  if (shot === "goal") {
    match.score = [2, 1];
    match.period = 2;
    match.gameMinutes = 78.2;
    spreadIntoPlay(match, PITCH.length - 1.2, PITCH.width / 2 + 1.6, 0);
    match.ball.owner = null;
    match.ball.x = PITCH.length + 0.9;
    match.ball.y = PITCH.width / 2 + 1.8;
    match.ball.z = 0.7;
    const scorer = match.players.find((p) => p.team === 0 && p.role === "ST");
    if (scorer) {
      scorer.x = 99.5;
      scorer.y = 29;
      scorer.face = 0;
      match.controlledId = scorer.id;
    }
    const beatenKeeper = match.players.find((p) => p.team === 1 && p.role === "GK");
    if (beatenKeeper) {
      beatenKeeper.x = PITCH.length - 0.6;
      beatenKeeper.y = PITCH.width / 2 - 2.6;
    }
    for (const p of match.players) {
      if (p.team === 0) p.celebrate = 2.4;
    }
    match.phase = "celebrate";
    match.celebrateTimer = 3;
    match.message = "GOAL! HARBOR CITY";
    match.messageTimer = 3;
    match.stats[0] = { possession: 88, shots: 10, onTarget: 6, fouls: 6, corners: 5, passes: 164 };
    match.stats[1] = { possession: 74, shots: 8, onTarget: 4, fouls: 9, corners: 3, passes: 141 };
    match.momentum = 0.8;
    match.commentary = "Goal! Curled inside the far post and the home crowd erupts.";
    return;
  }
  if (shot === "end") {
    match.score = [2, 1];
    match.period = 2;
    match.gameMinutes = 90;
    match.stoppage = 3;
    spreadIntoPlay(match, 52, 36, 0);
    match.phase = "fulltime";
    match.winner = 0;
    match.endReason = "Full time.";
    match.message = "FULL TIME";
    match.messageTimer = 4;
    match.stats[0] = { possession: 102, shots: 11, onTarget: 6, fouls: 7, corners: 5, passes: 189 };
    match.stats[1] = { possession: 86, shots: 9, onTarget: 4, fouls: 11, corners: 3, passes: 163 };
    match.momentum = 0.35;
    match.commentary = "Full time: Harbor City 2, Ember Town 1. A cup classic under the lights.";
  }
}
