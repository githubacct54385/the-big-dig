import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, dig, digAt, move, setCursor, useItem, advance, standings, winners, legalDigs, generateLevel, RULES } from '../src/logic.js';
import { buildLadder, BIOMES, FINALES, MIDDLE_POOL } from '../src/biomes.js';
import { computeAwards } from '../src/awards.js';
import { playGame } from '../src/sim.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i }));
const mk = (o = {}) => createGame({ seed: 7, players: P(o.players ?? 3), levels: o.levels ?? 6, stealCost: o.stealCost ?? 0 });

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
  return o;
}
// Find a tile of a given kind.
const find = (s, pred) => { for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (pred(s.tiles[y * s.cols + x])) return { x, y }; };
// Replace one tile (test helper only).
const withTile = (s, x, y, patch) => { const tiles = s.tiles.slice(); const i = y * s.cols + x; tiles[i] = { ...tiles[i], ...patch }; return { ...s, tiles }; };
const sandSpot = (s, skip = 0) => { let n = 0; for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (s.tiles[y * s.cols + x].kind === 'sand' && !s.tiles[y * s.cols + x].dug && n++ >= skip) return { x, y }; };

test('same seed rebuilds the same map; different seed differs', () => {
  assert.deepEqual(mk().tiles, mk().tiles);
  assert.notDeepEqual(createGame({ seed: 8, players: P(2), levels: 5, stealCost: 0 }).tiles, mk().tiles);
  assert.deepEqual(generateLevel(5, 3, 'ores'), generateLevel(5, 3, 'ores'));
});

test('every level has exactly one key, one locked chest and one plain chest', () => {
  for (let seed = 0; seed < 50; seed++) {
    const { tiles } = generateLevel(seed, 2, 'stone');
    assert.equal(tiles.filter((t) => t.kind === 'key').length, 1);
    assert.equal(tiles.filter((t) => t.kind === 'chest' && t.locked).length, 1);
    assert.equal(tiles.filter((t) => t.kind === 'chest' && !t.locked).length, 1);
    assert.equal(tiles.length, RULES.cols * RULES.rows);
  }
});

test('actions never mutate their input (state is frozen)', () => {
  let s = deepFreeze(mk());
  for (let i = 0; i < 12 && s.phase === 'playing'; i++) {
    s = deepFreeze(move(s, 1, 0));
    s = deepFreeze(dig(s));
    if (s.phase === 'playing') s = deepFreeze(digAt(s, i % s.cols, (i * 2) % s.rows));
  }
  assert.ok(s.totalTurns > 0);
});

test('digging passes the turn and records the dig; digging a dug square does nothing', () => {
  let s = mk();
  const spot = sandSpot(s);
  s = digAt(s, spot.x, spot.y);
  assert.equal(s.active, 1);
  assert.equal(s.players[0].stats.digs, 1);
  const again = digAt(s, spot.x, spot.y);
  assert.equal(again.active, 1);
  assert.equal(again.lastBlocked, 'already-dug');
});

test('coins and gems add money and track stats', () => {
  let s = mk();
  const c = find(s, (t) => t.kind === 'coin');
  s = digAt(s, c.x, c.y);
  assert.equal(s.players[0].money, RULES.coinValue);
  assert.equal(s.players[0].stats.coins, 1);
  const g = find(s, (t) => t.kind === 'gem');
  s = digAt(s, g.x, g.y);
  assert.equal(s.players[1].money, RULES.gemValue);
});

test('power-ups go into the finder\'s own inventory', () => {
  let s = mk();
  const b = sandSpot(s);
  s = withTile(s, b.x, b.y, { kind: 'bomb' });
  s = digAt(s, b.x, b.y);
  assert.equal(s.players[0].inv.bomb, 1);
  assert.equal(s.players[1].inv.bomb, 0);
});

