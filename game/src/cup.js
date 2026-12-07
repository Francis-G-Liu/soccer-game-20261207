// cup.js — Verdant Derby's cup run: three knockout rounds against sterner
// opposition each time (quarter-final, semi-final, final), with the bracket
// kept across matches so a win visibly advances the Comets toward the
// trophy. Exhibition matches ignore all of this.

export const CUP_ROUNDS = [
  {
    id: 'qf', label: 'Quarter-final', skill: 0,
    opponent: {
      name: 'Ember Wolves', short: 'WOL',
      shirt: '#c22f3d', shirtDark: '#96222f', trim: '#1c1c22', shorts: '#23232b', gkShirt: '#8a5fd6',
    },
  },
  {
    id: 'sf', label: 'Semi-final', skill: 1,
    opponent: {
      name: 'Granite Rovers', short: 'GRA',
      shirt: '#5a6f9e', shirtDark: '#42557a', trim: '#ffffff', shorts: '#1d2430', gkShirt: '#ff9f43',
    },
  },
  {
    id: 'final', label: 'Final', skill: 2,
    opponent: {
      name: 'Solar Kings', short: 'SOL',
      shirt: '#e8b91c', shirtDark: '#b98f12', trim: '#23232b', shorts: '#23232b', gkShirt: '#c22f3d',
    },
  },
];

export function createCup() {
  return {
    round: 0,          // index into CUP_ROUNDS
    results: [],       // { round, comets, wolves, pens, won }
    champion: false,
    eliminated: false,
  };
}

export function cupOpponent(cup) {
  return CUP_ROUNDS[Math.min(cup.round, CUP_ROUNDS.length - 1)];
}

// Dress the Wolves squad in this round's opponent identity.
export function applyCupOpponent(world) {
  const round = cupOpponent(world.cup);
  const opp = round.opponent;
  Object.assign(world.teams.wolves, {
    name: opp.name, short: opp.short,
    shirt: opp.shirt, shirtDark: opp.shirtDark, trim: opp.trim,
    shorts: opp.shorts, gkShirt: opp.gkShirt,
  });
  world.cupSkill = round.skill;
}

// Record a finished cup match. Returns 'advance' | 'champion' | 'out'.
export function recordCupResult(world, cometsWon) {
  const cup = world.cup;
  cup.results.push({
    round: CUP_ROUNDS[cup.round].label,
    opponent: CUP_ROUNDS[cup.round].opponent.name,
    comets: world.score.comets,
    wolves: world.score.wolves,
    pens: world.pens ? { comets: world.pens.score.comets, wolves: world.pens.score.wolves } : null,
    won: cometsWon,
  });
  if (!cometsWon) { cup.eliminated = true; return 'out'; }
  if (cup.round >= CUP_ROUNDS.length - 1) { cup.champion = true; return 'champion'; }
  cup.round++;
  return 'advance';
}
