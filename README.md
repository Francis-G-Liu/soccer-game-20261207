# soccer-game-20261207

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Verdant Derby v2** — an original seven-a-side soccer game under the
floodlights, now with the full laws of the game. You steer the Harbor Comets
through two halves with swapped ends: shape a move with passes into
through-ball runs, bend a charged shot around the keeper, mind the offside
line, watch your tackles (fouls, cards and penalties are all live), bring
fresh legs on when the legs go, and if it is level at the whistle, settle it
with a golden goal or a penalty shootout. In Cup Run mode, win three
knockout rounds against sterner opposition to lift the Verdant Cup.
Everything is drawn and sounded in code — striped pitch, numbered kits, a
broadcast camera that follows the ball, goal replays, whistles, post clangs
and goal horns synthesized with WebAudio.

## Features

- 7v7 matches: goalkeepers, defenders, midfielders, forwards and a bench
- Two 90-second halves with swapped ends, half-time team talk, then
  golden-goal extra time and a best-of-five penalty shootout if still level
- The laws: fouls and free kicks, penalties for fouls in the box, yellow
  and red cards (a sent-off man leaves his team short), offside judged at
  the kick and whistled on the touch, throw-ins, corners and goal kicks
- Substitutions (B) against match fatigue; the CPU freshens its legs too
- Bending shots: move sideways as you strike and the ball curls (Magnus
  flight); charged shots lift, so overcooked ones sail over
- Smarter AI: forwards bend runs in behind for the through ball, defenders
  mark goal-side, a two-man press, sweeper-keepers who read the curve and
  dive, and difficulty that ramps when the CPU chases the game late
- Broadcast presentation: follow camera, live stats panel (possession,
  shots, fouls, corners), roster with stamina bars, goal replay ghost,
  confetti, crowd that roars, fully synthesized sound
- Cup Run: quarter-final, semi-final and final against the Ember Wolves,
  Granite Rovers and Solar Kings, with a live bracket
- Mouse-aimed passing, auto/manual player switching, stamina-managed
  sprinting, three difficulties, and touch controls (joystick + buttons)

## Controls

| Action | Input |
| --- | --- |
| Move | WASD or arrow keys (touch joystick on mobile) |
| Sprint | Shift (drains stamina) |
| Pass | X or left click, aimed with the mouse |
| Shoot | Hold Space to charge, release to shoot toward the mouse |
| Bend a shot | Move sideways while striking |
| Tackle | X, Space or click while defending (mind the referee) |
| Substitute | B |
| Switch player | Q (control also switches automatically) |
| Stats panels | T |
| Pause | P or Esc |
| Mute | M |

## Run it

```
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step and no
network requests: the game is the static files under `game/`.

<sub>Entered on [make.fun](https://make.fun/?ref=weyfgvzj&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