test('key is shared: holder can open the locked chest; others cannot', () => {
  let s = mk();
  const k = find(s, (t) => t.kind === 'key');
  const c = find(s, (t) => t.kind === 'chest' && t.locked);
  // Player 0 digs the locked chest first without a key: it is revealed, turn is spent.
  s = digAt(s, c.x, c.y);
  assert.equal(s.tiles[c.y * s.cols + c.x].revealed, true);
  assert.equal(s.tiles[c.y * s.cols + c.x].dug, false);
  assert.equal(s.phase, 'playing');
  // Player 1 cannot dig it either.
  const tried = digAt(s, c.x, c.y);
  assert.equal(tried.lastBlocked, 'locked');
  assert.equal(tried.active, 1);
  // Player 1 finds the key, then player 0 and 2 cannot open; player 1 can on their next turn.
  s = digAt(s, k.x, k.y);
  assert.equal(s.holder, 1);
  assert.equal(s.players[1].stats.keys, 1);
  assert.equal(digAt(s, c.x, c.y).lastBlocked, 'locked'); // player 2 has no key
  s = digAt(s, sandSpot(s).x, sandSpot(s).y); // player 2
  s = digAt(s, sandSpot(s).x, sandSpot(s).y); // player 0
  s = digAt(s, c.x, c.y); // player 1 holds the key
  assert.equal(s.phase, 'levelEnd');
  assert.equal(s.levelResult.opener, 1);
  assert.equal(s.players[1].money, RULES.lockedChestValue);
});

test('opening a chest ends the level, pays out, and the next level keeps money', () => {
  let s = mk({ levels: 5 });
  const plain = find(s, (t) => t.kind === 'chest' && !t.locked);
  s = digAt(s, plain.x, plain.y);
  assert.equal(s.phase, 'levelEnd');
  assert.equal(s.players[0].money, RULES.plainChestValue);
  assert.equal(s.levelResult.opener, 0);
  const next = advance(s);
  assert.equal(next.levelIndex, 1);
  assert.equal(next.phase, 'playing');
  assert.equal(next.players[0].money, RULES.plainChestValue);
  assert.equal(next.holder, null);
  assert.equal(next.players[0].pos, null);
  assert.equal(next.active, 1, 'the player after the opener starts the next level');
  assert.ok(next.tiles.every((t) => !t.dug));
});

test('last level ends in gameOver', () => {
  let s = mk({ levels: 4 });
  for (let l = 0; l < 4; l++) {
    const plain = find(s, (t) => t.kind === 'chest' && !t.locked);
    s = digAt(s, plain.x, plain.y);
    s = advance(s);
  }
  assert.equal(s.phase, 'gameOver');
});

function holderScenario(stealCost, players = 2) {
  let s = mk({ stealCost, players });
  const k = find(s, (t) => t.kind === 'key');
  s = digAt(s, k.x, k.y); // player 0 holds key at k
  return { s, k };
}

test('free steal: landing on the holder\'s square steals the key and costs nothing', () => {
  let { s, k } = holderScenario(0);
  s = digAt(s, k.x, k.y);
  assert.equal(s.holder, 1);
  assert.equal(s.players[1].stats.steals, 1);
  assert.equal(s.players[1].money, 0);
  assert.equal(s.protect, RULES.stealProtectTurns);
});

test('steal protection: the new holder cannot be robbed for two turns, then can be', () => {
  let { s, k } = holderScenario(0, 2);
  s = digAt(s, k.x, k.y); // P1 steals; protect=2
  const spot = s.players[1].pos;
  assert.deepEqual(spot, k);
  // P0 tries to steal straight back.
  const instant = digAt(s, k.x, k.y);
  assert.equal(instant.lastBlocked, 'protected');
  assert.equal(instant.holder, 1);
  assert.equal(instant.active, 0, 'a blocked steal does not spend the turn');
  s = digAt(s, sandSpot(s).x, sandSpot(s).y); // P0 digs elsewhere, protect 2 -> 1
  assert.equal(s.protect, 1);
  s = digAt(s, sandSpot(s).x, sandSpot(s).y); // P1 digs elsewhere (moves off), protect -> 0
  assert.equal(s.protect, 0);
  const pos = s.players[1].pos;
  assert.equal(s.holder, 1);
  const back = digAt(s, pos.x, pos.y); // P0 now steals from P1's new square
  assert.equal(back.holder, 0);
});

