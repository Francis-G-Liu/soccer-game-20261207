// commentary.js — the live commentary ticker and crowd excitement model.
// Lines are queued with a priority; goals and big chances jump the queue and
// push the crowd meter up, which drives the crowd wave and the crowd audio bed.
import { clamp } from "./config.js";

const LINES = {
  goal: [
    "GOAL! {team} strike — the net ripples and the away end erupts!",
    "It's in! {team} find the corner and the crowd is on its feet!",
    "GOAL for {team}! A finish to remember under the lights!",
  ],
  save: [
    "What a save! The keeper throws himself across the goal!",
    "Denied! Fingertips on it — the keeper keeps it out!",
  ],
  post: [
    "Off the woodwork! Inches from a goal — the crowd gasps!",
    "It rattles the post! So close for the attackers!",
  ],
  chance: [
    "{team} break forward — the crowd rises as one!",
    "Space opening up for {team}… the stadium holds its breath.",
  ],
  foul: [
    "A crunching challenge — the referee reaches for his whistle.",
    "Free kick. The crowd lets the referee know what it thinks.",
  ],
  card: [
    "The card comes out — no complaints from anyone there.",
    "Booked! He will have to walk a tightrope now.",
  ],
  offside: [
    "The flag is up! Timed the run a fraction too early.",
    "Offside — the defence held its line superbly.",
  ],
  penalty: [
    "PENALTY! The referee points to the spot — drama here!",
    "It's a penalty! Twelve yards, one kick, all eyes on the taker.",
  ],
  advantage: [
    "Play on! The referee waves advantage — great spot!",
    "Advantage played, and the attack rolls on!",
  ],
  header: [
    "Towering header! He climbed highest of all!",
    "The cross is met — a thumping header toward goal!",
  ],
  sub: [
    "Fresh legs coming on — a change to lift the tempo.",
    "Substitution: new energy for the closing stages.",
  ],
  halftime: ["The whistle goes — time to regroup and rethink."],
  fulltime: ["Full time! What a contest that was."],
  golden: ["Golden goal — the next goal wins the match!"],
  shootout: ["It all comes down to penalties. Nerves of steel required."],
  kickoff: ["We are under way! The crowd roars them forward."],
  momentum: [
    "The momentum has swung — one side is camped in the final third.",
    "Wave after wave of pressure now. The defence is creaking.",
  ],
};

export function pushCommentary(state, kind, teamName) {
  const pool = LINES[kind];
  if (!pool) return;
  const raw = pool[Math.floor(state.rng() * pool.length)];
  const text = raw.replace("{team}", teamName || "They");
  const priority = kind === "goal" || kind === "penalty" || kind === "golden" ? 3 : kind === "save" || kind === "post" || kind === "card" ? 2 : 1;
  state.commentary.queue.push({ text, priority });
  state.commentary.queue.sort((a, b) => b.priority - a.priority);
  if (state.commentary.queue.length > 6) state.commentary.queue.length = 6;
  state.testFlags.commentary = true;
}

export function exciteCrowd(state, amount) {
  state.crowd = clamp(state.crowd + amount, 0.08, 1);
}

export function stepCommentary(state, dt) {
  state.crowd = clamp(state.crowd - dt * 0.045, 0.12, 1);
  const c = state.commentary;
  c.t -= dt;
  if (c.t <= 0) {
    const next = c.queue.shift();
    if (next) {
      c.current = next.text;
      c.t = next.priority >= 3 ? 5.2 : 3.6;
    } else {
      c.t = 0.4;
    }
  }
}

export function crowdLabel(state) {
  if (state.crowd > 0.8) return "The crowd is deafening!";
  if (state.crowd > 0.55) return "The crowd roars them on";
  if (state.crowd > 0.32) return "A lively atmosphere";
  return "A tense, quiet stadium";
}
