// Bot playtests. Usage:
//   node scripts/playtest.js [--games 10000] [--levels 10] [--json out.json] [--critters off|on|both]
//   node scripts/playtest.js --tune [--games 2000]     (compares move range, hazards, board size, steal range)
// "critters" is the Monsters menu switch (snapping plants, the key thief, roaming monsters, the chest guardian).
// The default `both` runs the whole matrix with it off and on, then compares the two.
import { writeFileSync } from 'node:fs';
import { playGame } from '../src/sim.js';
import { RULES, generateLevel, boardSize, startPositions, turnDistance, canStandOn } from '../src/logic.js';
import { levelFeatures } from '../src/critters.js';

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const GAMES = Number(arg('games', 10000));
const LEVELS = Number(arg('levels', 10));
const out = arg('json', null);
const CRITTERS = arg('critters', 'both');
const DRY_LIMIT = 40; // turns in a row without a single dig before we call it an endless chase
// Monster gates (see docs/roadmap.md): the thief may grab the key at most this often per appearance,
// and a guardian that needs its fallback (it got bored) at most this often.
const THIEF_STEAL_LIMIT = 0.6;
const GUARDIAN_FALLBACK_LIMIT = 0.3;
const LENGTH_LIMIT = 0.25; // monster-on games within 25% of the length of monster-off games

