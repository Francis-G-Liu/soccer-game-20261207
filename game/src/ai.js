// Team AI: formation shape, pressing, marking, through balls, goalkeeper positioning and decisions.
import { PITCH, DIFFICULTY } from "./config.js";
import { onPitchPlayers, homeSpot, goalX, ownGoalX } from "./state.js";
import { movePlayerToward, dist, predictBall, ballSpeed } from "./physics.js";
import { doPass, doShoot, tryTackle, nearestPlayer, openness } from "./rules.js";

// How hard a side chases the game: trailing late pushes the whole block up
// and adds a presser; leading late drops it deeper to protect the box.
export function teamUrgency(match, team) {
  const diff = match.score[team] - match.score[1 - team];
  const frac = Math.min(1, match.clock / Math.max(1, match.periodLength));
  const late = match.half === 2 || match.golden ? frac : frac * 0.35;
  let u = 0;
  if (diff < 0) u = Math.min(1, 0.3 + late * 0.8 + (-diff - 1) * 0.2);
  else if (diff > 0) u = -Math.min(1, late * 0.85);
  return u;
}

function shapeSpot(match, p) {
  // Home spot pulled toward the ball so the whole team shifts as one block.
  const home = homeSpot(match, p);
  const bx = match.ball.x, by = match.ball.y;
  const pull = p.role === "GK" ? 0 : 0.3;
  const teamHas = match.ball.owner && match.ball.owner.team === p.team;
  const urgency = p.team === match.humanTeam ? 0 : teamUrgency(match, p.team);
  const push = (teamHas ? match.attackDir[p.team] * 9 : -match.attackDir[p.team] * 2)
    + match.attackDir[p.team] * urgency * 9;
  return {
    x: home.x + (bx - PITCH.width / 2) * pull + push,
    y: home.y + (by - PITCH.height / 2) * pull * 0.8,
  };
}

function markTarget(match, p) {
  // Goal-side of the nearest opponent in my zone.
  const gx = ownGoalX(match, p.team);
  let best = null, bd = 1e9;
  for (const o of onPitchPlayers(match, 1 - p.team)) {
    if (o.role === "GK") continue;
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < bd) { bd = d; best = o; }
  }
  if (!best || bd > 26) return shapeSpot(match, p);
  const ux = gx - best.x, uy = PITCH.height / 2 - best.y;
  const len = Math.hypot(ux, uy) || 1;
  return { x: best.x + (ux / len) * 2.2, y: best.y + (uy / len) * 2.2 };
}

function goalkeeperSpot(match, gk) {
  const gx = ownGoalX(match, gk.team);
  const cy = PITCH.height / 2;
  const b = match.ball;
  // Stand on the bisector between the ball and the goal centre, stepping out as play nears.
  const dx = b.x - gx, dy = b.y - cy;
  const d = Math.hypot(dx, dy) || 1;
  const out = Math.max(1.2, Math.min(7.5, 26 - d * 0.22));
  return { x: gx + (dx / d) * out, y: cy + (dy / d) * out * 0.55 };
}

function carrierDecision(match, p, diff) {
  const gx = goalX(match, p.team);
  const cy = PITCH.height / 2;
  const dGoal = dist(p.x, p.y, gx, cy);
  const nearOpp = nearestPlayer(match, 1 - p.team, p.x, p.y, null);
  const pressured = nearOpp && dist(p.x, p.y, nearOpp.x, nearOpp.y) < 3.2 && match.rng() < 0.65;
  const angle = Math.abs(p.y - cy);
  // Shoot when in range with a sight of goal.
  const shootRange = 30 * diff.aiShoot + 8;
  if (dGoal < shootRange && angle < 26 && match.rng() < 0.85 * diff.aiReact + 0.2) {
    const power = Math.min(1, 0.45 + dGoal / 34 + (match.rng() - 0.5) * 0.2);
    const curl = match.rng() < 0.4 ? (match.rng() - 0.5) * 1.6 : 0;
    doShoot(match, p, power, curl, (match.rng() - 0.5) * 0.8);
    return;
  }
  if (pressured || match.rng() < 0.22 * diff.aiReact) {
    const through = match.rng() < diff.throughRate && dGoal > 16;
    doPass(match, p, match.attackDir[p.team], (match.rng() - 0.5) * 0.8, through);
    return;
  }
  // Dribble toward goal, veering away from the nearest defender. Stronger
  // levels step past the challenge instead of running into it.
  let tx = gx, ty = cy + (p.y < cy ? -3 : 3);
  if (nearOpp) {
    const away = dist(p.x, p.y, nearOpp.x, nearOpp.y);
    const veer = 0.7 + diff.aiReact * 0.8;
    if (away < 5) { tx = p.x + (p.x - nearOpp.x) * veer + match.attackDir[p.team] * 7; ty = p.y + (p.y - nearOpp.y) * veer; }
  }
  p.target = { x: tx, y: ty };
}

