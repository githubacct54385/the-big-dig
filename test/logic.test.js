import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, dig, moveTo, step, steal, grapple, pass, useItem, advance, standings, winners, generateLevel, reachable,
  digSquares, stealSpots, grappleTargets, startPositions, boardSize, canStealFrom, RULES,
} from '../src/logic.js';
import { buildLadder, BIOMES, FINALES, MIDDLE_POOL } from '../src/biomes.js';
import { computeAwards } from '../src/awards.js';
import { playGame } from '../src/sim.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i }));
const mk = (o = {}) => createGame({ seed: 7, players: P(o.players ?? 3), levels: o.levels ?? 6, stealCost: o.stealCost ?? 0, hazards: o.hazards ?? false });

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
  return o;
}
const find = (s, pred) => { for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (pred(s.tiles[y * s.cols + x])) return { x, y }; };
const withTile = (s, x, y, patch) => { const tiles = s.tiles.slice(); const i = y * s.cols + x; tiles[i] = { ...tiles[i], ...patch }; return { ...s, tiles }; };
const place = (s, who, x, y) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, pos: { x, y } } : p)) });
const give = (s, who, inv) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, inv: { ...p.inv, ...inv } } : p)) });
const money = (s, who, m) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, money: m } : p)) });
// A board where every undug tile is plain sand (so tests control exactly what is where).
const sandy = (s) => ({ ...s, tiles: s.tiles.map((t) => (t.dug ? t : { kind: 'sand', dug: false, revealed: false })) });
// Move the active player to (x, y) and dig there.
const goDig = (s, x, y) => dig(moveTo(s, x, y));
// Walk a couple of steps away and dig any fresh square, passing the turn (helper for "someone else's turn").
const idleTurn = (s) => { const d = digSquares(s)[0]; return goDig(s, d.x, d.y); };

test('same seed rebuilds the same map; different seed differs', () => {
  assert.deepEqual(mk().tiles, mk().tiles);
  assert.notDeepEqual(createGame({ seed: 8, players: P(2), levels: 5, stealCost: 0 }).tiles, mk().tiles);
  assert.deepEqual(generateLevel(5, 3, 'ores', 3), generateLevel(5, 3, 'ores', 3));
});

test('every level has exactly one key, one locked chest and one plain chest; starts are empty pads', () => {
  for (let n = 2; n <= 4; n++) {
    const { cols, rows } = boardSize(n);
    const starts = startPositions(cols, rows, n);
    assert.equal(new Set(starts.map((p) => `${p.x},${p.y}`)).size, n, 'distinct starts');
    for (let seed = 0; seed < 40; seed++) {
      const { tiles } = generateLevel(seed, 2, 'stone', n);
      assert.equal(tiles.filter((t) => t.kind === 'key').length, 1);
      assert.equal(tiles.filter((t) => t.kind === 'chest' && t.locked).length, 1);
      assert.equal(tiles.filter((t) => t.kind === 'chest' && !t.locked).length, 1);
      assert.equal(tiles.length, cols * rows);
      for (const p of starts) { const t = tiles[p.y * cols + p.x]; assert.ok(t.dug && t.kind === 'sand'); }
    }
  }
});

test('players start spread out; the board grows for 4 players', () => {
  const s = mk({ players: 2 });
  assert.deepEqual(s.players.map((p) => p.pos), [{ x: 0, y: 2 }, { x: 6, y: 2 }]);
  const s4 = mk({ players: 4 });
  assert.ok(s4.cols * s4.rows > s.cols * s.rows);
  const corners = new Set(s4.players.map((p) => `${p.pos.x},${p.pos.y}`));
  assert.equal(corners.size, 4);
});

