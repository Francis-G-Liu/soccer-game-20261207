// Screenshot staging and the built-in self-test: deterministic scenes for shots, scripted checks for validation.
import { PITCH } from "./config.js";
import { onPitchPlayers, resetKickoff } from "./state.js";
import { showBanner, onGoal, awardFoul, endPeriod, startSecondHalf, finishMatch } from "./rules.js";

function place(match, team, role, x, y, nth) {
  const list = onPitchPlayers(match, team).filter((p) => p.role === role);
  const p = list[nth || 0];
  if (p) { p.x = x; p.y = y; p.vx = 0; p.vy = 0; }
  return p;
}

export function stageShot(match, kind) {
  if (kind === "title") {
    match.titleMode = true;
    match.banner = null;
    resetKickoff(match, 0);
    return;
  }
  match.titleMode = false;
  if (kind === "play") {
    resetKickoff(match, 0);
    match.phase = "play";
    match.half = 2;
    match.clock = 18; // shows about 63 minutes
    match.score = [1, 1];
    match.stats[0] = { shots: 6, onTarget: 3, fouls: 4, corners: 2, possession: 420, passes: 88, tackles: 9 };
    match.stats[1] = { shots: 5, onTarget: 2, fouls: 5, corners: 1, possession: 380, passes: 76, tackles: 11 };
    // An attack building through midfield, wide camera so both goals read at a glance.
    const carrier = place(match, 0, "CM", 52, 30, 0);
    place(match, 0, "ST", 64, 26, 0);
    place(match, 0, "ST", 62, 42, 1);
    place(match, 0, "LM", 55, 12, 0);
    place(match, 0, "RM", 56, 56, 0);
    place(match, 1, "CB", 70, 32, 0);
    place(match, 1, "CB", 71, 40, 1);
    place(match, 1, "CM", 58, 36, 0);
    place(match, 1, "LB", 72, 16, 0);
    place(match, 1, "RB", 72, 54, 0);
    match.ball.x = 53.2; match.ball.y = 30.4;
    match.ball.owner = carrier;
    match.active = carrier;
    match.camera.x = PITCH.width / 2; match.camera.y = PITCH.height / 2; match.camera.wide = 1;
    showBanner(match, "", "");
    match.banner = null;
    return;
  }
  if (kind === "goal") {
    resetKickoff(match, 0);
    match.phase = "goal";
    match.phaseT = 0.4;
    match.half = 2;
    match.clock = 40;
    match.score = [2, 1];
    const scorer = place(match, 0, "ST", 96, 36, 0);
    place(match, 0, "ST", 90, 28, 1);
    place(match, 0, "CM", 84, 40, 0);
    place(match, 1, "GK", 103.5, 37, 0);
    place(match, 1, "CB", 97, 30, 0);
    place(match, 1, "CB", 98, 44, 1);
    match.ball.x = 104.6; match.ball.y = 35.4; match.ball.z = 0.6;
    match.ball.owner = null;
    match.ball.shotBy = scorer;
    match.scorer = scorer;
    match.camera.x = 88; match.camera.y = 34; match.camera.wide = 0;
    showBanner(match, "GOAL!", scorer.name + " scores — 2 : 1");
    return;
  }
  if (kind === "end") {
    match.half = 2;
    match.clock = 90;
    match.score = [2, 1];
    match.stats[0] = { shots: 11, onTarget: 6, fouls: 7, corners: 4, possession: 900, passes: 164, tackles: 17 };
    match.stats[1] = { shots: 9, onTarget: 4, fouls: 9, corners: 3, possession: 780, passes: 141, tackles: 19 };
    match.teams[0].subsUsed = 2;
    match.teams[1].subsUsed = 3;
    match.banner = null;
    finishMatch(match, 0);
    return;
  }
}

