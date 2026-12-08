# Floodlight Final II — Golden Goal Edition

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete, original soccer game that runs offline in a desktop browser from its own files. Harbor City (teal) face Ember Town (amber) under the floodlights in a broadcast view that keeps the whole pitch, both goals, the scoreboard and the clock in frame at all times. The title screen is already a live match: an AI-vs-AI demo attacks behind the title until you take control.

## What's new in this edition

- **Keeper dives** — the keeper reads the shot, sets on the angle, then commits to a full-stretch dive with extended reach; weak shots are caught, rockets are parried wide
- **Shot preview** — hold shoot to charge: a power bar fills above the striker while dotted markers trace the exact curved flight the ball will take
- **Slow-motion goal replay** — every goal replays at 0.38× speed under a thin letterbox before the celebration and kick-off
- **Crowd wave** — a Mexican wave sweeps the stands, rising with shots and goals; the synthesized crowd swells with it
- **Bigger, clearer players** — shirts, numbers, run cycles and the spinning ball read cleanly at full-pitch zoom; the scorebug now carries momentum, possession, shots and saves

## Play

Run `node serve.ts` and open http://localhost:8080, or serve the `game/` folder with any static HTTP server. Press **Enter** to kick off.

| Action | Keys |
| --- | --- |
| Move | WASD or arrow keys |
| Sprint | Shift (drains stamina) |
| Pass | J — directional, or click a spot with the mouse |
| Through ball | K — slips a runner in behind |
| Shoot | Hold Space (or L) to charge, release to fire; aim with the mouse for curve — the dotted preview shows the bend |
| Tackle | J when defending |
| Call a press | E — two teammates hunt the ball |
| Switch player | Q |
| Substitute | T — fresh legs for your most tired player (3 per match) |
| Pause | P |
| Day / night | N |
| Sound | M |
| Settings | S on the title screen (difficulty, half length, rain, cup mode) |

Touch screens get a virtual stick plus PASS and SHOOT buttons.

## The match

- Two halves with stoppage time and a half-time change of ends
- Golden-goal extra time and a best-of-five penalty shootout (then sudden death) when a cup tie is level
- Fouls with free kicks and a 9.15 m wall, penalties in the box, yellow and red cards, sendings-off
- Offside judged at the pass, advantage played by the referee, throw-ins, corners and goal kicks
- Directional passing, through balls, charged shots that bend, pressing and man-marking AI, and a keeper who anticipates and dives
- Stamina and three substitutions, three difficulty levels, live stats and a momentum bar, commentary, goal celebrations with a slow replay
- Day, floodlit night and rain, synthesized WebAudio crowd and whistle, and a three-round knockout cup with a bracket
- Settings persist between visits; the simulation runs on a fixed 60 Hz step

## Layout

- `game/` — the static game (no build step, no network requests); source is split by job under `game/src/` (`config`, `state`, `physics`, `ai`, `rules`, `render`, `input`, `audio`, `shots`, `main`)
- `screenshots/` — four real renders of the game, the first by name the cover
- `main.ts` — copies `game/` and `screenshots/` to the output directory and writes `dossier.json`
- `serve.ts` — local static server for `game/`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

Hand in locally with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

Entered in the make.fun bounty [Make the best soccer game](https://make.fun/bounty/best-soccer-game-20261207-1600?ref=weyfgvzj). Licensed under the MIT License.