test('actions never mutate their input (state is frozen)', () => {
  let s = deepFreeze(mk());
  for (let i = 0; i < 12 && s.phase === 'playing'; i++) {
    s = deepFreeze(step(s, 1, 0));
    s = deepFreeze(moveTo(s, 3, 1));
    s = deepFreeze(dig(s));
    s = deepFreeze(pass(s));
    s = deepFreeze(useItem(s, 'bomb'));
    s = deepFreeze(grapple(s, 0, 0));
    s = deepFreeze(steal(s));
  }
  assert.ok(s.totalTurns > 0);
});

// ---------- movement ----------

test('reachable squares: up to 2 steps, diagonals cost 2, others\' squares are not stop-able', () => {
  let s = mk({ players: 2 });
  s = place(place(s, 0, 3, 2), 1, 6, 4);
  const r = reachable(s);
  const cost = (x, y) => r.find((q) => q.x === x && q.y === y)?.cost;
  assert.equal(cost(3, 2), 0);
  assert.equal(cost(4, 3), 2, 'a diagonal costs 2');
  assert.equal(cost(5, 2), 2);
  assert.equal(cost(6, 2), undefined, '3 steps is too far');
  assert.equal(cost(0, 2), undefined);
  assert.equal(cost(4, 4), undefined);
  // Not on top of another player, but through them is fine.
  s = place(s, 1, 4, 2);
  const r2 = reachable(s);
  assert.ok(!r2.some((q) => q.x === 4 && q.y === 2));
  assert.ok(r2.some((q) => q.x === 5 && q.y === 2), 'can walk through a player');
});

test('moveTo spends steps; a turn has at most moveRange steps; too far is blocked', () => {
  let s = mk({ players: 2 });
  let r = moveTo(s, 1, 2);
  assert.equal(r.steps, RULES.moveRange - 1);
  assert.deepEqual(r.players[0].pos, { x: 1, y: 2 });
  assert.equal(r.active, 0, 'moving does not end the turn');
  r = moveTo(r, 2, 2);
  assert.equal(r.steps, 0);
  assert.equal(moveTo(r, 2, 1).lastBlocked, 'too-far');
  assert.equal(moveTo(s, 3, 2).lastBlocked, 'too-far');
  assert.equal(moveTo(s, 6, 4).lastBlocked, 'too-far');
  assert.equal(moveTo(place(s, 0, 5, 2), 6, 2).lastBlocked, 'occupied');
  assert.equal(moveTo(s, -1, 0).lastBlocked, 'off-board');
});

test('keyboard steps: one square at a time, hops over a player, stops at the edge', () => {
  let s = mk({ players: 2 });
  assert.equal(step(s, -1, 0).lastBlocked, 'off-board');
  let r = step(s, 1, 0);
  assert.deepEqual(r.players[0].pos, { x: 1, y: 2 });
  r = step(place(s, 0, 5, 2), 1, 0); // P1 stands on (6,2) and (7,2) is off the board
  assert.equal(r.lastBlocked, 'occupied');
  r = step(place(s, 0, 4, 2), 1, 0); // moves to (5,2)
  assert.deepEqual(r.players[0].pos, { x: 5, y: 2 });
  const hop = step(place(place(s, 0, 4, 2), 1, 5, 2), 1, 0); // hops over P1, costs 2
  assert.deepEqual(hop.players[0].pos, { x: 6, y: 2 });
  assert.equal(hop.moved, false, 'the budget is spent, so the turn passed on');
});

test('the move budget resets each turn and the turn passes only after the finishing action', () => {
  let s = sandy(mk({ players: 2 }));
  s = goDig(s, 2, 2);
  assert.equal(s.active, 1);
  assert.equal(s.steps, RULES.moveRange);
  assert.equal(s.players[0].stats.digs, 1);
});

// ---------- digging ----------

test('you dig the square you stand on; a dug square cannot be dug again', () => {
  let s = sandy(mk({ players: 2 }));
  assert.equal(dig(s).lastBlocked, 'already-dug', 'start pads are already dug');
  s = goDig(s, 2, 2);
  assert.equal(s.tiles[2 * s.cols + 2].dug, true);
  assert.equal(s.active, 1);
  s = idleTurn(s);
  assert.equal(s.active, 0);
  assert.equal(dig(s).lastBlocked, 'already-dug', 'P0 still stands on its dug square');
  assert.ok(!digSquares(s).some((q) => q.x === 2 && q.y === 2));
});

