# Aurora League — Championship Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

[![GitHub stars](https://img.shields.io/github/stars/Francis-G-Liu/soccer-game-20261207?style=flat)](https://github.com/Francis-G-Liu/soccer-game-20261207)
[![GitHub last commit](https://img.shields.io/github/last-commit/Francis-G-Liu/soccer-game-20261207?style=flat)](https://github.com/Francis-G-Liu/soccer-game-20261207/commits)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A complete, original soccer game that plays offline in a desktop browser from its own files — built for the make.fun bounty **“Make the best soccer game”** (`best-soccer-game-20261207-1600`).

## Play

Open `game/index.html` through any static server, or run:

```bash
node serve.ts
# then open http://localhost:8080
```

Pick your team, opponent, formation (4-4-2 / 4-3-3 / 3-5-2), difficulty (Amateur / Pro / Legend), conditions (day, night under lights, or rain), mode (Quick Match or the 3-round Aurora Cup) and half length, then hit **PLAY MATCH** — or just press **Enter**. A short coach tutorial teaches the controls in your first match.

## Controls

| Action | Keys |
| --- | --- |
| Move | WASD / arrow keys |
| Sprint (drains stamina) | Shift |
| Pass (aimed by movement) | J |
| Through ball | K |
| Shoot | Hold L or mouse button to charge, aim with mouse or W/S, bend with A/D, release |
| Header | Release L as a cross arrives |
| Tackle / switch player | Space |
| Tactic (Defend / Balanced / Attack) | 1 / 2 / 3 |
| Formation (cycle) | F |
| Substitute | T |
| Pause / restart | P / R |

Touch controls (virtual joystick + PASS / THRU / SHOOT / TACKLE buttons) appear on small screens.

## What's in the match

- **Full match flow** — two halves with a side switch, stoppage time, golden-goal extra time, a best-of-five penalty shootout, and a champions' trophy ceremony in Cup mode.
- **Real rules** — fouls with the advantage rule, free kicks against a defensive wall, penalties, yellow/red cards with send-offs, offside (with the line flashed on screen), throw-ins, corner routines (near/far post), goal kicks, and 3 substitutions with stamina/fatigue.
- **Depth that rewards shaping a move** — directional passing, through balls, headers, charged curling shots with a mouse aim reticle; three formations and live tactics; AI pressing, counter-pressing, marking, through-ball runs and goalkeeper positioning. The AI adapts: losing late, it presses harder and pushes its line up; winning late, it protects the lead and freshens legs.
- **Broadcast presentation** — a live commentary ticker, a crowd that waves, flags and roars with the momentum, scorer celebrations at the corner flag, net ripple, screen shake, slow-motion goal replays, live stats with a match timeline, player ratings and a Man of the Match, patterned kits, ad boards, weather/night floodlights, a cup bracket view, persistent settings, a WebAudio crowd bed, and a fixed-timestep 60 Hz simulation with a pre-rendered pitch for a steady 60 fps.

## Structure

- `game/index.html` + `game/style.css` — page, scoreboard, ticker, menus, trophy and overlays
- `game/src/config.js` — teams and kit patterns, difficulty tiers, pitch constants, seeded RNG
- `game/src/tactics.js` — formations (4-4-2 / 4-3-3 / 3-5-2), tactics, adaptive AI curve
- `game/src/state.js` — match state, kickoff resets, ratings, timeline, cup bracket
- `game/src/physics.js` — ball flight, directional passing, shooting, headers, tackling, advantage
- `game/src/ai.js` — team shape, pressing and counter-pressing, marking, runs, goalkeeper
- `game/src/rules.js` — offside, fouls, cards, set pieces and walls, substitutions
- `game/src/match.js` — halves, stoppage, golden goal, shootout, celebrations, replay
- `game/src/commentary.js` — commentary ticker lines and the crowd excitement model
- `game/src/tutorial.js` — the first-match coach: move, pass, shoot, defend
- `game/src/render.js` — broadcast camera, pre-rendered pitch, crowd, patterned kits, weather
- `game/src/ui.js` — scoreboard, stats and timeline, ticker, coach, bracket, trophy view
- `game/src/input.js` / `game/src/audio.js` — keyboard + mouse + touch, WebAudio crowd and effects
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`

## Hand-in

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots live in `screenshots/` (the first by name is the cover). Validation notes are in `VALIDATION.md`.

---

Made for [make.fun](https://make.fun/c/best-soccer-game-20261207-1600?ref=weyfgvzj) · ref=weyfgvzj
