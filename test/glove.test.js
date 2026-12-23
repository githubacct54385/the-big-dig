import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveTo, dig, push, useItem, gloveTargets, canDigHere, reachable, RULES } from '../src/logic.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i }));
const board = (players = 2) => {
  const s = createGame({ seed: 3, players: P(players), levels: 5, stealCost: 0, hazards: false });
  const tiles = s.tiles.map((q) => (q.dug ? q : { kind: 'sand', dug: false, revealed: false }));
  return { ...s, tiles };
};
const place = (s, who, x, y) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, pos: { x, y } } : p)) });
const give = (s, who, inv) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, inv: { ...p.inv, ...inv } } : p)) });

test('the glove shoves a neighbour 2 squares, stuns them and ends the turn', () => {
  let s = give(place(place(board(), 0, 2, 2), 1, 3, 2), 0, { glove: 1 });
  assert.deepEqual(gloveTargets(s).map((g) => [g.player, g.to]), [[1, { x: 5, y: 2 }]]);
  s = push(s, 1);
  assert.deepEqual(s.players[1].pos, { x: 5, y: 2 });
  assert.equal(s.players[0].inv.glove, 0);
  assert.equal(s.active, 1);
  assert.equal(s.steps, 0, 'the pushed player cannot walk');
  assert.equal(s.players[1].stunned, false, 'the stun is used up when their turn starts');
});

test('the glove stops at the edge and at boulders, and needs a neighbour', () => {
  let s = give(place(place(board(), 0, 5, 2), 1, 6, 2), 0, { glove: 1 });
  assert.deepEqual(gloveTargets(s)[0].to, { x: 6, y: 2 }, 'the board edge stops the slide');
  const far = give(place(place(board(), 0, 1, 1), 1, 4, 3), 0, { glove: 1 });
  assert.equal(push(far, 1).lastBlocked, 'too-far-to-push');
  assert.equal(push(board(), 1).lastBlocked, 'no-item');
});

test('pushing an unprotected key holder knocks the key loose; walking onto it picks it up', () => {
  let s = give(place(place(board(), 0, 2, 2), 1, 3, 2), 0, { glove: 1 });
  s = { ...s, holder: 1, protect: 0 };
  s = push(s, 1);
  assert.equal(s.holder, null);
  assert.deepEqual(s.looseKey, { x: 3, y: 2 });
  // Player 1 is dizzy, so player 0 is not who we test; step the turn round to player 0.
  s = { ...s, active: 0, steps: RULES.moveRange };
  s = moveTo(s, 3, 2);
  assert.equal(s.holder, 0);
  assert.equal(s.looseKey, null);
  assert.ok(s.events.some((e) => e.type === 'keyPickup'));
});

test('a protected holder is pushed but keeps the key', () => {
  let s = give(place(place(board(), 0, 2, 2), 1, 3, 2), 0, { glove: 1 });
  s = push({ ...s, holder: 1, protect: 2 }, 1);
  assert.equal(s.holder, 1);
  assert.equal(s.looseKey, null);
  assert.deepEqual(s.players[1].pos, { x: 5, y: 2 });
});

test('a rival cannot block a chest by standing on it: the key holder may share the square', () => {
  let s = place(place(board(), 0, 1, 1), 1, 2, 1);
  const tiles = s.tiles.slice();
  tiles[1 * s.cols + 2] = { kind: 'chest', locked: true, value: 12, dug: false, revealed: true };
  s = { ...s, tiles, holder: 0, active: 0, steps: 2, moved: false };
  assert.ok(reachable(s).some((r) => r.x === 2 && r.y === 1), 'holder can walk onto the rival');
  s = moveTo(s, 2, 1);
  assert.equal(s.lastBlocked, null);
  assert.deepEqual(s.players[0].pos, { x: 2, y: 1 });
  s = { ...s, moved: false };
  assert.ok(canDigHere(s), 'and open the chest on a later turn');
  // A non-holder still cannot stand on another player's square.
  const t2 = { ...s, holder: 1, active: 0, players: place(place(s, 0, 1, 1), 1, 3, 1).players };
  assert.equal(moveTo({ ...t2, steps: 2 }, 3, 1).lastBlocked, 'occupied');
});

test('the holderSlow knob takes steps from the key holder (off by default)', () => {
  assert.equal(RULES.holderSlow, 0);
  const old = RULES.holderSlow;
  try {
    RULES.holderSlow = 1;
    let s = place(board(), 0, 1, 1);
    s = dig(s); // player 0 digs sand, turn passes
    assert.equal(s.steps, RULES.moveRange);
    s = { ...s, holder: 1 };
    s = dig(s); // player 1 digs, then it is player 0's turn again (not the holder)
    assert.equal(s.steps, RULES.moveRange);
  } finally { RULES.holderSlow = old; }
});

const bombSetup = (mine, theirs, extra = {}) => {
  const s = give(place(place(board(), 0, ...mine), 1, ...theirs), 0, { bomb: 1 });
  return { ...s, holder: 1, protect: 0, ...extra };
};

test('a bomb blows back a neighbour, who is dizzy and drops the key where they stood', () => {
  let s = useItem(bombSetup([2, 2], [3, 3]), 'bomb');
  assert.deepEqual(s.players[1].pos, { x: 4, y: 4 });
  assert.equal(s.players[1].stunned, true);
  assert.equal(s.holder, null);
  assert.deepEqual(s.looseKey, { x: 3, y: 3 });
  assert.equal(s.active, 0, 'the bomb is a free action');
  s = moveTo(s, 3, 3);
  assert.equal(s.holder, 0, 'the bomber can run onto the key');
});

test('a cornered holder cannot keep the key by standing on it', () => {
  const s = useItem(bombSetup([5, 3], [6, 4]), 'bomb');
  assert.deepEqual(s.players[1].pos, { x: 6, y: 4 });
  assert.equal(s.holder, null);
  assert.notDeepEqual(s.looseKey, { x: 6, y: 4 });
});

test('the glove frees the key from a cornered holder too', () => {
  let s = give(place(place(board(), 0, 5, 3), 1, 6, 4), 0, { glove: 1 });
  s = push({ ...s, holder: 1, protect: 0 }, 1);
  assert.equal(s.holder, null);
  assert.notDeepEqual(s.looseKey, { x: 6, y: 4 });
});

test('a bomb knocks the key loose even from a protected holder, who is then unprotected', () => {
  const s = useItem(bombSetup([2, 2], [3, 2], { protect: 2 }), 'bomb');
  assert.equal(s.holder, null);
  assert.ok(s.looseKey);
  assert.equal(s.protect, 0);
  assert.equal(s.players[1].stunned, true);
});

test('with bombBreaksProtection off, a protected holder keeps the key', () => {
  RULES.bombBreaksProtection = false;
  try {
    const safe = useItem(bombSetup([2, 2], [3, 2], { protect: 2 }), 'bomb');
    assert.equal(safe.holder, 1);
    assert.equal(safe.players[1].stunned, true);
  } finally { RULES.bombBreaksProtection = true; }
});

test('players farther off are not touched', () => {
  const far = useItem(bombSetup([1, 2], [3, 2]), 'bomb');
  assert.deepEqual(far.players[1].pos, { x: 3, y: 2 });
  assert.equal(far.players[1].stunned, false);
  assert.equal(far.holder, 1);
});
