// Bot playtests. Usage:
//   node scripts/playtest.js [--games 10000] [--levels 10] [--json out.json]
//   node scripts/playtest.js --tune [--games 2000]     (compares move range, hazards, board size, steal range)
import { writeFileSync } from 'node:fs';
import { playGame } from '../src/sim.js';
import { RULES, generateLevel, boardSize, startPositions, turnDistance, canStandOn } from '../src/logic.js';

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const GAMES = Number(arg('games', 10000));
const LEVELS = Number(arg('levels', 10));
const out = arg('json', null);
const DRY_LIMIT = 40; // turns in a row without a single dig before we call it an endless chase

function run(players, stealCost, bots, games, seedBase) {
  const r = {
    players, stealCost, bots: bots.join('/'), games, seatWins: new Array(players).fill(0),
    steals: 0, turns: 0, coins: 0, capHits: 0, protectViolations: 0, maxDry: 0, chases: 0, grapples: 0, boots: 0, pushes: 0,
  };
  for (let g = 0; g < games; g++) {
    const res = playGame({ seed: seedBase + g, players, levels: LEVELS, stealCost, bots });
    const share = 1 / res.winners.length; // ties split the win
    for (const w of res.winners) r.seatWins[w] += share;
    r.steals += res.steals; r.turns += res.turns; r.coins += res.total;
    r.capHits += res.stuck ? 1 : 0; r.protectViolations += res.protectViolations;
    r.maxDry = Math.max(r.maxDry, res.maxDry); r.chases += res.maxDry >= DRY_LIMIT ? 1 : 0;
    r.grapples += res.grapples; r.pushes += res.pushes; r.boots += res.boots;
  }
  r.seatWinRate = r.seatWins.map((w) => w / games);
  r.firstWinRate = r.seatWinRate[0];
  r.expected = 1 / players;
  r.worstSeatGap = Math.max(...r.seatWinRate.map((x) => Math.abs(x - r.expected)));
  r.avgSteals = r.steals / games; r.avgTurns = r.turns / games; r.avgCoins = r.coins / games;
  r.avgGrapples = r.grapples / games; r.avgPushes = r.pushes / games; r.avgBoots = r.boots / games;
  r.pass = {
    firstPlayer: Math.abs(r.firstWinRate - r.expected) <= 0.03,
    everySeat: r.worstSeatGap <= 0.03,
    noStuck: r.capHits === 0,
    noEndlessChase: r.chases === 0,
    protection: r.protectViolations === 0,
  };
  return r;
}

// Level audit: every level of every board must keep all open squares reachable, with nothing
// valuable under a boulder or sinkhole. Counts levels that break the rule (must be 0).
function auditLevels(seeds = 400) {
  let bad = 0, levels = 0, hazards = 0;
  for (const players of [2, 3, 4]) {
    const { cols, rows } = boardSize(players);
    for (let seed = 0; seed < seeds; seed++) for (let level = 0; level < LEVELS; level++) {
      const { tiles, terrain } = generateLevel(seed, level, 'stone', players);
      levels += 1; hazards += terrain.filter(Boolean).length;
      const g = { cols, rows, terrain, tiles, players: [], phase: 'playing' };
      const starts = startPositions(cols, rows, players);
      let ok = true;
      for (const st of starts) {
        const d = turnDistance(g, st, { from: true });
        terrain.forEach((k, i) => { if (canStandOn(g, i % cols, Math.floor(i / cols)) && !d.has(i)) ok = false; });
      }
      terrain.forEach((k, i) => { if (k && k !== 'mud' && tiles[i].kind !== 'sand') ok = false; });
      tiles.forEach((t, i) => { if ((t.kind === 'key' || t.kind === 'chest') && !canStandOn({ cols, rows, terrain }, i % cols, Math.floor(i / cols))) ok = false; });
      if (!ok) bad += 1;
    }
  }
  return { levels, hazards, bad };
}

const pct = (x) => (100 * x).toFixed(1) + '%';
const results = [];

