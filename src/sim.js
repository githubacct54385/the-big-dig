// Run whole games with bots, for fairness playtests and tests.
import { createGame, advance, RULES } from './logic.js';
import { botTurn } from './bots.js';
import { makeRng, mixSeed } from './rng.js';

const NAMES = ['A', 'B', 'C', 'D'];

export function playGame({ seed, players, levels = 10, stealCost = 0, bots, onState }) {
  const rng = makeRng(mixSeed(seed, 0xb07));
  let s = createGame({ seed, players: NAMES.slice(0, players).map((n, i) => ({ name: n, avatar: i })), levels, stealCost });
  let steps = 0;
  let levelTurnsStart = 0;
  let stuck = false;
  let protectViolations = 0;
  let stealCount = 0;
  let dry = 0; // consecutive turns with no dig in the current level
  let maxDry = 0;
  const maxSteps = RULES.turnCap * levels;
  while (s.phase !== 'gameOver') {
    if (s.phase === 'levelEnd') { s = advance(s); levelTurnsStart = s.totalTurns; dry = 0; continue; }
    const before = s;
    s = botTurn(s, bots[s.active], rng);
    dry += 1;
    for (const e of s.events) {
      if (e.type === 'dig' || e.type === 'chest') dry = 0;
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
    total: money.reduce((a, b) => a + b, 0),
  };
}
