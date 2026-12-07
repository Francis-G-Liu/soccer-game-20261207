# soccer-game-20261207

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Francis-G-Liu/soccer-game-20261207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Verdant Derby** — an original seven-a-side soccer game under the floodlights.
You steer the Harbor Comets against the Ember Wolves in three-minute matches:
shape a move with passes into space, press in pairs to win it back, charge a
shot until it lifts off the turf, and beat a keeper who reads the flight and
dives. Everything is drawn and sounded in code — striped pitch, numbered
kits, a crowd that bounces when the ball crosses the line, whistles, post
clangs and goal horns synthesized with WebAudio.

## Features

- 7v7 matches with goalkeepers, defenders, midfielders and forwards on both sides
- Auto-switching control of the nearest Comet, with a manual switch on Q
- Mouse-aimed passing to the teammate the aim selects, with lead balls into runs
- Hold-to-charge shooting: power lifts the ball, so overcooked shots sail over
- Tackle lunges, poke-aways on sprinting carriers, and stamina-managed sprinting
- Team AI that holds a shape, makes runs in behind, presses in pairs and marks
- Keepers who set on the arc, dive at shots, parry or catch, then distribute
- Throw-ins, corners and goal kicks, goal celebrations with confetti, kickoff resets
- A broadcast scoreboard with match clock, scorers, shots and possession at full time
- Three difficulties (Amateur, Pro, Legend) and fully synthesized sound

## Controls

| Action | Input |
| --- | --- |
| Move | WASD or arrow keys |
| Sprint | Shift (drains stamina) |
| Pass | X or left click, aimed with the mouse |
| Shoot | Hold Space to charge, release to shoot toward the mouse |
| Tackle | X, Space or click while defending |
| Switch player | Q (control also switches automatically) |
| Pause | P or Esc |
| Mute | M |

## Run it

```
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step and no
network requests: the game is the static files under `game/`.

<sub>Entered on [make.fun](https://make.fun/?ref=weyfgvzj&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
