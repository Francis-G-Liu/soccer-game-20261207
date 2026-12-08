# Validation — Aurora Cup Soccer v7

Driver: Playwright (headless Chromium) against `node serve.ts`, viewport 1280×800
plus a 390×700 touch viewport. Script: `shot-tools/soccer-v7-validate.mjs`
(scratch tooling outside this repository).

## Results (final run)

| # | Check | Result |
|---|-------|--------|
| 1 | Page loads, menu visible | PASS |
| 2 | Match running in play phase after kickoff + keyboard input | PASS |
| 3 | Goal registered (staged attack, far-post finish) | PASS — score 2–1 |
| 4 | Full match completes (fast-forwarded simulation to full time) | PASS — 2–3, winner HAR |
| 5 | Result panel shown at full time | PASS |
| 6 | Penalty shootout phase reached | PASS |
| 7 | Shootout resolves to a winner | PASS — AUR |
| 8 | Gold Cup bracket visible | PASS |
| 9 | Mobile 390px match runs | PASS |
| 10 | Zero console errors (desktop + mobile) | PASS — 0 errors |
| 11 | No external network requests | PASS — 0 external requests |

11/11 passed. Console errors: 0. External requests: 0 (game is fully offline).

## Hand-in checks

- `MAKEFUN_OUTPUT_DIR=<dir> node main.ts` run twice: `dossier.json` byte-identical
  (581,871 bytes, under the 1.5 MiB cap).
- Screenshots: 4 JPEGs, 81–104 KB each (cap 256 KiB), 1280×800 (long side ≤ 1280,
  short side ≥ 480).
- No `http:`/`https:` references anywhere under `game/`; every load is a local file.
- Repository tree: no dotfiles other than `.makefun/owner.json`; no `out/` build dirs.

## Screenshots

- `screenshots/1-cover.jpg` — title menu over the live attract-mode match (pitch, both teams, scoreboard, clock, live stats).
- `screenshots/2-play.jpg` — open play at 38', 1–1, controlled player on the ball, momentum bar and commentary ticker live.
- `screenshots/3-goal.jpg` — goal moment: GOAL banner, confetti, ball in the net, scorer named in the ticker.
- `screenshots/4-cup.jpg` — Gold Cup bracket: quarter-final won 2–1, semi-final up next.
