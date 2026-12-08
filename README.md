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

Pick your team, opponent, difficulty (Amateur / Pro / Legend), conditions (day, night under lights, or rain), mode (Quick Match or the 3-round Aurora Cup) and half length, then hit **PLAY MATCH**.

## Controls

| Action | Keys |
| --- | --- |
| Move | WASD / arrow keys |
| Sprint (drains stamina) | Shift |
| Pass | J |
| Through ball | K |
| Shoot | Hold L to charge, aim with W/S, bend with A/D, release |
| Tackle / switch player | Space |
| Substitute | T |
| Pause / restart | P / R |

Touch controls (virtual joystick + PASS / THRU / SHOOT / TACKLE buttons) appear on small screens.

## What's in the match

- **Full match flow** — two halves with a side switch, stoppage time, golden-goal extra time, and a best-of-five penalty shootout.
- **Real rules** — fouls, free kicks and penalties, yellow/red cards with send-offs, offside, throw-ins, corners, goal kicks, and 3 substitutions with stamina/fatigue.
- **Depth** — charged shots with an aim arrow and curve, through balls, sprinting, tackling; AI pressing, marking, through-ball runs and goalkeeper positioning. Difficulty tiers visibly change AI pressure and reaction time.
- **Broadcast presentation** — smooth follow camera that zooms on attacks, skippable goal replays, live stats (possession, shots, on target), a momentum indicator, weather/night variants, a cup bracket view, persistent settings, WebAudio sound effects, and a fixed-timestep 60 Hz simulation decoupled from rendering.

## Structure

- `game/index.html` + `game/style.css` — page, scoreboard, menus and overlays
- `game/src/config.js` — teams, difficulty tiers, pitch constants, seeded RNG
- `game/src/state.js` — match state, formations, kickoff resets, cup bracket
- `game/src/physics.js` — ball flight, passing, shooting, tackling, stamina
- `game/src/ai.js` — team shape, pressing, marking, runs, goalkeeper
- `game/src/rules.js` — offside, fouls, cards, set pieces, substitutions
- `game/src/match.js` — halves, stoppage, golden goal, shootout, replay
- `game/src/render.js` — broadcast camera, pitch, players, weather
- `game/src/ui.js` — scoreboard, stats panel, banners, bracket
- `game/src/input.js` / `game/src/audio.js` — keyboard + touch, WebAudio sounds
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`

## Hand-in

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots live in `screenshots/` (the first by name is the cover). Validation notes are in `VALIDATION.md`.

---

Made for [make.fun](https://make.fun/c/best-soccer-game-20261207-1600?ref=weyfgvzj) · ref=weyfgvzj