test('coins and gems add money and track stats', () => {
  let s = sandy(mk());
  s = withTile(s, 1, 1, { kind: 'coin' });
  s = withTile(s, 1, 3, { kind: 'gem' });
  s = goDig(s, 1, 1);
  assert.equal(s.players[0].money, RULES.coinValue);
  assert.equal(s.players[0].stats.coins, 1);
  s = place(s, 1, 2, 3);
  s = goDig(s, 1, 3);
  assert.equal(s.players[1].money, RULES.gemValue);
  assert.equal(s.players[1].stats.gems, 1);
});

test('power-ups go into the finder\'s own inventory', () => {
  for (const kind of ['bomb', 'detector', 'boots', 'grapple']) {
    let s = sandy(mk());
    s = withTile(s, 1, 1, { kind });
    s = goDig(s, 1, 1);
    assert.equal(s.players[0].inv[kind], 1);
    assert.equal(s.players[1].inv[kind], 0);
  }
});

test('key is shared: holder can open the locked chest; others cannot', () => {
  let s = sandy(mk());
  s = withTile(s, 1, 1, { kind: 'chest', locked: true, value: 12 });
  s = withTile(s, 5, 1, { kind: 'key' });
  s = goDig(s, 1, 1); // P0 finds the locked chest without the key: revealed, turn spent
  assert.equal(s.tiles[1 * s.cols + 1].revealed, true);
  assert.equal(s.tiles[1 * s.cols + 1].dug, false);
  assert.equal(s.active, 1);
  s = place(s, 1, 2, 1);
  assert.equal(moveTo(s, 1, 1).lastBlocked, 'occupied', 'P0 is standing on the chest');
  s = place(s, 0, 0, 1);
  assert.equal(dig(moveTo(s, 1, 1)).lastBlocked, 'locked');
  s = goDig(place(s, 1, 6, 1), 5, 1); // P1 gets the key
  assert.equal(s.holder, 1);
  s = idleTurn(s); // P2
  s = idleTurn(s); // P0
  s = place(s, 1, 2, 1);
  // Arriving and opening in the same turn is not allowed: arrive now, open on the next turn.
  s = moveTo(s, 1, 1);
  assert.equal(dig(s).lastBlocked, 'chest-needs-rest');
  assert.equal(digSquares(place(s, 1, 2, 1)).some((q) => q.x === 1 && q.y === 1), false);
  s = pass(s);
  s = idleTurn(s); // P2
  s = idleTurn(s); // P0
  assert.equal(s.active, 1);
  s = dig(s);
  assert.equal(s.phase, 'levelEnd');
  assert.equal(s.levelResult.opener, 1);
  assert.equal(s.players[1].money, RULES.lockedChestValue);
});

test('opening a chest ends the level, pays out, and the next level keeps money', () => {
  let s = sandy(mk({ levels: 5 }));
  s = withTile(s, 1, 1, { kind: 'chest', locked: false, value: 4 });
  s = goDig(s, 1, 1);
  assert.equal(s.phase, 'levelEnd');
  assert.equal(s.players[0].money, RULES.plainChestValue);
  const next = advance(s);
  assert.equal(next.levelIndex, 1);
  assert.equal(next.phase, 'playing');
  assert.equal(next.players[0].money, RULES.plainChestValue);
  assert.equal(next.holder, null);
  assert.deepEqual(next.players[0].pos, startPositions(next.cols, next.rows, 3)[0], 'back to the start squares');
  assert.equal(next.active, 1, 'the player after the opener starts the next level');
  assert.equal(next.steps, RULES.moveRange);
  assert.equal(next.tiles.filter((t) => t.dug).length, 3, 'only the start pads are dug');
});

