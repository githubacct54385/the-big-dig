// Run whole games with bots, for fairness playtests and tests.
import { createGame, advance, RULES } from './logic.js';
import { botTurn } from './bots.js';
import { makeRng, mixSeed } from './rng.js';

const NAMES = ['A', 'B', 'C', 'D'];

export function playGame({ seed, players, levels = 10, stealCost = 0, bots, onState, critters = false }) {
  const rng = makeRng(mixSeed(seed, 0xb07));
  let s = createGame({ seed, players: NAMES.slice(0, players).map((n, i) => ({ name: n, avatar: i })), levels, stealCost, critters });
  const seen = { thiefAppears: 0, thiefSteal: 0, thiefReturned: 0, thiefDrops: 0, monsterGrab: 0, monsterSwipe: 0, snap: 0, guardianLevels: 0, guardianDown: 0, guardianLeaves: 0, plantLevels: 0, thiefLevels: 0, levelsPlayed: 0, swordSwings: 0, nets: 0 };
  const countLevel = (st) => { seen.levelsPlayed += 1; if (st.guardian) seen.guardianLevels += 1; if (st.thiefLevel) seen.thiefLevels += 1; if (st.terrain && st.terrain.includes('plant')) seen.plantLevels += 1; };
  countLevel(s);
  let steps = 0;
  let levelTurnsStart = 0;
  let stuck = false;
  let protectViolations = 0;
  let stealCount = 0;
  let dry = 0; // consecutive turns with no dig in the current level
  let maxDry = 0;
  const maxSteps = RULES.turnCap * levels;
  while (s.phase !== 'gameOver') {
    if (s.phase === 'levelEnd') { s = advance(s); if (s.phase === 'playing') countLevel(s); levelTurnsStart = s.totalTurns; dry = 0; continue; }
    const before = s;
    s = botTurn(s, bots[s.active], rng);
    dry += 1;
    for (const e of s.events) {
      if (e.type === 'dig' || e.type === 'chest') dry = 0;
      if (e.type === 'thiefAppears') seen.thiefAppears += 1;
      if (e.type === 'thiefSteal') seen.thiefSteal += 1;
      if (e.type === 'thiefLeaves') seen.thiefDrops += 1;
      if (e.type === 'monsterGrab') seen.monsterGrab += 1;
      if (e.type === 'monsterSwipe') seen.monsterSwipe += 1;
      if (e.type === 'snap') seen.snap += 1;
      if (e.type === 'guardianDown') seen.guardianDown += 1;
      if (e.type === 'guardianLeaves') seen.guardianLeaves += 1;
      if (e.type === 'swing') seen.swordSwings += 1;
      if (e.type === 'net') seen.nets += 1;
      if (e.type === 'steal' && e.from === 'thief') seen.thiefReturned += 1;
      if (e.type === 'steal') {
        stealCount += 1;
        if (e.protectBefore > 0) protectViolations += 1;
      }
    }
    maxDry = Math.max(maxDry, dry);
    if (onState) onState(before, s);
    if (++steps > maxSteps || s.totalTurns - levelTurnsStart > RULES.turnCap) { stuck = true; break; }
  }
  const money = s.players.map((p) => p.money);
  const top = Math.max(...money);
  const winners = money.map((m, i) => (m === top ? i : -1)).filter((i) => i >= 0);
  return {
    state: s, money, winners, turns: s.totalTurns, steals: s.players.reduce((a, p) => a + p.stats.steals, 0),
    stealCount, protectViolations, stuck, maxDry,
    grapples: s.players.reduce((a, p) => a + p.stats.hooks, 0), pushes: s.players.reduce((a, p) => a + p.stats.pushes, 0), boots: s.players.reduce((a, p) => a + p.stats.boots, 0),
    total: money.reduce((a, b) => a + b, 0), seen,
  };
}
