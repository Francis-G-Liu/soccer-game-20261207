// HUD and screens: scorebar with added time and momentum, coach hints, cup
// bracket, banners, live stats, lineups, substitutions and end panels.
import { TEAMS, DIFFICULTY, WEATHERS } from "./config.js";
import { clockLabel, phaseLabel, onPitchPlayers, subsLeft, clockIsLate, addedMinutes } from "./state.js";
import { applySubstitution } from "./rules.js";

const el = (id) => document.getElementById(id);

export function show(id) { el(id).classList.remove("hidden"); }
export function hide(id) { el(id).classList.add("hidden"); }

export function weatherChip(weather) {
  const w = WEATHERS.find((x) => x.id === weather);
  return w ? w.chip : "Clear";
}

export function updateScorebar(match) {
  el("sb-home").textContent = TEAMS[match.teamIdx[0]].short;
  el("sb-away").textContent = TEAMS[match.teamIdx[1]].short;
  el("sb-score").textContent = match.score[0] + " – " + match.score[1];
  const clock = el("sb-clock");
  clock.textContent = clockLabel(match);
  clock.classList.toggle("late", clockIsLate(match));
  const added = addedMinutes(match);
  el("sb-phase").textContent = phaseLabel(match)
    + (added > 0 ? " · +" + added + " added" : "")
    + (match.mode === "cup" ? " · " + ["Quarter-final", "Semi-final", "Final"][match.cupRound] : "");
  el("sb-weather").textContent = weatherChip(match.weather);
  updateMomentumBar(match);
}

// Momentum bar: fills from the centre toward the side applying pressure.
export function updateMomentumBar(match) {
  const fill = el("momentum-fill");
  if (!fill) return;
  const m = Math.max(-1, Math.min(1, match.momentum || 0));
  const half = Math.abs(m) * 50;
  fill.style.left = (m >= 0 ? 50 : 50 - half) + "%";
  fill.style.width = half + "%";
  fill.style.background = m >= 0 ? TEAMS[match.teamIdx[0]].shirt : TEAMS[match.teamIdx[1]].shirt;
  el("momentum-home").textContent = TEAMS[match.teamIdx[0]].short;
  el("momentum-away").textContent = TEAMS[match.teamIdx[1]].short;
}

// Coach hints: one short line the first time each situation happens.
export function showCoachHint(match, id, text, persistentSeen) {
  const coach = match.coach;
  if (!coach || coach.seen[id]) return false;
  if (persistentSeen && persistentSeen(id) && id !== "stamina-low") { coach.seen[id] = true; return false; }
  coach.seen[id] = true;
  coach.current = { id, text };
  coach.t = 0;
  return true;
}

export function updateCoach(match, dt, onSeen) {
  const node = el("coach");
  const coach = match.coach;
  if (!coach || !coach.current || match.titleMode) { node.classList.add("hidden"); return; }
  coach.t += dt;
  if (coach.t > 5.5) {
    if (onSeen) onSeen(coach.current.id);
    coach.current = null;
    node.classList.add("hidden");
    return;
  }
  node.classList.remove("hidden");
  el("coach-text").textContent = coach.current.text;
  node.style.opacity = coach.t > 4.7 ? String(Math.max(0, 1 - (coach.t - 4.7) / 0.8)) : "1";
}

export function setDifficultyDescription(diffIdx) {
  const node = el("diff-desc");
  if (node) node.textContent = DIFFICULTY[diffIdx].desc;
}

