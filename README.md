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

Pick your team, difficulty, mode and match conditions on the title screen, then kick off
(or just press **Enter**). Your setup — team, difficulty, conditions and sound — is
remembered on your device.

- **Move / aim:** WASD or arrow keys (or the touch thumbstick)
- **J** pass · **L** through ball · **K** hold to charge a shot, steer to bend it
- **Shift** sprint · **Space** tackle (double-tap for a sliding tackle)
- **Tab** live stats & lineups · **P / Esc** pause · **H** help · **M** mute

New to the game? The title screen has a three-step guide, and a coach line appears the
first time each situation comes up in a match. While you carry the ball, gold and green
lanes show where **J** and **L** will go, a ring around your player shows stamina, and
the momentum bar under the scoreboard tracks which side is applying pressure.

## What's in the match

Two halves with a side switch, golden-goal extra time and a penalty shootout on a draw;
fouls with free kicks, penalties, yellow and red cards; offside calls; throw-ins,
corners and goal kicks; substitutions and stamina; live stats and lineups; curved
shots with a speed streak and aim arrow; a broadcast camera that follows play; goal
replays with a quick restart; WebAudio sound with mute; keyboard and touch controls;
and a three-round knockout cup (quarter-final, semi-final, final) with a visible
bracket on the title, pause and full-time screens. Goals and set pieces add stoppage
time (the clock shows 45+2, and turns amber late on). Three match conditions change
the surface and the look: a clear day, light rain (the ball runs on, turns slide) and
a floodlit night final. The three difficulties are genuinely different opponents —
Casual sends one gentle presser, World Class sends three, decides instantly, tackles
hard and fields a keeper who owns his box — and a side trailing late on pushes up and
chases the game. The AI presses, marks, plays through balls and positions its
goalkeeper on the angle of the shot.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` with the kit's `buildDossier`.

## Source layout

- `game/src/main.js` — boot, screens, fixed-step match loop, coach hints and momentum
- `game/src/state.js` — teams, players, score, clock with added time, phases, goal confetti
- `game/src/settings.js` — setup, sound, coach hints and cup run remembered on the device
- `game/src/rules.js` — passes, shots, tackles, fouls, offside, set pieces, momentum
- `game/src/ai.js` — pressing by difficulty, marking, through balls, late-game urgency, goalkeeper play
- `game/src/physics.js` — ball flight, curve, height, posts, stamina and weather surface
- `game/src/render.js` — pitch, kits, weather and floodlights, pass lanes, aim arrow, camera and replays
- `game/src/input.js` — keyboard and touch controls
- `game/src/hud.js` — scorebar, momentum bar, coach line, cup bracket, stats and substitutions
- `game/src/audio.js` — synthesized kicks, whistles and crowd
- `game/src/shots.js` — screenshot staging and the built-in self-test (`?autotest=1`)

## License

MIT — see `LICENSE`.

---
<sub>Entered on [make.fun](https://make.fun/?ref=weyfgvzj&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
