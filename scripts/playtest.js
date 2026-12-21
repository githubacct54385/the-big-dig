// Bot playtests. Usage: node scripts/playtest.js [--games 10000] [--levels 10] [--json out.json]
import { writeFileSync } from 'node:fs';
import { playGame } from '../src/sim.js';

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const GAMES = Number(arg('games', 10000));
const LEVELS = Number(arg('levels', 10));
const out = arg('json', null);

function run(players, stealCost, bots, games, seedBase) {
  const r = {
    players, stealCost, bots: bots.join('/'), games, firstWins: 0, seatWins: new Array(players).fill(0),
    steals: 0, turns: 0, coins: 0, capHits: 0, protectViolations: 0, stealsWithin2: 0, botWins: {},
  };
  for (let g = 0; g < games; g++) {
    const res = playGame({ seed: seedBase + g, players, levels: LEVELS, stealCost, bots });
    const share = 1 / res.winners.length; // ties split the win
    for (const w of res.winners) r.seatWins[w] += share;
    r.steals += res.steals; r.turns += res.turns; r.coins += res.total;
    r.capHits += res.stuck ? 1 : 0; r.protectViolations += res.protectViolations;
  }
  r.seatWinRate = r.seatWins.map((w) => w / games);
  r.firstWinRate = r.seatWinRate[0];
  r.expected = 1 / players;
  r.avgSteals = r.steals / games; r.avgTurns = r.turns / games; r.avgCoins = r.coins / games;
  r.pass = {
    firstPlayer: Math.abs(r.firstWinRate - r.expected) <= 0.03,
    noStuck: r.capHits === 0,
    protection: r.protectViolations === 0,
  };
  return r;
}

const results = [];
const pct = (x) => (100 * x).toFixed(1) + '%';
console.log(`Bot playtests: ${GAMES} games per row, ${LEVELS} levels\n`);
console.log('players steal  bots           1st-win  expected  seat win rates          steals  turns  coins   stuck  protect-breaks  PASS');
for (const players of [2, 3, 4]) {
  for (const stealCost of [0, 2]) {
    const r = run(players, stealCost, new Array(players).fill('random'), GAMES, 1000);
    results.push(r);
    const ok = Object.values(r.pass).every(Boolean);
    console.log(`${String(players).padEnd(7)}${String(stealCost).padEnd(6)} ${r.bots.padEnd(14)} ${pct(r.firstWinRate).padStart(7)}  ${pct(r.expected).padStart(8)}  ${r.seatWinRate.map(pct).join(' ').padEnd(22)} ${r.avgSteals.toFixed(2).padStart(6)} ${r.avgTurns.toFixed(0).padStart(6)} ${r.avgCoins.toFixed(0).padStart(6)} ${String(r.capHits).padStart(6)} ${String(r.protectViolations).padStart(14)}  ${ok ? 'yes' : 'NO'}`);
  }
}
// Skill check: one greedy bot (in a rotating seat) against random bots.
console.log('\nSkill check (greedy bot in seat 0 vs random bots; also all-greedy fairness):');
const skillGames = Math.max(1000, Math.floor(GAMES / 2));
for (const players of [2, 3, 4]) {
  for (const stealCost of [0, 2]) {
    const bots = ['greedy', ...new Array(players - 1).fill('random')];
    const r = run(players, stealCost, bots, skillGames, 500000);
    const g = run(players, stealCost, new Array(players).fill('greedy'), Math.floor(skillGames / 2), 900000);
    r.allGreedyFirstWin = g.firstWinRate;
    r.allGreedyAvgSteals = g.avgSteals;
    r.allGreedyStuck = g.capHits;
    r.allGreedyProtect = g.protectViolations;
    r.kind = 'skill';
    results.push(r);
    console.log(`${players}p steal=${stealCost}: greedy wins ${pct(r.firstWinRate)} vs fair share ${pct(r.expected)}; all-greedy seat0 ${pct(g.firstWinRate)}; greedy avg steals ${g.avgSteals.toFixed(2)}; stuck ${g.capHits}; breaks ${g.protectViolations}`);
  }
}
if (out) writeFileSync(out, JSON.stringify(results, null, 2));
