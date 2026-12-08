// ui.js — scoreboard, live stats, banners, menus and the cup bracket view.
import { TEAMS } from "./config.js";
import { clockLabel } from "./state.js";
import { teamEnergy } from "./rules.js";

const el = (id) => document.getElementById(id);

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
  for (const id of ["teamSelect", "oppSelect", "diffSelect", "weatherSelect", "modeSelect", "halfSelect"]) {
    el(id).addEventListener("change", handlers.onSettingsChange);
  }
}

export function show(id) { el(id).classList.remove("hidden"); }
export function hide(id) { el(id).classList.add("hidden"); }

export function readSettings(seed) {
  return {
    homeTeam: Number(el("teamSelect").value),
    awayTeam: Number(el("oppSelect").value),
    difficulty: el("diffSelect").value,
    weather: el("weatherSelect").value,
    mode: el("modeSelect").value,
    halfSeconds: Number(el("halfSelect").value),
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
}

export function saveSettings(s) {
  try { localStorage.setItem("aurora-league-settings", JSON.stringify(s)); } catch (e) { /* storage unavailable */ }
}
export function loadSettings() {
  try { return JSON.parse(localStorage.getItem("aurora-league-settings") || "null"); } catch (e) { return null; }
}

export function updateScoreboard(state) {
  el("homeName").textContent = state.teams[0].name;
  el("awayName").textContent = state.teams[1].name;
  el("score").textContent = `${state.score[0]} – ${state.score[1]}`;
  el("clock").textContent = state.phase === "shootout" ? "PENS" : clockLabel(state);
  const phaseNames = {
    kickoff: state.half === 1 ? "1ST HALF" : "2ND HALF",
    play: state.goldenGoal ? "GOLDEN GOAL" : state.half === 1 ? "1ST HALF" : "2ND HALF",
    setpiece: "SET PIECE", goal: "GOAL!", replay: "REPLAY",
    halftime: "HALF TIME", shootout: "SHOOTOUT", fulltime: "FULL TIME",
  };
  el("phaseLabel").textContent = phaseNames[state.phase] || "";
  document.getElementById("status").textContent = `${state.teams[0].name} ${state.score[0]}, ${state.teams[1].name} ${state.score[1]}, ${clockLabel(state)}`;
}

export function updateStatsPanel(state) {
  const totalPoss = state.stats.poss[0] + state.stats.poss[1];
  const pct = totalPoss > 0 ? Math.round((state.stats.poss[0] / totalPoss) * 100) : 50;
  el("statPoss").textContent = `${pct}% – ${100 - pct}%`;
  el("possHome").style.width = pct + "%";
  el("statShots").textContent = `${state.stats.shots[0]} – ${state.stats.shots[1]}`;
  el("statTarget").textContent = `${state.stats.target[0]} – ${state.stats.target[1]}`;
  el("statFouls").textContent = `${state.stats.fouls[0]} – ${state.stats.fouls[1]}`;
  el("statCorners").textContent = `${state.stats.corners[0]} – ${state.stats.corners[1]}`;
  el("statCards").textContent = `${state.stats.cards[0]} – ${state.stats.cards[1]}`;
  const m = state.momentum;
  const bar = el("momentumBar");
  bar.style.left = m < 0 ? `${50 + m * 50}%` : "50%";
  bar.style.width = `${Math.abs(m) * 50}%`;
  el("momHome").textContent = state.teams[0].short;
  el("momAway").textContent = state.teams[1].short;
  el("energyBar").style.width = `${Math.round(teamEnergy(state, 0) * 100)}%`;
  el("subInfo").textContent = `Substitutions left: ${state.subsLeft[0]} · press T`;
  el("eventLog").textContent = state.log;
}

export function updateBanner(state) {
  const banner = el("banner");
  if (state.bannerT > 0 && state.banner) {
    banner.textContent = state.banner;
    banner.classList.remove("hidden");
  } else banner.classList.add("hidden");
  const prompt = el("prompt");
  if (state.phase === "setpiece" && state.setpiece && state.setpiece.team === 0) {
    const hints = {
      throwin: "Throw-in: press J to throw to a teammate",
      corner: "Corner: press J to cross into the box",
      goalkick: "Goal kick: press J to restart play",
      freekick: "Free kick: J to pass · hold L and release to shoot",
      penalty: "Penalty: hold L, aim with W/S, release to shoot",
    };
    prompt.textContent = hints[state.setpiece.kind] || "";
    prompt.classList.remove("hidden");
  } else if (state.phase === "kickoff") {
    prompt.textContent = "Kick-off: press J to pass and start the attack";
    prompt.classList.remove("hidden");
  } else prompt.classList.add("hidden");
  const charge = el("chargeWrap");
  if (state.charging) {
    charge.classList.remove("hidden");
    el("chargeBar").style.width = `${Math.round(state.charge * 100)}%`;
  } else charge.classList.add("hidden");
}

export function showBreak(state, title, continueLabel) {
  el("breakTitle").textContent = title;
  el("breakScore").textContent = `${state.teams[0].name} ${state.score[0]} – ${state.score[1]} ${state.teams[1].name}`;
  const totalPoss = state.stats.poss[0] + state.stats.poss[1];
  const pct = totalPoss > 0 ? Math.round((state.stats.poss[0] / totalPoss) * 100) : 50;
  el("breakStats").innerHTML = [
    ["Possession", `${pct}% – ${100 - pct}%`],
    ["Shots", `${state.stats.shots[0]} – ${state.stats.shots[1]}`],
    ["On target", `${state.stats.target[0]} – ${state.stats.target[1]}`],
    ["Fouls", `${state.stats.fouls[0]} – ${state.stats.fouls[1]}`],
    ["Corners", `${state.stats.corners[0]} – ${state.stats.corners[1]}`],
  ].map(([k, v]) => `<span>${k}</span><b>${v}</b><span></span>`).join("");
  el("breakContinue").textContent = continueLabel;
  show("breakOverlay");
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
    html += `<div class="tie" style="grid-column:1/-1;text-align:center">🏆 Champions: <b>${TEAMS[cup.champion].name}</b></div>`;
  }
  wrap.innerHTML = html;
}

export function setSoundLabel(on) {
  el("soundBtn").textContent = on ? "Sound: On" : "Sound: Off";
}
