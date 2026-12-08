// ui.js — scoreboard, live stats, commentary ticker, coach prompts, banners,
// menus, the cup bracket and the champions' trophy view. DOM writes are
// cached so the HUD only touches the page when a value actually changes.
import { TEAMS } from "./config.js";
import { clockLabel, inStoppage } from "./state.js";
import { teamEnergy } from "./rules.js";
import { crowdLabel } from "./commentary.js";
import { tutorialPrompt, tutorialActive } from "./tutorial.js";
import { formationLabel, tacticOf } from "./tactics.js";

const el = (id) => document.getElementById(id);

function setText(id, value) {
  const node = el(id);
  if (node && node.textContent !== value) node.textContent = value;
}

export function bindUI(handlers) {
  el("playBtn").addEventListener("click", handlers.onPlay);
  el("pauseBtn").addEventListener("click", handlers.onPauseToggle);
  el("restartBtn").addEventListener("click", handlers.onRestart);
  el("soundBtn").addEventListener("click", handlers.onSoundToggle);
  el("resumeBtn").addEventListener("click", handlers.onPauseToggle);
  el("pauseRestartBtn").addEventListener("click", handlers.onRestart);
  el("quitBtn").addEventListener("click", handlers.onQuit);
  el("helpBtn").addEventListener("click", () => show("helpOverlay"));
  el("helpClose").addEventListener("click", () => hide("helpOverlay"));
  el("cupBtn").addEventListener("click", handlers.onCupView);
  el("cupClose").addEventListener("click", () => hide("cupOverlay"));
  el("breakContinue").addEventListener("click", handlers.onBreakContinue);
  el("breakSubBtn").addEventListener("click", handlers.onBreakSub);
  el("trophyContinue").addEventListener("click", handlers.onTrophyContinue);
  for (const id of ["teamSelect", "oppSelect", "diffSelect", "weatherSelect", "modeSelect", "halfSelect", "formationSelect"]) {
    el(id).addEventListener("change", handlers.onSettingsChange);
  }
}

export function show(id) { el(id).classList.remove("hidden"); }
export function hide(id) { el(id).classList.add("hidden"); }
export function isVisible(id) { return !el(id).classList.contains("hidden"); }

export function readSettings(seed) {
  return {
    homeTeam: Number(el("teamSelect").value),
    awayTeam: Number(el("oppSelect").value),
    difficulty: el("diffSelect").value,
    weather: el("weatherSelect").value,
    mode: el("modeSelect").value,
    halfSeconds: Number(el("halfSelect").value),
    formation: el("formationSelect").value,
    seed: seed || 20261208,
  };
}

export function applySettings(s) {
  if (!s) return;
  el("teamSelect").value = String(s.homeTeam ?? 0);
  el("oppSelect").value = String(s.awayTeam ?? 4);
  el("diffSelect").value = s.difficulty || "pro";
  el("weatherSelect").value = s.weather || "day";
  el("modeSelect").value = s.mode || "quick";
  el("halfSelect").value = String(s.halfSeconds || 90);
  el("formationSelect").value = s.formation || "442";
}