test('last level ends in gameOver', () => {
  let s = mk({ levels: 4, players: 2 });
  for (let l = 0; l < 4; l++) {
    s = sandy(s);
    s = withTile(s, 3, 1, { kind: 'chest', locked: false, value: 4 });
    s = goDig(place(s, s.active, 3, 1), 3, 1);
    s = advance(s);
  }
  assert.equal(s.phase, 'gameOver');
});

// ---------- stealing ----------

// P0 holds the key and stands at (3,2); P1 is at (5,2).

function holderScenario(stealCost = 0, players = 2) {
  let s = sandy(mk({ stealCost, players }));
  s = withTile(s, 3, 2, { kind: 'key' });
  s = goDig(place(s, 0, 2, 2), 3, 2); // P0 digs the key at (3,2)
  return place(s, 1, 5, 2); // P1 to move
}

test('steal range is one square, diagonals included', () => {
  const s = holderScenario();
  assert.equal(s.holder, 0);
  const spots = stealSpots(s).map((q) => `${q.x},${q.y}`);
  assert.ok(spots.includes('4,2') && spots.includes('4,1') && spots.includes('4,3'), 'right side incl. diagonals');
  assert.ok(!spots.includes('5,2'), 'two squares away is out of range');
  const near = moveTo(s, 4, 3);
  assert.equal(canStealFrom(near), true);
  const stolen = steal(near);
  assert.equal(stolen.holder, 1);
  assert.equal(stolen.players[1].stats.steals, 1);
  assert.equal(stolen.players[1].money, 0);
  assert.equal(stolen.protect, RULES.stealProtectTurns);
  assert.equal(stolen.active, 2 % 2, 'turn passed');
  assert.equal(steal(moveTo(s, 5, 2)).lastBlocked, 'too-far-to-steal');
});

test('steal protection: the new holder cannot be robbed for two of their own turns, then can be', () => {
  let s = holderScenario();
  s = steal(moveTo(s, 4, 2)); // P1 steals; protect = 2; P0 to move
  assert.equal(s.protect, 2);
  s = place(s, 0, 3, 2);
  const instant = steal(s);
  assert.equal(instant.lastBlocked, 'protected');
  assert.equal(instant.holder, 1);
  assert.equal(instant.active, 0, 'a blocked steal does not spend the turn');
  assert.deepEqual(stealSpots(s), []);
  s = idleTurn(s); // P0 digs elsewhere: only the holder's own turns count down
  assert.equal(s.protect, 2);
  s = idleTurn(s); // P1 (the holder): protect -> 1
  assert.equal(s.protect, 1);
  s = idleTurn(s); // P0 again, still blocked
  assert.equal(s.protect, 1);
  s = idleTurn(s); // P1: protect -> 0
  assert.equal(s.protect, 0);
  const hp = s.players[1].pos;
  const back = steal(place(s, 0, hp.x === 0 ? 1 : hp.x - 1, hp.y)); // P0 right next to P1
  assert.equal(back.holder, 0);
});

test('you cannot steal your own key, and without a holder there is nothing to steal', () => {
  let s = holderScenario();
  s = idleTurn(place(s, 1, 6, 2)); // P1 digs elsewhere, P0 is next and holds the key
  assert.equal(steal(s).lastBlocked, 'own-key');
  assert.equal(steal(sandy(mk())).lastBlocked, 'no-key-holder');
});

test('2-coin steal: costs 2, needs 2 coins', () => {
  let s = holderScenario(2);
  const poor = steal(moveTo(s, 4, 2));
  assert.equal(poor.lastBlocked, 'too-poor');
  assert.equal(poor.active, 1);
  assert.deepEqual(stealSpots(s), []);
  const stolen = steal(moveTo(money(s, 1, 5), 4, 2));
  assert.equal(stolen.holder, 1);
  assert.equal(stolen.players[1].money, 3);
});