function run(players, stealCost, bots, games, seedBase, critters = false) {
  const r = {
    players, stealCost, critters, bots: bots.join('/'), games, seatWins: new Array(players).fill(0), seen: {},
    steals: 0, turns: 0, coins: 0, capHits: 0, protectViolations: 0, maxDry: 0, chases: 0, grapples: 0, boots: 0, pushes: 0,
  };
  for (let g = 0; g < games; g++) {
    const res = playGame({ seed: seedBase + g, players, levels: LEVELS, stealCost, bots, critters });
    for (const [k, v] of Object.entries(res.seen)) r.seen[k] = (r.seen[k] ?? 0) + v;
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
// valuable under a boulder or sinkhole. With monsters on it also checks the plants (never on a start pad,
// the key or a chest, never walling anybody off), the monsters and the guardian (and the swords that beat it).
// Counts levels that break a rule (must be 0).
function auditLevels(seeds = 400, critters = false) {
  let bad = 0, levels = 0, hazards = 0, plants = 0, guardians = 0, monsters = 0;
  for (const players of [2, 3, 4]) {
    const { cols, rows } = boardSize(players);
    for (let seed = 0; seed < seeds; seed++) for (let level = 0; level < LEVELS; level++) {
      const lv = generateLevel(seed, level, 'stone', players, true, critters ? { levels: LEVELS } : null);
      const { tiles, terrain } = lv;
      levels += 1; hazards += terrain.filter(Boolean).length;
      const g = { cols, rows, terrain, tiles, players: [], phase: 'playing' };
      const starts = startPositions(cols, rows, players);
      let ok = true;
      for (const st of starts) {
        const d = turnDistance(g, st, { from: true });
        terrain.forEach((k, i) => { if (k !== 'plant' && canStandOn(g, i % cols, Math.floor(i / cols)) && !d.has(i)) ok = false; });
        if (terrain[st.y * cols + st.x]) ok = false;
      }
      terrain.forEach((k, i) => { if (k && k !== 'mud' && tiles[i].kind !== 'sand') ok = false; });
      tiles.forEach((t, i) => { if ((t.kind === 'key' || t.kind === 'chest') && !canStandOn({ cols, rows, terrain }, i % cols, Math.floor(i / cols))) ok = false; });
      if (critters) {
        const f = levelFeatures(level, LEVELS, players);
        const np = terrain.filter((k) => k === 'plant').length;
        plants += np; monsters += lv.monsters.length;
        terrain.forEach((k, i) => { if (k === 'plant' && (tiles[i].kind !== 'sand' || tiles[i].dug)) ok = false; });
        if (np !== f.plants || lv.monsters.length !== f.monsters) ok = false;
        for (const m of lv.monsters) { const i = m.y * cols + m.x; if (terrain[i] || tiles[i].kind === 'key' || tiles[i].kind === 'chest') ok = false; }
        if (f.guardian) {
          guardians += 1;
          const c = tiles.findIndex((x) => x.kind === 'chest' && x.locked);
          if (!lv.guardian || lv.guardian.x !== c % cols || lv.guardian.y !== Math.floor(c / cols)) ok = false;
          if (tiles.filter((x) => x.kind === 'sword').length < RULES.critters.swordsForGuardian) ok = false;
        } else if (lv.guardian) ok = false;
      } else if (lv.monsters.length || lv.guardian || terrain.includes('plant')) ok = false;
      if (!ok) bad += 1;
    }
  }
  return { levels, hazards, plants, guardians, monsters, bad };
}

const pct = (x) => (100 * x).toFixed(1) + '%';
const results = [];
const per = (r, k) => ((r.seen[k] ?? 0) / r.games);

function matrix(critters) {
  const tag = critters ? 'MONSTERS ON' : 'monsters off';
  console.log(`\n=== ${tag}: ${GAMES} games per row, ${LEVELS} levels, move ${RULES.moveRange}, steal range ${RULES.stealRange}, hazards on ===\n`);
  const audit = auditLevels(400, critters);
  console.log(`Level audit (${tag}): ${audit.levels} levels, ${audit.hazards} hazard squares${critters ? `, ${audit.plants} plants, ${audit.monsters} monsters, ${audit.guardians} guarded levels` : ''}, ${audit.bad} levels with an unreachable square, buried treasure or a misplaced critter.\n`);
  if (audit.bad) { console.error('PLAYTEST FAILED: level audit'); process.exit(1); }
  results.push({ kind: 'audit', critters, ...audit });
  console.log('players steal  bots           1st-win  expected  seat win rates          steals  turns  coins   stuck  chases  max-dry  protect-breaks  PASS');
  for (const players of [2, 3, 4]) {
    for (const stealCost of [0, 2]) {
      const r = run(players, stealCost, new Array(players).fill('random'), GAMES, 1000, critters);
      results.push(r);
      const ok = Object.values(r.pass).every(Boolean);
      console.log(`${String(players).padEnd(7)}${String(stealCost).padEnd(6)} ${r.bots.padEnd(14)} ${pct(r.firstWinRate).padStart(7)}  ${pct(r.expected).padStart(8)}  ${r.seatWinRate.map(pct).join(' ').padEnd(22)} ${r.avgSteals.toFixed(2).padStart(6)} ${r.avgTurns.toFixed(0).padStart(6)} ${r.avgCoins.toFixed(0).padStart(6)} ${String(r.capHits).padStart(6)} ${String(r.chases).padStart(7)} ${String(r.maxDry).padStart(8)} ${String(r.protectViolations).padStart(14)}  ${ok ? 'yes' : 'NO'}`);
    }
  }
  // Skill check: one greedy bot (seat 0) against random bots; and all-greedy games (chases and steals).
  console.log('\nSkill check (greedy bot in seat 0 vs random bots; all-greedy columns show fairness, chases and power-up use):');
  const skillGames = Math.max(300, Math.floor(GAMES / 2));
  for (const players of [2, 3, 4]) {
    for (const stealCost of [0, 2]) {
      const bots = ['greedy', ...new Array(players - 1).fill('random')];
      const r = run(players, stealCost, bots, skillGames, 500000, critters);
      const g = run(players, stealCost, new Array(players).fill('greedy'), Math.floor(skillGames / 2), 900000, critters);
      r.allGreedy = { firstWinRate: g.firstWinRate, seatWinRate: g.seatWinRate, worstSeatGap: g.worstSeatGap, avgSteals: g.avgSteals, avgTurns: g.avgTurns, stuck: g.capHits, chases: g.chases, maxDry: g.maxDry, protect: g.protectViolations, avgGrapples: g.avgGrapples, avgBoots: g.avgBoots, seen: g.seen, games: g.games };
      r.kind = 'skill';
      results.push(r);
      console.log(`${players}p steal=${stealCost}: greedy wins ${pct(r.firstWinRate)} vs fair share ${pct(r.expected)}; all-greedy seat-0 ${pct(g.firstWinRate)}, worst seat gap ${pct(g.worstSeatGap)}; steals ${g.avgSteals.toFixed(2)}/game; hooks ${g.avgGrapples.toFixed(2)}, pushes ${g.avgPushes.toFixed(2)}, boots ${g.avgBoots.toFixed(2)}; stuck ${g.capHits}; chases ${g.chases} (max dry ${g.maxDry}); breaks ${g.protectViolations}`);
    }
  }
}

// Monsters off against monsters on, same seeds, all-greedy bots (careful players) and random bots.
function compare() {
  console.log('\n=== Monsters off vs on (same seeds, free steal) ===\n');
  console.log('bots    players  turns off -> on  change   worst seat gap off -> on   thief: appears/game  grabs key  taken back  dropped   grub grabs  swiper swipes  guardians beaten / got bored   stuck  chases');
  const rows = [];
  const games = Math.max(300, Math.floor(GAMES / 2));
  for (const bot of ['greedy', 'random']) {
    for (const players of [2, 3, 4]) {
      const off = run(players, 0, new Array(players).fill(bot), games, 300000, false);
      const on = run(players, 0, new Array(players).fill(bot), games, 300000, true);
      const row = { kind: 'compare', bot, players, games, off: { turns: off.avgTurns, gap: off.worstSeatGap, first: off.firstWinRate }, on: { turns: on.avgTurns, gap: on.worstSeatGap, first: on.firstWinRate, seatWinRate: on.seatWinRate }, seen: on.seen, stuck: on.capHits, chases: on.chases, maxDry: on.maxDry };
      row.lengthChange = on.avgTurns / off.avgTurns - 1;
      const appears = on.seen.thiefAppears ?? 0;
      row.thiefStealRate = appears ? (on.seen.thiefSteal ?? 0) / appears : 0;
      row.guardianFallbackRate = on.seen.guardianLevels ? (on.seen.guardianLeaves ?? 0) / on.seen.guardianLevels : 0;
      row.pass = {
        length: Math.abs(row.lengthChange) <= LENGTH_LIMIT,
        seats: on.worstSeatGap <= 0.03 || games < 5000,
        stuck: on.capHits === 0,
        chases: on.chases === 0,
        thief: row.thiefStealRate <= THIEF_STEAL_LIMIT,
        guardian: row.guardianFallbackRate <= GUARDIAN_FALLBACK_LIMIT,
      };
      rows.push(row); results.push(row);
      console.log(`${bot.padEnd(7)} ${String(players).padEnd(8)} ${off.avgTurns.toFixed(0).padStart(5)} -> ${on.avgTurns.toFixed(0).padEnd(6)} ${((row.lengthChange >= 0 ? '+' : '') + pct(row.lengthChange)).padStart(7)}   ${pct(off.worstSeatGap).padStart(6)} -> ${pct(on.worstSeatGap).padEnd(8)}   ${per(on, 'thiefAppears').toFixed(2).padStart(19)} ${pct(row.thiefStealRate).padStart(9)} ${pct((on.seen.thiefReturned ?? 0) / Math.max(1, on.seen.thiefSteal ?? 0)).padStart(10)} ${pct((on.seen.thiefDrops ?? 0) / Math.max(1, appears)).padStart(8)} ${per(on, 'monsterGrab').toFixed(2).padStart(11)} ${per(on, 'monsterSwipe').toFixed(2).padStart(14)}   ${per(on, 'guardianDown').toFixed(2)} / ${per(on, 'guardianLeaves').toFixed(2)} (${pct(row.guardianFallbackRate)} bored) ${String(on.capHits).padStart(8)} ${String(on.chases).padStart(7)}`);
    }
  }
  return rows;
}

if (args.includes('--tune')) {
  // Knobs: move range, board size for 4 players, steal range. Random bots, 3 and 4 players.
  const base = { hazards: { ...RULES.hazards }, moveRange: RULES.moveRange, stealRange: RULES.stealRange, b4: [...RULES.boards[4]], b3: [...RULES.boards[3]], bombReach: RULES.bombReach, critters: { ...RULES.critters } };
  const variants = [
    ['move 2 (chosen)', () => {}],
    ['move 3 (old)', () => { RULES.moveRange = 3; }],
    ['move 4', () => { RULES.moveRange = 4; }],
    ['no hazards', () => { RULES.hazards = { ...RULES.hazards, rock: 0, mud: 0, hole: 0, extraFromLevel: 99, extra4p: 0 }; }],
    ['no bomb blast', () => { RULES.bombReach = 0; }],
    ['MON no bomb blast', () => { RULES.bombReach = 0; }, true],
    ['steal range 2', () => { RULES.stealRange = 2; }],
    ['4p board 7x5', () => { RULES.boards[4] = [7, 5]; }],
    ['4p board 8x6', () => { RULES.boards[4] = [8, 6]; }],
    ['3p board 8x6', () => { RULES.boards[3] = [8, 6]; }],
    // Monster knobs (monsters on): how long the thief holds on, how fast it dashes, how many levels have a thief.
    ['MON thief hold 4 (chosen)', () => {}, true],
    ['MON thief hold 2', () => { RULES.critters.thiefHold = 2; }, true],
    ['MON thief hold 8', () => { RULES.critters.thiefHold = 8; }, true],
    ['MON thief dash 2', () => { RULES.critters.thiefDash = 2; }, true],
    ['MON thief dash 4', () => { RULES.critters.thiefDash = 4; }, true],
    ['MON thief every level', () => { RULES.critters.thiefChance = 1; }, true],
    ['MON guardian patience 4', () => { RULES.critters.guardianPatience = 4; }, true],
    ['MON guardian patience 16', () => { RULES.critters.guardianPatience = 16; }, true],
  ];
  console.log(`Tuning: ${GAMES} games per cell, ${LEVELS} levels, free steal, all-greedy bots (skilled play)\n`);
  console.log('variant                    players  turns  steals  1st-win  worst-seat-gap  max-dry  endless  stuck');
  for (const [name, apply, mon] of variants) {
    RULES.hazards = base.hazards; RULES.moveRange = base.moveRange; RULES.stealRange = base.stealRange; RULES.bombReach = base.bombReach; RULES.boards[4] = [...base.b4]; RULES.boards[3] = [...base.b3]; RULES.critters = { ...base.critters };
    apply();
    for (const players of [2, 3, 4]) {
      const r = run(players, 0, new Array(players).fill('greedy'), GAMES, 700000, !!mon);
      r.variant = name; r.kind = 'tune'; results.push(r);
      console.log(`${name.padEnd(26)} ${String(players).padEnd(8)} ${r.avgTurns.toFixed(0).padStart(5)} ${r.avgSteals.toFixed(2).padStart(7)} ${pct(r.firstWinRate).padStart(8)} ${pct(r.worstSeatGap).padStart(14)} ${String(r.maxDry).padStart(8)} ${String(r.chases).padStart(8)} ${String(r.capHits).padStart(6)}`);
    }
  }
} else {
  if (CRITTERS !== 'on') matrix(false);
  if (CRITTERS !== 'off') matrix(true);
  if (CRITTERS !== 'off') compare();
}
if (out) writeFileSync(out, JSON.stringify(results, null, 2));

// Exit code: stuck games, endless chases and broken steal protection always fail the run.
// Fairness rows only fail with enough games for the numbers to mean something (noise is ~2 points at 500 games).
if (!args.includes('--tune')) {
  const rows = results.filter((r) => r.kind !== 'skill' && r.kind !== 'audit' && r.kind !== 'compare');
  const hard = rows.filter((r) => !r.pass.noStuck || !r.pass.noEndlessChase || !r.pass.protection);
  const soft = GAMES >= 5000 ? rows.filter((r) => !r.pass.firstPlayer || !r.pass.everySeat) : [];
  const skillBad = results.filter((r) => r.kind === 'skill' && (r.allGreedy.stuck || r.allGreedy.chases || r.allGreedy.protect));
  const cmp = results.filter((r) => r.kind === 'compare');
  const cmpBad = cmp.filter((r) => !r.pass.stuck || !r.pass.chases || !r.pass.length || !r.pass.thief || !r.pass.guardian || !r.pass.seats);
  if (hard.length || soft.length || skillBad.length || cmpBad.length) {
    console.error(`\nPLAYTEST FAILED: ${hard.length} hard, ${soft.length} fairness, ${skillBad.length} skill rows, ${cmpBad.length} monster comparison rows`);
    for (const r of cmpBad) console.error(`  ${r.bot} ${r.players}p: ${Object.entries(r.pass).filter(([, v]) => !v).map(([k]) => k).join(', ')}`);
    process.exit(1);
  }
  console.log('\nPlaytest passed.');
}