if (args.includes('--tune')) {
  // Knobs: move range, board size for 4 players, steal range. Random bots, 3 and 4 players.
  const base = { hazards: { ...RULES.hazards }, moveRange: RULES.moveRange, stealRange: RULES.stealRange, b4: [...RULES.boards[4]], b3: [...RULES.boards[3]] };
  const variants = [
    ['move 2 (chosen)', () => {}],
    ['move 3 (old)', () => { RULES.moveRange = 3; }],
    ['move 4', () => { RULES.moveRange = 4; }],
    ['no hazards', () => { RULES.hazards = { ...RULES.hazards, rock: 0, mud: 0, hole: 0, extraFromLevel: 99, extra4p: 0 }; }],
    ['steal range 2', () => { RULES.stealRange = 2; }],
    ['4p board 7x5', () => { RULES.boards[4] = [7, 5]; }],
    ['4p board 8x6', () => { RULES.boards[4] = [8, 6]; }],
    ['3p board 8x6', () => { RULES.boards[3] = [8, 6]; }],
  ];
  console.log(`Tuning: ${GAMES} games per cell, ${LEVELS} levels, free steal, all-greedy bots (skilled play)\n`);
  console.log('variant            players  turns  steals  1st-win  worst-seat-gap  max-dry  endless  stuck');
  for (const [name, apply] of variants) {
    RULES.hazards = base.hazards; RULES.moveRange = base.moveRange; RULES.stealRange = base.stealRange; RULES.boards[4] = [...base.b4]; RULES.boards[3] = [...base.b3];
    apply();
    for (const players of [2, 3, 4]) {
      const r = run(players, 0, new Array(players).fill('greedy'), GAMES, 700000);
      r.variant = name; r.kind = 'tune'; results.push(r);
      console.log(`${name.padEnd(18)} ${String(players).padEnd(8)} ${r.avgTurns.toFixed(0).padStart(5)} ${r.avgSteals.toFixed(2).padStart(7)} ${pct(r.firstWinRate).padStart(8)} ${pct(r.worstSeatGap).padStart(14)} ${String(r.maxDry).padStart(8)} ${String(r.chases).padStart(8)} ${String(r.capHits).padStart(6)}`);
    }
  }
} else {
  console.log(`Bot playtests: ${GAMES} games per row, ${LEVELS} levels, move ${RULES.moveRange}, steal range ${RULES.stealRange}, hazards on\n`);
  const audit = auditLevels();
  console.log(`Level audit: ${audit.levels} levels, ${audit.hazards} hazard squares, ${audit.bad} levels with an unreachable square or buried treasure.\n`);
  if (audit.bad) { console.error('PLAYTEST FAILED: unreachable squares'); process.exit(1); }
  results.push({ kind: 'audit', ...audit });
  console.log('players steal  bots           1st-win  expected  seat win rates          steals  turns  coins   stuck  chases  max-dry  protect-breaks  PASS');
  for (const players of [2, 3, 4]) {
    for (const stealCost of [0, 2]) {
      const r = run(players, stealCost, new Array(players).fill('random'), GAMES, 1000);
      results.push(r);
      const ok = Object.values(r.pass).every(Boolean);
      console.log(`${String(players).padEnd(7)}${String(stealCost).padEnd(6)} ${r.bots.padEnd(14)} ${pct(r.firstWinRate).padStart(7)}  ${pct(r.expected).padStart(8)}  ${r.seatWinRate.map(pct).join(' ').padEnd(22)} ${r.avgSteals.toFixed(2).padStart(6)} ${r.avgTurns.toFixed(0).padStart(6)} ${r.avgCoins.toFixed(0).padStart(6)} ${String(r.capHits).padStart(6)} ${String(r.chases).padStart(7)} ${String(r.maxDry).padStart(8)} ${String(r.protectViolations).padStart(14)}  ${ok ? 'yes' : 'NO'}`);
    }
  }
  // Skill check: one greedy bot (seat 0) against random bots; and all-greedy games (chases and steals).
  console.log('\nSkill check (greedy bot in seat 0 vs random bots; all-greedy columns show fairness, chases and power-up use):');
  const skillGames = Math.max(1000, Math.floor(GAMES / 2));
  for (const players of [2, 3, 4]) {
    for (const stealCost of [0, 2]) {
      const bots = ['greedy', ...new Array(players - 1).fill('random')];
      const r = run(players, stealCost, bots, skillGames, 500000);
      const g = run(players, stealCost, new Array(players).fill('greedy'), Math.floor(skillGames / 2), 900000);
      r.allGreedy = { firstWinRate: g.firstWinRate, seatWinRate: g.seatWinRate, worstSeatGap: g.worstSeatGap, avgSteals: g.avgSteals, avgTurns: g.avgTurns, stuck: g.capHits, chases: g.chases, maxDry: g.maxDry, protect: g.protectViolations, avgGrapples: g.avgGrapples, avgBoots: g.avgBoots };
      r.kind = 'skill';
      results.push(r);
      console.log(`${players}p steal=${stealCost}: greedy wins ${pct(r.firstWinRate)} vs fair share ${pct(r.expected)}; all-greedy seat-0 ${pct(g.firstWinRate)}, worst seat gap ${pct(g.worstSeatGap)}; steals ${g.avgSteals.toFixed(2)}/game; hooks ${g.avgGrapples.toFixed(2)}, pushes ${g.avgPushes.toFixed(2)}, boots ${g.avgBoots.toFixed(2)}; stuck ${g.capHits}; chases ${g.chases} (max dry ${g.maxDry}); breaks ${g.protectViolations}`);
    }
  }
}
if (out) writeFileSync(out, JSON.stringify(results, null, 2));

// Exit code: stuck games, endless chases and broken steal protection always fail the run.
// Fairness rows only fail with enough games for the numbers to mean something (noise is ~2 points at 500 games).
if (!args.includes('--tune')) {
  const rows = results.filter((r) => r.kind !== 'skill' && r.kind !== 'audit');
  const hard = rows.filter((r) => !r.pass.noStuck || !r.pass.noEndlessChase || !r.pass.protection);
  const soft = GAMES >= 5000 ? rows.filter((r) => !r.pass.firstPlayer || !r.pass.everySeat) : [];
  const skillBad = results.filter((r) => r.kind === 'skill' && (r.allGreedy.stuck || r.allGreedy.chases || r.allGreedy.protect));
  if (hard.length || soft.length || skillBad.length) { console.error(`\nPLAYTEST FAILED: ${hard.length} hard, ${soft.length} fairness, ${skillBad.length} skill rows`); process.exit(1); }
  console.log('\nPlaytest passed.');
}
