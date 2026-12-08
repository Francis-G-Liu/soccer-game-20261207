// Screenshot staging for Floodlight Final II.
// ?shot=play|start|goal|end freezes a composed moment so the four hand-in
// screenshots are real renders of this exact build. Every staged frame
// keeps both goals, the scorebug and the clock in view.

import { PITCH } from "./config.js";
import { giveBall } from "./physics.js";
import { banner, playerById, say, teamPlayers } from "./state.js";

function place(match, team, index, x, y, face) {
  const p = match.players.find((pl) => pl.team === team && pl.index === index);
  if (!p) return null;
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  if (face !== undefined) p.face = face;
  return p;
}

function attackingScene(match) {
  // Harbor City break forward: carrier wide, runner in behind, keeper set.
  match.phase = "play";
  match.period = 2;
  match.gameMinutes = 67.4;
  match.score = [2, 1];
  match.stats[0].possession = 210;
  match.stats[1].possession = 150;
  match.stats[0].shots = 9;
  match.stats[1].shots = 6;
  match.stats[0].saves = 3;
  match.stats[1].saves = 4;
  match.momentum = 0.42;
  match.crowdEnergy = 0.72;
  const carrier = place(match, 0, 9, 76, 26, 0.35);
  place(match, 0, 10, 84, 44, 0.1);
  place(match, 0, 7, 66, 14, 0.4);
  place(match, 0, 8, 68, 54, -0.3);
  place(match, 0, 5, 58, 8, 0.2);
  place(match, 0, 6, 60, 34, 0.15);
  place(match, 0, 1, 38, 10, 0.2);
  place(match, 0, 2, 34, 26, 0.1);
  place(match, 0, 3, 34, 42, -0.1);
  place(match, 0, 4, 38, 58, -0.2);
  place(match, 0, 0, 4, 34, 0);
  const keeper = place(match, 1, 0, 100.6, 32.5, Math.PI);
  if (keeper) {
    keeper.dive = 0.55;
    keeper.diveDirY = -1;
    keeper.diveTimer = 0.2;
  }
  place(match, 1, 2, 88, 30, Math.PI + 0.3);
  place(match, 1, 3, 89, 40, Math.PI - 0.2);
  place(match, 1, 1, 86, 16, Math.PI + 0.4);
  place(match, 1, 4, 86, 52, Math.PI - 0.4);
  place(match, 1, 6, 72, 32, Math.PI);
  place(match, 1, 7, 70, 44, Math.PI + 0.2);
  place(match, 1, 5, 64, 20, Math.PI - 0.3);
  place(match, 1, 8, 62, 50, Math.PI + 0.3);
  place(match, 1, 9, 52, 28, Math.PI);
  place(match, 1, 10, 54, 40, Math.PI);
  if (carrier) {
    giveBall(match, carrier);
    match.ball.x = carrier.x + 1.1;
    match.ball.y = carrier.y + 0.4;
    match.controlledId = carrier.id;
    match.chargeActive = true;
    match.charge = 0.68;
  }
  say(match, "Harbor City break! The keeper spreads himself — shot incoming!", 9);
  return carrier;
}

export function stageShot(match, shot) {
  match.attract = false;
  if (shot === "start") {
    match.phase = "play";
    match.gameMinutes = 0.2;
    match.score = [0, 0];
    const taker = teamPlayers(match, 0).find((p) => p.index === 9);
    if (taker) giveBall(match, taker);
    banner(match, "KICK-OFF", 9);
    say(match, "Under the floodlights: Harbor City v Ember Town. Press Enter to play.", 9);
    return;
  }
  if (shot === "play") {
    attackingScene(match);
    return;
  }
  if (shot === "goal") {
    const carrier = attackingScene(match);
    match.score = [3, 1];
    match.gameMinutes = 67.6;
    match.chargeActive = false;
    match.ball.owner = null;
    match.ball.x = PITCH.length - 0.8;
    match.ball.y = PITCH.width / 2 - 2.2;
    match.ball.z = 0.6;
    const keeper = playerById(match, 100);
    if (keeper) {
      keeper.x = 102.2;
      keeper.y = 30.6;
      keeper.dive = 1;
      keeper.diveDirY = -1;
    }
    for (const p of teamPlayers(match, 0)) p.celebrate = 2.4;
    match.phase = "celebrate";
    match.celebrateTimer = 9;
    match.lastScorer = carrier;
    banner(match, "GOAL! HARBOR CITY", 9);
    say(match, "Curled beyond the dive! 3-1, and the wave rolls around the ground!", 9);
    match.crowdEnergy = 1;
    return;
  }
  if (shot === "end") {
    match.phase = "fulltime";
    match.period = 2;
    match.gameMinutes = 90;
    match.score = [3, 1];
    match.winner = 0;
    match.stats[0].possession = 320;
    match.stats[1].possession = 240;
    match.stats[0].shots = 14;
    match.stats[1].shots = 9;
    match.stats[0].onTarget = 8;
    match.stats[1].onTarget = 4;
    match.stats[0].saves = 3;
    match.stats[1].saves = 5;
    match.stats[0].corners = 6;
    match.stats[1].corners = 3;
    match.stats[0].fouls = 8;
    match.stats[1].fouls = 11;
    match.stats[0].passes = 212;
    match.stats[1].passes = 168;
    match.events = [
      { minute: 23, text: "Goal for Harbor City (1-0)" },
      { minute: 51, text: "Goal for Ember Town (1-1)" },
      { minute: 67, text: "Goal for Harbor City (3-1)" },
      { minute: 90, text: "Full time: 3-1" },
    ];
    const taker = teamPlayers(match, 0).find((p) => p.index === 9);
    if (taker) giveBall(match, taker);
    say(match, "Full time under the lights. What a final.", 9);
  }
}
