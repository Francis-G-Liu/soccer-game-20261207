// Player settings remembered on this device: last setup, sound, coach hints
// already seen, and the cup run in progress. Storage is best-effort only.
import { WEATHERS } from "./config.js";

const SETTINGS_KEY = "harbourlight-settings-v1";

export const DEFAULT_SETTINGS = {
  team: 0,
  diff: 1,
  mode: "quick",
  weather: "clear",
  muted: false,
  coachSeen: {},
  cupRun: null, // { playerTeam, opponents: [t,t,t], results: [{round, score:[a,b], won}] }
};

function storage() {
  try {
    const s = window.localStorage;
    const probe = "__hl_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

function cleanSettings(raw) {
  const out = { ...DEFAULT_SETTINGS, coachSeen: {}, cupRun: null };
  if (!raw || typeof raw !== "object") return out;
  if (Number.isInteger(raw.team) && raw.team >= 0 && raw.team <= 2) out.team = raw.team;
  if (Number.isInteger(raw.diff) && raw.diff >= 0 && raw.diff <= 2) out.diff = raw.diff;
  if (raw.mode === "quick" || raw.mode === "cup") out.mode = raw.mode;
  if (WEATHERS.some((w) => w.id === raw.weather)) out.weather = raw.weather;
  out.muted = raw.muted === true;
  if (raw.coachSeen && typeof raw.coachSeen === "object") out.coachSeen = { ...raw.coachSeen };
  if (raw.cupRun && Array.isArray(raw.cupRun.opponents) && Array.isArray(raw.cupRun.results)) {
    out.cupRun = {
      playerTeam: Number.isInteger(raw.cupRun.playerTeam) ? raw.cupRun.playerTeam : out.team,
      opponents: raw.cupRun.opponents.slice(0, 3),
      results: raw.cupRun.results.slice(0, 3),
    };
  }
  return out;
}

export function loadSettings() {
  const s = storage();
  if (!s) return cleanSettings(null);
  try {
    return cleanSettings(JSON.parse(s.getItem(SETTINGS_KEY) || "null"));
  } catch {
    return cleanSettings(null);
  }
}

export function saveSettings(settings) {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(SETTINGS_KEY, JSON.stringify(cleanSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

export function rememberSetup(settings, patch) {
  Object.assign(settings, patch);
  saveSettings(settings);
  return settings;
}

export function coachAlreadySeen(settings, id) {
  return !!(settings.coachSeen && settings.coachSeen[id]);
}

export function markCoachSeen(settings, id) {
  if (!settings.coachSeen) settings.coachSeen = {};
  settings.coachSeen[id] = true;
  saveSettings(settings);
}

export function startCupRun(settings, playerTeam, opponents) {
  settings.cupRun = { playerTeam, opponents: opponents.slice(0, 3), results: [] };
  saveSettings(settings);
  return settings.cupRun;
}

export function recordCupResult(settings, round, score, won) {
  if (!settings.cupRun) return null;
  const entry = { round, score: [score[0], score[1]], won: !!won };
  const at = settings.cupRun.results.findIndex((r) => r.round === round);
  if (at >= 0) settings.cupRun.results[at] = entry;
  else settings.cupRun.results.push(entry);
  settings.cupRun.results.sort((a, b) => a.round - b.round);
  saveSettings(settings);
  return entry;
}

export function cupBracketRows(settings, fallbackPlayerTeam, fallbackOpponents) {
  const run = settings.cupRun;
  const playerTeam = run ? run.playerTeam : fallbackPlayerTeam;
  const opponents = run ? run.opponents : fallbackOpponents;
  const names = ["Quarter-final", "Semi-final", "Final"];
  return names.map((name, round) => {
    const result = run ? run.results.find((r) => r.round === round) : null;
    const playedBefore = run ? run.results.length : 0;
    return {
      round,
      name,
      playerTeam,
      opponentTeam: opponents ? opponents[round] : null,
      score: result ? result.score : null,
      won: result ? result.won : null,
      state: result ? "done" : (round === playedBefore ? "current" : "upcoming"),
    };
  });
}