export function saveSettings(s) {
  try { localStorage.setItem("aurora-league-settings", JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
}
export function loadSettings() {
  try { return JSON.parse(localStorage.getItem("aurora-league-settings") || "null"); } catch (e) { return null; }
}

export function updateScoreboard(state) {
  setText("homeName", state.teams[0].name);
  setText("awayName", state.teams[1].name);
  setText("score", `${state.score[0]} – ${state.score[1]}`);
  setText("clock", state.phase === "shootout" ? "PENS" : clockLabel(state));
  const phaseNames = {
    kickoff: state.half === 1 ? "1ST HALF" : "2ND HALF",
    play: state.goldenGoal ? "GOLDEN GOAL" : state.half === 1 ? "1ST HALF" : "2ND HALF",
    setpiece: "SET PIECE", goal: "GOAL!", replay: "REPLAY",
    halftime: "HALF TIME", shootout: "SHOOTOUT", fulltime: "FULL TIME",
  };
  setText("phaseLabel", phaseNames[state.phase] || "");
  setText("stoppageBadge", inStoppage(state) && state.phase !== "shootout" ? `+${state.stoppage}'` : "");
  el("score").classList.toggle("goal-flash", state.goalFlashT > 0);
  document.getElementById("status").textContent = `${state.teams[0].name} ${state.score[0]}, ${state.teams[1].name} ${state.score[1]}, ${clockLabel(state)}`;
}

export function updateStatsPanel(state) {
  const totalPoss = state.stats.poss[0] + state.stats.poss[1];
  const pct = totalPoss > 0 ? Math.round((state.stats.poss[0] / totalPoss) * 100) : 50;
  setText("statPoss", `${pct}% – ${100 - pct}%`);
  el("possHome").style.width = pct + "%";
  setText("statShots", `${state.stats.shots[0]} – ${state.stats.shots[1]}`);
  setText("statTarget", `${state.stats.target[0]} – ${state.stats.target[1]}`);
  setText("statFouls", `${state.stats.fouls[0]} – ${state.stats.fouls[1]}`);
  setText("statCorners", `${state.stats.corners[0]} – ${state.stats.corners[1]}`);
  setText("statCards", `${state.stats.cards[0]} – ${state.stats.cards[1]}`);
  const m = state.momentum;
  const bar = el("momentumBar");
  bar.style.left = m < 0 ? `${50 + m * 50}%` : "50%";
  bar.style.width = `${Math.abs(m) * 50}%`;
  setText("momHome", state.teams[0].short);
  setText("momAway", state.teams[1].short);
  el("energyBar").style.width = `${Math.round(teamEnergy(state, 0) * 100)}%`;
  setText("subInfo", `Subs left: ${state.subsLeft[0]} · T · ${formationLabel(state.formations[0])} · ${tacticOf(state, 0).label}`);
  setText("eventLog", state.log);
  updateTimeline(state);
}

let lastTimelineKey = "";
function updateTimeline(state) {
  const items = state.timeline.slice(-5);
  const key = items.map((i) => i.min + i.text).join("|");
  if (key === lastTimelineKey) return;
  lastTimelineKey = key;
  el("timeline").innerHTML = items.length
    ? items.map((i) => `<div class="tl-row tl-${i.kind}"><span>${i.min}</span><b>${i.text}</b></div>`).join("")
    : `<div class="tl-row"><span>—</span><b>Kick-off coming up</b></div>`;
}

export function updateTicker(state) {
  setText("tickerText", state.commentary.current || "");
  setText("crowdLabel", crowdLabel(state));
  el("crowdMeter").style.width = `${Math.round(state.crowd * 100)}%`;
}

export function updateCoach(state) {
  const coach = el("coach");
  const prompt = tutorialActive(state) ? tutorialPrompt(state) : "";
  if (prompt) {
    setText("coachText", prompt);
    coach.classList.remove("hidden");
    const step = state.tutorial.step;
    el("coachDots").textContent = [0, 1, 2, 3].map((i) => (i < step ? "●" : "○")).join(" ");
  } else {
    coach.classList.add("hidden");
  }
}

export function updateBanner(state) {
  const banner = el("banner");
  if (state.bannerT > 0 && state.banner) {
    setText("banner", state.banner);
    banner.classList.remove("hidden");
  } else banner.classList.add("hidden");
  const prompt = el("prompt");
  if (state.phase === "setpiece" && state.setpiece && state.setpiece.team === 0) {
    const hints = {
      throwin: "Throw-in: press J to throw to a teammate",
      corner: "Corner: W/S picks near/far post · J crosses — meet it with L!",
      goalkick: "Goal kick: press J to restart play",
      freekick: "Free kick: J to pass · hold L and release to curl it over the wall",
      penalty: "Penalty: aim with mouse or W/S, hold L, release to shoot",
    };
    setText("prompt", hints[state.setpiece.kind] || "");
    prompt.classList.remove("hidden");
  } else if (state.phase === "kickoff") {
    setText("prompt", "Kick-off: press J to pass and start the attack");
    prompt.classList.remove("hidden");
  } else if (state.advantageT > 0) {
    setText("prompt", "Advantage — play on!");
    prompt.classList.remove("hidden");
  } else prompt.classList.add("hidden");
  const charge = el("chargeWrap");
  if (state.charging) {
    charge.classList.remove("hidden");
    el("chargeBar").style.width = `${Math.round(state.charge * 100)}%`;
  } else charge.classList.add("hidden");
}

export function showBreak(state, title, continueLabel) {
  setText("breakTitle", title);
  setText("breakScore", `${state.teams[0].name} ${state.score[0]} – ${state.score[1]} ${state.teams[1].name}`);
  const totalPoss = state.stats.poss[0] + state.stats.poss[1];
  const pct = totalPoss > 0 ? Math.round((state.stats.poss[0] / totalPoss) * 100) : 50;
  el("breakStats").innerHTML = [
    ["Possession", `${pct}% – ${100 - pct}%`],
    ["Shots", `${state.stats.shots[0]} – ${state.stats.shots[1]}`],
    ["On target", `${state.stats.target[0]} – ${state.stats.target[1]}`],
    ["Fouls", `${state.stats.fouls[0]} – ${state.stats.fouls[1]}`],
    ["Corners", `${state.stats.corners[0]} – ${state.stats.corners[1]}`],
  ].map(([k, v]) => `<span>${k}</span><b>${v}</b><span></span>`).join("");
  const motm = state.motm;
  el("breakMotm").innerHTML = motm
    ? `★ Man of the Match: <b>${state.teams[motm.team].short} #${motm.num} ${motm.name}</b> · rating ${motm.rating.toFixed(1)}`
    : topRatingsLine(state);
  setText("breakContinue", continueLabel);
  show("breakOverlay");
}

function topRatingsLine(state) {
  const top = [...state.players].sort((a, b) => b.rating - a.rating).slice(0, 3);
  return "Top rated: " + top.map((p) => `${state.teams[p.team].short} #${p.num} ${p.rating.toFixed(1)}`).join(" · ");
}

// The champions' screen: golden trophy, final score, man of the match and
// the top player ratings — the match that can end, ended in glory.
export function showTrophy(state, cup) {
  const champ = TEAMS[cup.champion];
  setText("trophyTeam", champ.name);
  setText("trophyScore", `Final: ${state.teams[0].name} ${state.score[0]} – ${state.score[1]} ${state.teams[1].name}`);
  const motm = state.motm;
  el("trophyMotm").innerHTML = motm
    ? `★ Man of the Match: <b>${state.teams[motm.team].short} #${motm.num} ${motm.name}</b> · ${motm.rating.toFixed(1)}`
    : "";
  const top = [...state.players].sort((a, b) => b.rating - a.rating).slice(0, 5);
  el("trophyRatings").innerHTML = top
    .map((p) => `<div class="rating-row"><span>${state.teams[p.team].short} #${p.num} ${p.name}</span><b>${p.rating.toFixed(1)}</b></div>`)
    .join("");
  show("trophyOverlay");
}

export function renderBracket(cup, playerTeamIdx) {
  const names = ["Quarter-finals", "Semi-finals", "Final"];
  const wrap = el("bracket");
  let html = "";
  for (let round = 0; round < 3; round++) {
    html += `<div class="bracket-col"><h3>${names[round]}</h3>`;
    const ties = cup.ties.filter((t) => t.round === round);
    if (!ties.length) html += `<div class="tie">To be decided</div>`;
    for (const tie of ties) {
      const a = TEAMS[tie.a], b = TEAMS[tie.b];
      const aWin = tie.winner === tie.a, bWin = tie.winner === tie.b;
      const score = tie.score ? `${tie.score[0]} – ${tie.score[1]}${tie.pens ? " (pens)" : ""}` : "vs";
      const you = tie.a === playerTeamIdx || tie.b === playerTeamIdx;
      html += `<div class="tie${you ? " you" : ""}">
        <div class="${aWin ? "win" : ""}">${a.name}${tie.a === playerTeamIdx ? " (You)" : ""}</div>
        <div style="opacity:.75">${score}</div>
        <div class="${bWin ? "win" : ""}">${b.name}${tie.b === playerTeamIdx ? " (You)" : ""}</div>
      </div>`;
    }
    html += "</div>";
  }
  if (cup.champion !== null && cup.champion !== undefined) {
    html += `<div class="tie" style="grid-column:1/-1;text-align:center">Champions: <b>${TEAMS[cup.champion].name}</b></div>`;
  }
  wrap.innerHTML = html;
}

export function setSoundLabel(on) {
  setText("soundBtn", on ? "Sound: On" : "Sound: Off");
}