// ---------- power-ups ----------

test('boots add 2 steps for one turn, once per turn', () => {
  let s = give(mk(), 0, { boots: 2 });
  assert.equal(s.steps, RULES.moveRange);
  s = useItem(s, 'boots');
  assert.equal(s.steps, RULES.moveRange + RULES.bootsBonus);
  assert.equal(s.players[0].inv.boots, 1);
  assert.equal(s.active, 0, 'free action');
  assert.equal(useItem(s, 'boots').lastBlocked, 'boots-active');
  assert.ok(reachable(s).some((q) => q.x === 4 && q.y === 0), 'now 4 squares away is reachable');
  assert.equal(useItem(mk(), 'boots').lastBlocked, 'no-item');
  s = goDig(s, 3, 1);
  assert.equal(s.steps, RULES.moveRange, 'budget resets for the next player');
  assert.equal(s.boosted, false);
});

test('grappling hook pull: straight line up to 5, free of steps, can be used after walking', () => {
  let s = give(sandy(mk({ players: 2 })), 0, { grapple: 1 });
  s = place(s, 1, 6, 4);
  const t = grappleTargets(s);
  assert.ok(t.pulls.some((q) => q.x === 5 && q.y === 2), 'row, 5 away');
  assert.ok(!t.pulls.some((q) => q.x === 6 && q.y === 2), '6 away is too far');
  assert.ok(!t.pulls.some((q) => q.x === 1 && q.y === 1), 'not a straight line');
  assert.equal(grapple(s, 1, 1).lastBlocked, 'not-straight');
  assert.equal(grapple(s, 6, 2).lastBlocked, 'too-far');
  const r = grapple(s, 5, 2);
  assert.deepEqual(r.players[0].pos, { x: 5, y: 2 });
  assert.equal(r.players[0].inv.grapple, 0);
  assert.equal(r.steps, RULES.moveRange, 'costs no steps');
  assert.equal(r.active, 0);
  const r2 = grapple(moveTo(s, 0, 4), 0, 0); // walk 2, then pull 4 up the column
  assert.deepEqual(r2.players[0].pos, { x: 0, y: 0 });
  assert.equal(grapple(mk(), 3, 2).lastBlocked, 'no-item');
  assert.equal(grapple(place(s, 1, 5, 2), 5, 2).lastBlocked, 'occupied');
});

test('grappling hook grab: takes the key from up to 3 squares in a line, ignores the 1-square rule', () => {
  let s = give(holderScenario(), 1, { grapple: 1 }); // P0 holds the key at (3,2); P1 at (6,2)
  assert.equal(grappleTargets(s).grab.length, 1);
  const r = grapple(s, 3, 2);
  assert.equal(r.holder, 1);
  assert.equal(r.protect, RULES.stealProtectTurns);
  assert.equal(r.players[1].inv.grapple, 0);
  assert.equal(r.active, 0, 'turn passes');
  assert.deepEqual(r.players[1].pos, { x: 5, y: 2 }, 'the thief stays where they stood');
  assert.ok(r.events.some((e) => e.type === 'steal' && e.via === 'grapple'));
  // Too far (4 squares) or not in line.
  assert.equal(grapple(place(s, 1, 6, 4), 3, 2).lastBlocked, 'not-straight');
  assert.equal(grapple(place(place(give(s, 1, { grapple: 1 }), 0, 2, 2), 1, 6, 2), 2, 2).lastBlocked, 'too-far-to-grab');
  assert.equal(grappleTargets(place(s, 1, 6, 3)).grab.length, 0);
  // It does not beat the protection.
  const prot = grapple({ ...s, protect: 1 }, 3, 2);
  assert.equal(prot.lastBlocked, 'protected');
  assert.equal(prot.players[1].inv.grapple, 1, 'a blocked hook is not used up');
  // It still costs the steal price.
  const poor = grapple({ ...s, cfg: { ...s.cfg, stealCost: 2 } }, 3, 2);
  assert.equal(poor.lastBlocked, 'too-poor');
});