test('stealing from yourself is not a thing, and holder moves away after digging', () => {
  let { s, k } = holderScenario(0);
  s = digAt(s, sandSpot(s).x, sandSpot(s).y); // P1 digs elsewhere
  const own = digAt(s, k.x, k.y); // P0 digs its old square: already dug
  assert.equal(own.lastBlocked, 'already-dug');
});

test('2-coin steal: costs 2, needs 2 coins', () => {
  let { s, k } = holderScenario(2);
  const poor = digAt(s, k.x, k.y);
  assert.equal(poor.lastBlocked, 'too-poor');
  assert.equal(poor.active, 1);
  const withMoney = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, money: 5 } : p)) };
  const stolen = digAt(withMoney, k.x, k.y);
  assert.equal(stolen.holder, 1);
  assert.equal(stolen.players[1].money, 3);
});

test('legalDigs offers a steal only when allowed', () => {
  let { s } = holderScenario(0);
  assert.ok(legalDigs(s).some((o) => o.steal));
  assert.ok(!legalDigs({ ...s, protect: 1 }).some((o) => o.steal));
});

test('metal detector reports hot / warm / cold and uses up the item', () => {
  let s = mk();
  s = { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, inv: { detector: 3, bomb: 0 } } : p)) };
  const c = find(s, (t) => t.kind === 'chest');
  s = setCursor(s, c.x, c.y);
  let r = useItem(s, 'detector');
  assert.equal(r.hint.level, 'hot');
  assert.equal(r.players[0].inv.detector, 2);
  assert.equal(r.active, 0, 'using an item is free');
  // Far away from every key/chest.
  let worst = { d: -1 };
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    const d = Math.min(...s.tiles.map((t, i) => (t.kind === 'chest' || t.kind === 'key' ? Math.abs((i % s.cols) - x) + Math.abs(Math.floor(i / s.cols) - y) : 99)));
    if (d > worst.d) worst = { d, x, y };
  }
  r = useItem(setCursor(s, worst.x, worst.y), 'detector');
  assert.equal(r.hint.level, worst.d <= 2 ? 'hot' : worst.d <= 4 ? 'warm' : 'cold');
  assert.equal(useItem(mk(), 'detector').lastBlocked, 'no-item');
});

test('bomb clears the row: collects loot, only reveals the key and chests', () => {
  let s = mk();
  s = { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, inv: { detector: 0, bomb: 1 } } : p)) };
  s = withTile(s, 0, 0, { kind: 'coin' });
  s = withTile(s, 1, 0, { kind: 'key' });
  s = withTile(s, 2, 0, { kind: 'chest', locked: false, value: 4 });
  s = withTile(s, 3, 0, { kind: 'sand' });
  const r = useItem(setCursor(s, 3, 0), 'bomb');
  assert.equal(r.players[0].money >= 1, true);
  for (let x = 0; x < r.cols; x++) {
    const t = r.tiles[x];
    if (t.kind === 'key' || t.kind === 'chest') { assert.equal(t.dug, false); assert.equal(t.revealed, true); } else assert.equal(t.dug, true);
  }
  assert.equal(r.players[0].inv.bomb, 0);
  assert.equal(r.active, 0);
  // Other rows are untouched.
  assert.ok(r.tiles.slice(r.cols).every((t) => !t.dug));
});