// Cup bracket: three rows, finished rounds ticked with their scores.
export function renderCupBracket(containerId, rows) {
  const wrap = el(containerId);
  if (!wrap) return;
  wrap.innerHTML = "";
  const title = document.createElement("h3");
  title.textContent = "Harbourlight Cup bracket";
  wrap.appendChild(title);
  for (const row of rows) {
    const div = document.createElement("div");
    div.className = "bracket-row " + row.state;
    const round = document.createElement("span");
    round.className = "bracket-round";
    round.textContent = row.name;
    const fixture = document.createElement("span");
    fixture.className = "bracket-fixture";
    const mine = TEAMS[row.playerTeam] ? TEAMS[row.playerTeam].short : "YOU";
    const theirs = row.opponentTeam !== null && TEAMS[row.opponentTeam] ? TEAMS[row.opponentTeam].short : "TBC";
    fixture.textContent = mine + " vs " + theirs;
    const result = document.createElement("span");
    result.className = "bracket-result";
    if (row.score) result.textContent = (row.won ? "Won " : "Lost ") + row.score[0] + "–" + row.score[1];
    else result.textContent = row.state === "current" ? "Up next" : "—";
    div.appendChild(round);
    div.appendChild(fixture);
    div.appendChild(result);
    wrap.appendChild(div);
  }
}

export function updateBanner(match, dt) {
  const b = match.banner;
  const node = el("banner");
  if (!b) { node.classList.add("hidden"); return; }
  b.t += dt;
  if (b.t > 2.4) { match.banner = null; node.classList.add("hidden"); return; }
  node.classList.remove("hidden");
  node.innerHTML = "";
  node.appendChild(document.createTextNode(b.title));
  if (b.sub) {
    const s = document.createElement("small");
    s.textContent = b.sub;
    node.appendChild(s);
  }
  el("status").textContent = b.title + ". " + b.sub;
}

function statsRows(match) {
  const a = match.stats[0], b = match.stats[1];
  const tot = a.possession + b.possession || 1;
  return [
    [Math.round((a.possession / tot) * 100) + "%", "Possession", Math.round((b.possession / tot) * 100) + "%"],
    [a.shots, "Shots", b.shots],
    [a.onTarget, "On target", b.onTarget],
    [a.passes, "Passes", b.passes],
    [a.tackles, "Tackles", b.tackles],
    [a.fouls, "Fouls", b.fouls],
    [a.corners, "Corners", b.corners],
    [match.teams[0].players.reduce((n, p) => n + p.yellows, 0), "Yellow cards", match.teams[1].players.reduce((n, p) => n + p.yellows, 0)],
    [match.teams[0].subsUsed, "Substitutions", match.teams[1].subsUsed],
  ];
}