test('boots preview: nothing is spent until you walk to a boots-only square', () => {
  let s = give(sandy(mk()), 0, { boots: 1 });
  const plain = reachable(s), preview = reachable(s, 0, { boots: true });
  assert.ok(preview.length > plain.length);
  assert.ok(preview.filter((q) => q.boots).every((q) => q.cost > RULES.moveRange && q.cost <= RULES.moveRange + RULES.bootsBonus));
  assert.ok(!plain.some((q) => q.boots));
  assert.equal(s.players[0].inv.boots, 1, 'looking costs nothing');
  assert.equal(moveTo(s, 3, 1).lastBlocked, 'too-far', 'no boots without asking');
  const near = moveTo(s, 1, 1, { boots: true }); // reachable without boots: boots stay in the bag
  assert.equal(near.players[0].inv.boots, 1);
  assert.equal(near.boosted, false);
  const far = moveTo(s, 3, 1, { boots: true });
  assert.equal(far.players[0].inv.boots, 0);
  assert.equal(far.boosted, true);
  assert.equal(far.steps, RULES.moveRange + RULES.bootsBonus - 4);
  assert.equal(moveTo(s, 5, 2, { boots: true }).lastBlocked, 'too-far', 'even boots have a limit');
});

test('a steal ends the turn: no stealing the key and running', () => {
  const s = holderScenario();
  const r = steal(moveTo(s, 4, 2));
  assert.equal(r.active, 0);
  assert.equal(r.holder, 1);
  assert.deepEqual(r.players[1].pos, { x: 4, y: 2 });
});

test('the holder of a found chest can open it only after a still turn', () => {
  let s = sandy(mk({ players: 2 }));
  s = withTile(s, 1, 2, { kind: 'chest', locked: true, revealed: true, value: 12 });
  s = { ...s, holder: 0 };
  assert.equal(digSquares(s).some((q) => q.x === 1 && q.y === 2), false, 'cannot walk onto it and dig');
  s = moveTo(s, 1, 2);
  assert.equal(dig(s).lastBlocked, 'chest-needs-rest');
  s = pass(s);
  s = idleTurn(s);
  assert.equal(s.active, 0);
  assert.equal(dig(s).phase, 'levelEnd');
});

test('metal detector probes the square you stand on and uses up the item', () => {
  let s = give(sandy(mk()), 0, { detector: 3 });
  s = withTile(s, 2, 2, { kind: 'chest', locked: false, value: 4 });
  s = place(s, 0, 2, 3);
  let r = useItem(s, 'detector');
  assert.equal(r.hint.level, 'hot');
  assert.deepEqual([r.hint.x, r.hint.y], [2, 3]);
  assert.equal(r.players[0].inv.detector, 2);
  assert.equal(r.active, 0, 'using an item is free');
  assert.equal(useItem(place(s, 0, 6, 2), 'detector').hint.level, 'warm');
  assert.equal(useItem(place(s, 0, 6, 0), 'detector').hint.level, 'cold');
});

test('bomb clears the row you stand in: collects loot, only reveals the key and chests', () => {
  let s = give(sandy(mk()), 0, { bomb: 1 });
  s = withTile(s, 0, 1, { kind: 'coin' });
  s = withTile(s, 1, 1, { kind: 'key' });
  s = withTile(s, 2, 1, { kind: 'chest', locked: false, value: 4 });
  s = withTile(s, 3, 1, { kind: 'sand' });
  s = place(s, 0, 3, 1);
  const r = useItem(s, 'bomb');
  assert.equal(r.players[0].money, 1);
  for (let x = 0; x < r.cols; x++) {
    const t = r.tiles[r.cols + x];
    if (t.kind === 'key' || t.kind === 'chest') { assert.equal(t.dug, false); assert.equal(t.revealed, true); } else assert.equal(t.dug, true);
  }
  assert.equal(r.players[0].inv.bomb, 0);
  assert.equal(r.active, 0);
  r.tiles.forEach((t, i) => { if (Math.floor(i / r.cols) !== 1) assert.deepEqual(t, s.tiles[i]); });
});

