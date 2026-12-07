# Harbourlight Cup

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete, original soccer game that plays offline in a desktop browser from its own
static files — no build step, no network requests. Built for the make.fun
"best soccer game" bounty by Francis-G-Liu.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

Pick your team, difficulty and mode on the title screen, then kick off.

- **Move / aim:** WASD or arrow keys (or the touch thumbstick)
- **J** pass · **L** through ball · **K** hold to charge a shot, steer to bend it
- **Shift** sprint · **Space** tackle (double-tap for a sliding tackle)
- **Tab** live stats & lineups · **P / Esc** pause · **M** mute

## What's in the match

Two halves with a side switch, golden-goal extra time and a penalty shootout on a draw;
fouls with free kicks, penalties, yellow and red cards; offside calls; throw-ins,
corners and goal kicks; substitutions and stamina; live stats and lineups; curved
shots; a broadcast camera that follows play; goal replays; WebAudio sound with mute;
keyboard and touch controls; and a three-round knockout cup (quarter-final, semi-final,
final). The AI presses, marks, plays through balls and positions its goalkeeper on the
angle of the shot.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` with the kit's `buildDossier`.

## Source layout

- `game/src/main.js` — boot, screens and the match loop
- `game/src/state.js` — teams, players, score, clock and match phases
- `game/src/rules.js` — passes, shots, tackles, fouls, offside, set pieces
- `game/src/ai.js` — pressing, marking, through balls, goalkeeper play
- `game/src/physics.js` — ball flight, curve, height, posts and stamina
- `game/src/render.js` — pitch, kits, broadcast camera and replays
- `game/src/input.js` — keyboard and touch controls
- `game/src/hud.js` — scorebar, stats, lineups and substitution screens
- `game/src/audio.js` — synthesized kicks, whistles and crowd
- `game/src/shots.js` — screenshot staging and the built-in self-test (`?autotest=1`)

## License

MIT — see `LICENSE`.

---
<sub>Entered on [make.fun](https://make.fun/?ref=weyfgvzj&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
