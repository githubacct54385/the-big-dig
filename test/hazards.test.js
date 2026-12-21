import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, generateLevel, boardSize, startPositions, moveTo, step, dig, useItem, grapple, reachable, canDigTile, turnDistance, canStandOn, RULES } from '../src/logic.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i }));
// A small empty board (hazards off) that tests then decorate by hand.
const board = (terrain = {}, players = 2) => {
  const s = createGame({ seed: 3, players: P(players), levels: 5, stealCost: 0, hazards: false });
  const t = s.terrain.slice();
  for (const [k, v] of Object.entries(terrain)) { const [x, y] = k.split(',').map(Number); t[y * s.cols + x] = v; }
  const tiles = s.tiles.map((q) => (q.dug ? q : { kind: 'sand', dug: false, revealed: false }));
  return { ...s, terrain: t, tiles };
};
const place = (s, who, x, y) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, pos: { x, y } } : p)) });
const give = (s, who, inv) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, inv: { ...p.inv, ...inv } } : p)) });
const cost = (s, x, y) => reachable(s).find((q) => q.x === x && q.y === y)?.cost;

test('generated hazards never cover starts, the key or chests, and every open square stays reachable', () => {
  for (let n = 2; n <= 4; n++) {
    const { cols, rows } = boardSize(n);
    const starts = new Set(startPositions(cols, rows, n).map((p) => p.y * cols + p.x));
    for (let seed = 0; seed < 150; seed++) for (const level of [0, 4]) {
      const { tiles, terrain } = generateLevel(seed, level, 'stone', n);
      assert.equal(terrain.length, cols * rows);
      assert.equal(tiles.filter((t) => t.kind === 'key').length, 1);
      assert.equal(tiles.filter((t) => t.kind === 'chest').length, 2);
      terrain.forEach((k, i) => {
        if (!k) return;
        assert.ok(!starts.has(i), 'no hazard on a start pad');
        if (k !== 'mud') assert.equal(tiles[i].kind, 'sand', `${k} holds nothing`);
      });
      // Every square you may stand on can be reached by walking turn after turn (from any start).
      const g = { cols, rows, terrain, tiles, players: [], phase: 'playing' };
      for (const from of starts) {
        const d = turnDistance(g, { x: from % cols, y: Math.floor(from / cols) }, { from: true });
        terrain.forEach((k, i) => { if (canStandOn(g, i % cols, Math.floor(i / cols))) assert.ok(d.has(i), `square ${i} unreachable (seed ${seed}, ${n}p, level ${level})`); });
      }
    }
  }
});

test('hazard levels are deterministic, and hazards can be switched off', () => {
  assert.deepEqual(generateLevel(9, 2, 'ores', 3), generateLevel(9, 2, 'ores', 3));
  assert.ok(generateLevel(9, 2, 'ores', 3).terrain.some(Boolean));
  assert.ok(generateLevel(9, 2, 'ores', 3, false).terrain.every((k) => k === null));
});

test('a rock blocks walking and cannot be dug or stopped on', () => {
  let s = board({ '1,2': 'rock' });
  assert.equal(moveTo(s, 1, 2).lastBlocked, 'rock');
  assert.equal(step(s, 1, 0).lastBlocked, 'rock');
  assert.equal(cost(s, 2, 2), undefined, 'the straight way is blocked; going round costs 4');
  assert.equal(canDigTile(s, 1, 2), false);
  s = place(s, 0, 1, 1);
  assert.equal(cost(s, 1, 3), undefined, 'cannot go through it either');
});

test('mud costs 2 steps to enter', () => {
  const s = board({ '1,2': 'mud' });
  assert.equal(cost(s, 1, 2), 2);
  assert.equal(cost(s, 1, 1), 2, 'diagonal still costs 2');
  assert.equal(cost(s, 2, 2), undefined, 'through the mud costs 3');
  const r = moveTo(s, 1, 2);
  assert.equal(r.steps, 0);
  assert.equal(canDigTile(s, 1, 2), true, 'mud squares can still be dug');
});

test('a sinkhole can be crossed but not stopped on or dug', () => {
  let s = board({ '1,2': 'hole' });
  assert.equal(moveTo(s, 1, 2).lastBlocked, 'hole');
  assert.equal(cost(s, 1, 2), undefined);
  assert.equal(cost(s, 2, 2), 2, 'walk over the hole and stop beyond it');
  const r = step(s, 1, 0);
  assert.deepEqual(r.players[0].pos, { x: 2, y: 2 }, 'an arrow key hops over it');
  assert.equal(canDigTile(s, 1, 2), false);
});

test('a bomb smashes the rocks in your row and leaves the squares diggable', () => {
  let s = give(board({ '3,1': 'rock', '4,1': 'rock', '2,3': 'rock' }), 0, { bomb: 1 });
  s = place(s, 0, 1, 1);
  const r = useItem(s, 'bomb');
  assert.equal(r.terrain[1 * r.cols + 3], null);
  assert.equal(r.terrain[1 * r.cols + 4], null);
  assert.equal(r.terrain[3 * r.cols + 2], 'rock', 'other rows keep their rocks');
  assert.equal(r.events[0].rocks, 2);
});

test('the hook cannot fly through a rock or land in a sinkhole', () => {
  let s = give(board({ '3,2': 'rock', '2,0': 'hole' }), 0, { grapple: 1 });
  assert.equal(grapple(s, 4, 2).lastBlocked, 'rock');
  assert.equal(grapple(place(s, 0, 2, 4), 2, 0).lastBlocked, 'hole');
  const ok = grapple(s, 1, 2);
  assert.deepEqual(ok.players[0].pos, { x: 1, y: 2 });
});

test('hazard games use the hazard rules end to end', () => {
  const s = createGame({ seed: 12, players: P(3), levels: 5, stealCost: 0 });
  assert.equal(s.cfg.hazards, true);
  assert.ok(s.terrain.some(Boolean));
  assert.ok(RULES.hazards.rock >= 1);
});