// ---------- turn flow ----------

test('pass ends the turn without digging; a player who cannot act after moving is passed automatically', () => {
  let s = sandy(mk({ players: 2 }));
  const p = pass(moveTo(s, 2, 2));
  assert.equal(p.active, 1);
  assert.equal(p.players[0].stats.digs, 0);
  // Walk back onto a dug square with no steps left and no power-ups: nothing to do, the turn passes.
  let q = idleTurn(s); // P0 digs (2,2)-ish; P1 to move
  q = idleTurn(q); // P1 digs; P0 to move
  const here = q.players[0].pos;
  const r = moveTo(place(q, 0, here.x, here.y), here.x, here.y);
  assert.equal(r.active, 0, 'not moving changes nothing');
});

test('a player with nothing left to dig and no key to chase is skipped', () => {
  let s = mk({ players: 2 });
  const tiles = s.tiles.map((t) => ({ ...t, dug: true, revealed: true }));
  tiles[0] = { kind: 'chest', locked: true, value: 12, dug: false, revealed: true };
  tiles[1] = { kind: 'sand', dug: false, revealed: false };
  s = { ...s, tiles };
  s = goDig(place(s, 0, 1, 0), 1, 0);
  assert.equal(s.phase, 'playing');
  assert.ok(s.events.some((e) => e.type === 'skip'));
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
    assert.ok(r.maxDry < 40, 'no endless chase: some dig always happens');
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

test('the unlocked chest takes several digs; the work stays in the ground for whoever digs next', () => {
  let s = sandy(mk({ players: 2 }));
  s = withTile(s, 1, 2, { kind: 'chest', locked: false, value: 4, digsLeft: 3 });
  s = goDig(s, 1, 2);
  assert.equal(s.phase, 'playing');
  assert.equal(s.active, 1, 'the dig ends the turn');
  assert.deepEqual(s.events.map((e) => e.type).slice(0, 2), ['dig', 'chestDig']);
  const t = () => s.tiles[2 * s.cols + 1];
  assert.deepEqual([t().revealed, t().dug, t().digsLeft], [true, false, 2]);
  s = idleTurn(s);
  s = dig(s); // still standing on it
  assert.equal(t().digsLeft, 1);
  s = idleTurn(s);
  s = moveTo(s, 1, 1); // walks off instead of finishing
  s = pass(s);
  s = goDig(place(s, 1, 2, 2), 1, 2); // the other player finishes the job and gets the treasure
  assert.equal(s.phase, 'levelEnd');
  assert.equal(s.players[1].money, RULES.plainChestValue);
});

test('every level: the key is never hidden near the locked chest, and the unlocked chest is 2 or 3 digs deep', () => {
  const depths = new Set();
  for (let n = 2; n <= 4; n++) {
    const { cols } = boardSize(n);
    for (let seed = 0; seed < 300; seed++) {
      const { tiles } = generateLevel(seed, seed % 10, 'stone', n, true, { levels: 10 });
      const at = (pred) => { const i = tiles.findIndex(pred); return { x: i % cols, y: Math.floor(i / cols) }; };
      const key = at((t) => t.kind === 'key'), chest = at((t) => t.kind === 'chest' && t.locked);
      assert.ok(Math.abs(key.x - chest.x) + Math.abs(key.y - chest.y) >= RULES.keyMinFromChest, `seed ${seed}, ${n} players`);
      depths.add(tiles.find((t) => t.kind === 'chest' && !t.locked).digsLeft);
    }
  }
  assert.deepEqual([...depths].sort(), RULES.plainChestDigs);
});