export function runAutotest(api) {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail: detail || "" });
  let match = api.match;
  try {
    api.startMatch({ mode: "quick", difficulty: 1, playerTeam: 0, opponentTeam: 4, seed: 777 });
    match = api.match;
    check("match starts at kickoff", match.phase === "kickoff", match.phase);
    for (let i = 0; i < 60 * 2; i++) api.step(1 / 60);
    check("kickoff becomes play", ["play", "setpiece", "goal", "penalty"].includes(match.phase), match.phase);
    // Simulate open play with both sides AI-driven.
    match.autoHuman = true;
    for (let i = 0; i < 60 * 12; i++) api.step(1 / 60);
    check("open play runs without errors", match.phase === "play" || match.phase === "setpiece" || match.phase === "goal", match.phase);
    check("clock advances", match.clock > 5, String(match.clock));
    // Force a goal for team 0.
    match.phase = "play";
    const st = onPitchPlayers(match, 0).find((p) => p.role === "ST");
    match.ball.shotBy = st;
    const before = match.score[0];
    onGoal(match, 0);
    check("goal increments score", match.score[0] === before + 1, match.score.join("-"));
    check("goal phase entered", match.phase === "goal", match.phase);
    for (let i = 0; i < 60 * 3; i++) api.step(1 / 60);
    check("replay or kickoff follows goal", ["replay", "kickoff", "play"].includes(match.phase), match.phase);
    // Skip replay and return to play.
    api.skipReplay();
    for (let i = 0; i < 60 * 2; i++) api.step(1 / 60);
    check("play resumes after goal", match.phase === "play" || match.phase === "kickoff", match.phase);
    // Force a foul with a card path.
    match.phase = "play";
    const carrier = onPitchPlayers(match, 0).find((p) => p.role === "CM");
    const tackler = onPitchPlayers(match, 1).find((p) => p.role === "CB");
    carrier.x = 50; carrier.y = 34; tackler.x = 49; tackler.y = 34;
    match.ball.owner = carrier; match.ball.x = 51; match.ball.y = 34;
    const foulsBefore = match.stats[1].fouls;
    awardFoul(match, tackler, carrier, true, true);
    check("foul recorded", match.stats[1].fouls === foulsBefore + 1, String(match.stats[1].fouls));
    check("foul leads to set piece or penalty", match.phase === "setpiece" || match.phase === "penalty", match.phase);
    // Half-time switch.
    match.phase = "play";
    match.half = 1;
    match.clock = match.periodLength;
    const dirBefore = match.attackDir[0];
    endPeriod(match);
    check("half time reached", match.phase === "halftime", match.phase);
    startSecondHalf(match);
    check("sides switch for second half", match.attackDir[0] === -dirBefore, String(match.attackDir[0]));
    check("second half kickoff", match.half === 2 && match.phase === "kickoff", match.phase);
    // Full time with a winner.
    match.phase = "play";
    match.score = [2, 1];
    match.clock = match.periodLength;
    endPeriod(match);
    check("full time with winner", match.phase === "fulltime" && match.winner === 0, match.phase + "/" + match.winner);
    // Pause and restart hooks (on a fresh match, since pause is inert at full time).
    api.startMatch({ mode: "cup", difficulty: 2, playerTeam: 1, opponentTeam: 3, seed: 42 });
    match = api.match;
    check("restart builds a fresh match", match.score[0] === 0 && match.score[1] === 0 && match.mode === "cup", match.mode);
    api.setPaused(true);
    check("pause engages", match.paused === true, "");
    api.setPaused(false);
    check("pause releases", match.paused === false, "");
    // Draw path: golden goal then shootout.
    match.phase = "play";
    match.half = 2;
    match.score = [1, 1];
    match.clock = match.periodLength;
    endPeriod(match);
    check("draw goes to golden goal", match.golden === true, String(match.golden));
    match.phase = "play";
    match.clock = match.periodLength;
    endPeriod(match);
    check("golden-goal draw goes to penalties", match.phase === "pens", match.phase);
    // Touch controls exist in the DOM.
    check("touch buttons present", !!document.getElementById("tb-shoot") && !!document.getElementById("stick"), "");
    check("scoreboard present", !!document.getElementById("scorebar"), "");
  } catch (err) {
    check("autotest completed without exception", false, String(err && err.message || err));
  }
  window.__testResults = results;
  const passed = results.filter((r) => r.ok).length;
  const summary = "AUTOTEST " + passed + "/" + results.length + " passed: " + results.map((r) => (r.ok ? "PASS " : "FAIL ") + r.name + (r.detail ? " (" + r.detail + ")" : "")).join("; ");
  document.title = summary.slice(0, 120);
  const node = document.getElementById("status");
  if (node) node.textContent = summary;
  console.log(summary);
  return results;
}
