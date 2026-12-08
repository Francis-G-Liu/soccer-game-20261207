# Validation — Aurora League (soccer v5)

Validated 2026-12-08 with Playwright (Chromium, viewport 1280×800) via `tools/validate.py`.
Machine-readable report: `tools/validation-report.json`.

## Results

- **Console errors: 0** across menu, match play, goal/replay, cup bracket and shootout scenes.
- **Self-tests: 17/17 passed** (`?autotest=1`):
  - match advances and the clock runs; 22 players on the pitch
  - substitution works and decrements the allowance (3 → 2)
  - yellow card issued; second yellow sends the player off (red card)
  - offside position detected; offside called and a free kick awarded
  - shot registered in stats; shot resolves to a goal or a restart
  - goal increments the score and starts the celebration; goal sequence returns to play via replay/kickoff
  - penalty shootout starts and resolves to a winner
  - first half ends at half time; second half switches sides (team 0 keeper defends the right goal)
  - second-half goal at the left end counts for team 0 (side-switch attribution)
- **Full match simulated to completion**: menu → Play → keyboard move/pass/charged shot → bot-driven fast-forward through both halves to **full time**. Final bot match: Aurora FC 8 – 2 Ember United, shots 26–24, on target 26–19, fouls 6–18, corners 5–0, cards 3–4. Tackles, saves, a penalty (taken), yellow/red cards and a post strike all occurred naturally during the run. (The validation bot plays near-optimally — perfect chasing and tackling — so it out-possesses the AI; a human faces a closer contest, and Legend raises AI speed, pressing and keeper reach further.)
- **Shootout path**: covered by the self-tests (starts, alternates kicks, resolves to a winner) and visually checked with the `?shot=shootout` scene.
- **Title menu**: asserted to contain the game title and the PLAY MATCH button; team/opponent/difficulty/conditions/mode/half-length selects all present.
- **Screenshots** (real browser renders, visually inspected): `screenshots/1-cover.jpg` (wide kickoff: full pitch, both goals, both teams, ball, scoreboard, clock), `2-play.jpg` (attacking play with charged-shot aim arrow, shot-power bar, live stats), `3-goal.jpg` (goal moment at night: ball in the net, confetti, GOAL banner), `4-cup.jpg` (Aurora Cup bracket with quarter-final results and semi-final ties). Each is a 1280×800 JPEG under 101 KB.
- **Hand-in**: `MAKEFUN_OUTPUT_DIR=out node main.ts` writes `dossier.json` (610 KB, under the 1.5 MiB cap); two consecutive runs produce byte-identical output (sha256 verified). `game/` contains no external URLs — every reference resolves inside `game/`.