function fillTable(table, rows) {
  table.innerHTML = "";
  for (const [l, mid, r] of rows) {
    const tr = document.createElement("tr");
    for (const v of [l, mid, r]) {
      const td = document.createElement("td");
      td.textContent = String(v);
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
}

function lineupHtml(match, team) {
  const col = document.createElement("div");
  col.className = "lineup-col";
  const h = document.createElement("h4");
  h.textContent = TEAMS[match.teamIdx[team]].name;
  col.appendChild(h);
  for (const p of onPitchPlayers(match, team)) {
    const row = document.createElement("div");
    row.className = "lrow";
    const name = document.createElement("span");
    name.className = "lname";
    name.textContent = p.num + " " + p.name + " (" + p.role + ")";
    row.appendChild(name);
    if (p.yellows) {
      const chip = document.createElement("span");
      chip.className = "cardchip y";
      row.appendChild(chip);
    }
    const bar = document.createElement("span");
    bar.className = "stambar";
    const fill = document.createElement("i");
    fill.style.width = Math.round(p.stamina * 100) + "%";
    fill.style.background = p.stamina > 0.5 ? "#7ee787" : p.stamina > 0.3 ? "#ffd94d" : "#e63946";
    bar.appendChild(fill);
    row.appendChild(bar);
    col.appendChild(row);
  }
  return col;
}

export function refreshStatsPanel(match) {
  fillTable(el("stats-table"), statsRows(match));
  const wrap = el("lineup-cols");
  wrap.innerHTML = "";
  wrap.appendChild(lineupHtml(match, 0));
  wrap.appendChild(lineupHtml(match, 1));
}

export function refreshSubs(match, onDone) {
  const team = match.humanTeam;
  el("subs-info").textContent = "Substitutions left: " + subsLeft(match, team) + ". Fresh players restore stamina for that position.";
  const list = el("subs-list");
  list.innerHTML = "";
  const bench = match.teams[team].bench;
  for (const p of onPitchPlayers(match, team)) {
    if (p.role === "GK") continue;
    const row = document.createElement("div");
    row.className = "sub-row";
    const label = document.createElement("span");
    label.textContent = p.num + " " + p.name + " (" + p.role + ", stamina " + Math.round(p.stamina * 100) + "%)";
    row.appendChild(label);
    const sel = document.createElement("select");
    for (const b of bench) {
      const opt = document.createElement("option");
      opt.value = String(b.num);
      opt.textContent = b.num + " " + b.name + " (" + b.role + ")";
      sel.appendChild(opt);
    }
    row.appendChild(sel);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Sub on";
    btn.disabled = subsLeft(match, team) <= 0 || bench.length === 0;
    btn.addEventListener("click", () => {
      const incoming = bench.find((b) => String(b.num) === sel.value);
      if (incoming && applySubstitution(match, team, p, incoming)) {
        refreshSubs(match, onDone);
        if (onDone) onDone();
      }
    });
    row.appendChild(btn);
    list.appendChild(row);
  }
}

export function fillEndScreen(match, bracketRows) {
  const humanWon = match.winner === match.humanTeam;
  const pens = match.pensScore[0] + match.pensScore[1] > 0;
  el("end-title").textContent = match.mode === "cup" && match.cupRound === 2 && humanWon ? "CHAMPIONS!" : "Full Time";
  el("end-score").textContent =
    TEAMS[match.teamIdx[0]].name + " " + match.score[0] + " – " + match.score[1] + " " + TEAMS[match.teamIdx[1]].name +
    (pens ? "  (pens " + match.pensScore[0] + " – " + match.pensScore[1] + ")" : "");
  fillTable(el("end-stats"), statsRows(match));
  const w = WEATHERS.find((x) => x.id === match.weather);
  el("end-conditions").textContent = "Conditions: " + (w ? w.label : "Clear Day")
    + " · Difficulty: " + DIFFICULTY[match.difficulty].label
    + (match.golden ? " · decided in golden goal" : "");
  let note = humanWon ? "You win the match." : "Defeat this time.";
  if (match.mode === "cup") {
    note += humanWon
      ? (match.cupRound === 2 ? " You lift the Harbourlight Cup!" : " You advance to the " + ["Semi-final", "Final"][match.cupRound] + ".")
      : " Your cup run ends here.";
  }
  el("end-note").textContent = note;
  el("end-next-btn").textContent = match.mode === "cup" && humanWon && match.cupRound < 2 ? "Next Round" : "Continue";
  if (match.mode === "cup" && bracketRows) {
    show("end-bracket");
    renderCupBracket("end-bracket", bracketRows);
  } else {
    hide("end-bracket");
  }
}

export function updatePensUi(match) {
  const node = el("pens-ui");
  if (match.phase !== "pens" || !match.pens) { node.classList.add("hidden"); return; }
  node.classList.remove("hidden");
  const marks = (team) => match.pensTaken[team].map((r) => (r ? "●" : "○")).join(" ");
  el("pens-score").textContent = TEAMS[match.teamIdx[0]].short + " " + marks(0) + "   " + marks(1) + " " + TEAMS[match.teamIdx[1]].short;
  const mine = match.pens.turn === match.humanTeam;
  el("pens-hint").textContent = match.pens.state === "aim"
    ? (mine ? "Your kick: aim with ← → ↑ ↓, press K or tap SHOOT" : "Their kick: pick a side with ← → to dive")
    : match.pens.result;
}

export function setPower(charge, active) {
  const wrap = el("power-wrap");
  if (!active) { wrap.classList.add("hidden"); return; }
  wrap.classList.remove("hidden");
  el("power-fill").style.width = Math.round(charge * 100) + "%";
}