test('a player with nothing legal to dig is skipped', () => {
  let s = mk({ players: 2 });
  // Leave only a revealed locked chest undug; nobody holds the key.
  const tiles = s.tiles.map((t) => ({ ...t, dug: true, revealed: true }));
  tiles[0] = { kind: 'chest', locked: true, value: 12, dug: false, revealed: true };
  tiles[1] = { kind: 'sand', dug: false, revealed: false };
  s = { ...s, tiles };
  s = digAt(s, 1, 0);
  // P1 has nothing legal; with the only tile being the locked chest and no key, turns skip around.
  assert.equal(s.phase, 'playing');
  assert.equal(legalDigs(s).length, 0);
});

test('standings share places on ties', () => {
  let s = mk({ players: 4 });
  s = { ...s, players: s.players.map((p, i) => ({ ...p, money: [10, 10, 5, 20][i] })) };
  const st = standings(s);
  assert.deepEqual(st.map((r) => [r.index, r.place]), [[3, 1], [0, 2], [1, 2], [2, 4]]);
  assert.deepEqual(winners({ ...s, players: s.players.map((p, i) => ({ ...p, money: [5, 5, 1, 0][i] })) }), [0, 1]);
});

test('ladder: fixed start, no repeats, finale last and never in the middle', () => {
  for (let seed = 0; seed < 300; seed++) {
    for (let levels = 4; levels <= 10; levels++) {
      const l = buildLadder(seed, levels);
      assert.equal(l.length, levels);
      assert.ok(FINALES.includes(l[levels - 1]));
      assert.equal(new Set(l).size, levels, 'no repeated biome');
      const fixedCount = Math.min(4, levels - 1);
      assert.deepEqual(l.slice(0, fixedCount), ['grass', 'dirt', 'stone', 'ores'].slice(0, fixedCount));
      for (const b of l.slice(fixedCount, -1)) assert.ok(MIDDLE_POOL.includes(b));
    }
  }
  assert.throws(() => buildLadder(1, 3));
  assert.throws(() => buildLadder(1, 11));
});

test('all biomes exist and impossible level gets a modifier', () => {
  for (const b of buildLadder(1, 10)) assert.ok(BIOMES[b]);
  assert.ok(['flip', 'dim', 'glow'].includes(generateLevel(1, 9, 'impossible').mod));
  assert.equal(generateLevel(1, 2, 'stone').mod, null);
});

test('awards: winner by money and every player gets a trophy', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = playGame({ seed, players: 2 + (seed % 3), levels: 5, stealCost: seed % 2 ? 2 : 0, bots: new Array(2 + (seed % 3)).fill('random') });
    const a = computeAwards(r.state);
    assert.deepEqual(a.winners, r.winners);
    for (const t of a.trophies) assert.ok(t.length >= 1);
  }
});

test('full bot games finish, with protection never broken', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const n = 2 + (seed % 3);
    const r = playGame({ seed, players: n, levels: 10, stealCost: seed % 2 ? 2 : 0, bots: new Array(n).fill(seed % 4 < 2 ? 'random' : 'greedy') });
    assert.equal(r.stuck, false);
    assert.equal(r.protectViolations, 0);
    assert.equal(r.state.phase, 'gameOver');
  }
});

test('simulator is deterministic for a seed', () => {
  const a = playGame({ seed: 99, players: 3, levels: 6, stealCost: 0, bots: ['greedy', 'random', 'random'] });
  const b = playGame({ seed: 99, players: 3, levels: 6, stealCost: 0, bots: ['greedy', 'random', 'random'] });
  assert.deepEqual(a.money, b.money);
});

test('independent audit: replay events and check no steal happened while protected', () => {
  for (let seed = 1; seed <= 30; seed++) {
    let protect = 0, holder = null;
    playGame({ seed, players: 3, levels: 6, stealCost: 0, bots: ['greedy', 'greedy', 'greedy'], onState: (before, after) => {
      for (const e of after.events) {
        if (e.type === 'steal') assert.equal(before.protect, 0, 'steal while protected');
      }
    } });
  }
});
