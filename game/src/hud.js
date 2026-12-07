// HUD and screens: scorebar, banners, live stats, lineups, substitutions and end-of-match panels.
import { TEAMS } from "./config.js";
import { clockLabel, phaseLabel, onPitchPlayers, subsLeft } from "./state.js";
import { applySubstitution } from "./rules.js";

const el = (id) => document.getElementById(id);

export function show(id) { el(id).classList.remove("hidden"); }
export function hide(id) { el(id).classList.add("hidden"); }

export function updateScorebar(match) {
  el("sb-home").textContent = TEAMS[match.teamIdx[0]].short;
  el("sb-away").textContent = TEAMS[match.teamIdx[1]].short;
  el("sb-score").textContent = match.score[0] + " – " + match.score[1];
  el("sb-clock").textContent = clockLabel(match);
  el("sb-phase").textContent = phaseLabel(match) + (match.mode === "cup" ? " · " + ["Quarter-final", "Semi-final", "Final"][match.cupRound] : "");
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

export function fillEndScreen(match) {
  const humanWon = match.winner === match.humanTeam;
  const pens = match.pensScore[0] + match.pensScore[1] > 0;
  el("end-title").textContent = match.mode === "cup" && match.cupRound === 2 && humanWon ? "CHAMPIONS!" : "Full Time";
  el("end-score").textContent =
    TEAMS[match.teamIdx[0]].name + " " + match.score[0] + " – " + match.score[1] + " " + TEAMS[match.teamIdx[1]].name +
    (pens ? "  (pens " + match.pensScore[0] + " – " + match.pensScore[1] + ")" : "");
  fillTable(el("end-stats"), statsRows(match));
  let note = humanWon ? "You win the match." : "Defeat this time.";
  if (match.mode === "cup") {
    note += humanWon
      ? (match.cupRound === 2 ? " You lift the Harbourlight Cup!" : " You advance to the " + ["Semi-final", "Final"][match.cupRound] + ".")
      : " Your cup run ends here.";
  }
  el("end-note").textContent = note;
  el("end-next-btn").textContent = match.mode === "cup" && humanWon && match.cupRound < 2 ? "Next Round" : "Continue";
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