export function updateAI(match, dt) {
  const diff = DIFFICULTY[match.difficulty];
  const b = match.ball;
  const owner = b.owner;
  for (const team of [0, 1]) {
    const players = onPitchPlayers(match, team);
    const isHumanTeam = team === match.humanTeam;
    // Pressers: the closest outfielders to the ball when defending. Your
    // team-mates always send two; the computer sends 1, 2 or 3 by level,
    // plus one more when it is chasing the game late on.
    const sorted = [...players].filter((p) => p.role !== "GK")
      .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
    let pressCount = isHumanTeam ? 2 : diff.pressers;
    if (!isHumanTeam && teamUrgency(match, team) > 0.5) pressCount += 1;
    const pressers = new Set(sorted.slice(0, Math.max(1, Math.min(4, pressCount))));
    const chaser = sorted[0];

    for (const p of players) {
      if (p === match.active && isHumanTeam) continue; // the human drives this one
      if (match.phase === "setpiece" && match.setpiece && p === match.setpiece.taker) continue; // main walks the taker to the ball
      if (match.phase !== "play" && match.phase !== "kickoff") {
        const s = shapeSpot(match, p);
        movePlayerToward(p, s.x, s.y, dt, 0.6);
        continue;
      }
      p.aiThink -= dt;
      const speedScale = (isHumanTeam ? 1 : diff.aiSpeed);

      if (p.role === "GK") {
        if (owner === p) {
          p.aiThink = Math.max(p.aiThink, 0.4);
          if (p.aiThink <= 0.45 && match.rng() < 0.05) {
            const dir = match.attackDir[team];
            doPass(match, p, dir, (match.rng() - 0.5), false);
          }
          const s = goalkeeperSpot(match, p);
          movePlayerToward(p, s.x, s.y, dt, 0.8);
        } else {
          const s = goalkeeperSpot(match, p);
          movePlayerToward(p, s.x, s.y, dt, 1.05 * diff.gkSkill + 0.25);
        }
        continue;
      }

      if (owner === p) {
        // AI ball carrier (the human team's carrier is match.active, handled in main).
        // Decision speed is part of the difficulty: Casual hesitates, World Class snaps.
        if (p.aiThink <= 0) { p.aiThink = (0.22 + match.rng() * 0.25) * (isHumanTeam ? 1 : diff.think); carrierDecision(match, p, diff); }
        const tired = isHumanTeam ? 0.88 : diff.tiredSpeed;
        if (b.owner === p) movePlayerToward(p, p.target.x || goalX(match, team), p.target.y || PITCH.height / 2, dt, speedScale * (p.stamina > 0.3 ? 1.05 : tired));
        continue;
      }

      if (!owner) {
        // Loose ball: the closest man chases, the intended receiver runs onto it.
        if (p === chaser || p === b.intended) {
          const pred = predictBall(b, Math.min(0.8, dist(p.x, p.y, b.x, b.y) / Math.max(4, p.speed)));
          movePlayerToward(p, pred.x, pred.y, dt, speedScale * 1.02);
        } else {
          const s = shapeSpot(match, p);
          movePlayerToward(p, s.x, s.y, dt, speedScale * 0.8);
        }
        continue;
      }

      if (owner.team === team) {
        // Support: hold shape, forwards run beyond the ball line.
        const s = shapeSpot(match, p);
        if ((p.role === "ST" || p.role === "LM" || p.role === "RM") && openness(match, p) > 5) {
          s.x += match.attackDir[team] * 12;
        }
        movePlayerToward(p, s.x, s.y, dt, speedScale * 0.85);
      } else {
        // Defending: press with the closest men, mark with the rest, tackle in range.
        if (pressers.has(p)) {
          movePlayerToward(p, owner.x, owner.y, dt, speedScale * (p.stamina > 0.25 ? 1.0 : 0.85));
          if (dist(p.x, p.y, owner.x, owner.y) < 2.4 && p.aiThink <= 0) {
            p.aiThink = 0.9 * (isHumanTeam ? 1 : diff.think);
            const slideRate = isHumanTeam ? 1 : diff.tackleRate;
            const slide = match.rng() < 0.18 * diff.press * slideRate;
            tryTackle(match, p, slide);
          }
        } else {
          const m = markTarget(match, p);
          movePlayerToward(p, m.x, m.y, dt, speedScale * 0.85);
        }
      }
    }
  }
}

export function pickActivePlayer(match) {
  // Human control: the carrier if we have it, else the man nearest the ball.
  const b = match.ball;
  if (b.owner && b.owner.team === match.humanTeam) return b.owner;
  const near = nearestPlayer(match, match.humanTeam, b.x, b.y, null);
  if (near && near.role === "GK" && b.owner && b.owner.team !== match.humanTeam) {
    const out = onPitchPlayers(match, match.humanTeam).filter((p) => p.role !== "GK");
    out.sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
    return out[0] || near;
  }
  return near;
}
