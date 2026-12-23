import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, generateLevel, moveTo, dig, pass, push, shoot, useItem, canDigTile, canDigHere, boardSize, RULES, ITEMS, PASSIVE, padPartner,
} from '../src/logic.js';
import { critterRound, planMonsters, toolTargets } from '../src/critters.js';
import { turnPrompt, contextPrompt, toolBadges, bowLanes, itemUsable, HELD_WHY } from '../src/ui.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i }));
const board = (critters = true) => {
  const s = createGame({ seed: 3, players: P(2), levels: 10, stealCost: 0, hazards: false, critters });
  const tiles = s.tiles.map((q) => (q.dug ? q : { kind: 'sand', dug: false, revealed: false }));
  return { ...s, tiles, monsters: [], guardian: null, thief: null, thiefLevel: false, terrain: s.terrain.map(() => null) };
};
const place = (s, who, x, y) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, pos: { x, y } } : p)) });
const give = (s, who, inv) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, inv: { ...p.inv, ...inv } } : p)) });
const withTerrain = (s, list) => { const terrain = s.terrain.slice(); for (const [x, y, k] of list) terrain[y * s.cols + x] = k; return { ...s, terrain }; };
const finishRound = (s) => { let cur = s; const r0 = s.round; while (cur.round === r0) cur = pass(cur); return cur; };

test('every level has one pair of teleport pads (far apart) and traps, never over treasure, and they cannot be dug', () => {
  for (let n = 2; n <= 4; n++) {
    const { cols } = boardSize(n);
    for (let seed = 0; seed < 100; seed++) for (const level of [0, 3, 8]) {
      const { tiles, terrain } = generateLevel(seed, level, 'stone', n);
      const pads = terrain.map((k, i) => (k === 'pad' ? i : -1)).filter((i) => i >= 0);
      assert.equal(pads.length, 2, `seed ${seed} level ${level}: a pair`);
      const [a, b] = pads;
      assert.ok(Math.abs((a % cols) - (b % cols)) + Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) >= RULES.padMinGap);
      assert.ok(terrain.includes('trap'), 'at least one trap');
      terrain.forEach((k, i) => { if (k === 'pad' || k === 'trap') assert.equal(tiles[i].kind, 'sand'); });
    }
  }
  const off = generateLevel(1, 2, 'stone', 2, false);
  assert.ok(!off.terrain.includes('pad') && !off.terrain.includes('trap'), 'hazards off means none of them');
  const g = withTerrain(board(), [[2, 2, 'pad'], [5, 4, 'trap']]);
  assert.equal(canDigTile(g, 2, 2), false);
  assert.equal(canDigTile(g, 5, 4), false);
});

test('ending a move on a teleport pad pops you out on the other pad and keeps your steps', () => {
  let s = withTerrain(place(board(), 0, 1, 2), [[2, 2, 'pad'], [6, 0, 'pad']]);
  assert.deepEqual(padPartner(s, 2, 2), { x: 6, y: 0 });
  assert.deepEqual(padPartner(s, 6, 0), { x: 2, y: 2 });
  const after = moveTo(s, 2, 2);
  assert.deepEqual(after.players[0].pos, { x: 6, y: 0 });
  assert.equal(after.steps, RULES.moveRange - 1, 'one step spent, the rest is yours');
  assert.ok(after.events.some((e) => e.type === 'teleport' && e.to.x === 6));
  // Walking over a pad without stopping does nothing.
  const through = moveTo(place(s, 0, 1, 2), 3, 2);
  assert.deepEqual(through.players[0].pos, { x: 3, y: 2 });
  // Somebody standing on the partner blocks the jump: you simply stay on your pad.
  const blocked = moveTo(place(place(s, 1, 6, 0), 0, 1, 2), 2, 2);
  assert.deepEqual(blocked.players[0].pos, { x: 2, y: 2 });
});

test('ending your turn on a trap makes you skip your whole next turn, walking over it is free', () => {
  let s = withTerrain(place(board(), 0, 1, 2), [[2, 2, 'trap']]);
  s = place(s, 1, 6, 4);
  const over = moveTo(s, 3, 2);
  assert.equal(over.players[0].skip, undefined, 'walked past, nothing happens');
  const stopped = moveTo(s, 2, 2); // you can still walk off again...
  assert.equal(stopped.active, 0);
  assert.equal(turnPrompt(stopped).title, 'You are on a TRAP!');
  const onIt = pass(stopped); // ...but ending the turn there springs it
  assert.ok(onIt.events.some((e) => e.type === 'trapped'), JSON.stringify(onIt.events));
  assert.equal(onIt.active, 1);
  const next = pass(onIt); // player 1 passes: player 0 is skipped, so it is player 1 again
  assert.equal(next.active, 1, 'player 0 lost the turn');
  assert.ok(next.events.some((e) => e.type === 'skip' && e.why === 'trap' && e.player === 0));
  assert.ok(!next.players[0].skip, 'and only that one turn');
  assert.equal(pass(next).active, 0, 'then they are back');
});

test('a shield stops the key thief once, and breaks', () => {
  let s = place(place(board(), 0, 3, 2), 1, 0, 0);
  s = give({ ...s, holder: 0, protect: 0 }, 0, { shield: 1 });
  s = { ...s, thiefLevel: true, thief: { x: 3, y: 3, plan: { x: 3, y: 3 }, carrying: false, carried: 0, stun: 0, slow: 0 }, thiefUsed: true };
  const r = critterRound(s);
  assert.equal(r.holder, 0, 'the holder keeps the key');
  assert.equal(r.players[0].inv.shield, 0, 'the shield broke');
  assert.ok(r.events.some((e) => e.type === 'shieldBlock'));
  assert.ok(r.thief.stun > 0 && r.thief.leaving && !r.thief.carrying);
  // Without a shield the thief takes it.
  const bare = critterRound(give(s, 0, { shield: 0 }));
  assert.equal(bare.holder, null);
});

test('armor and shield are passive: nothing to press, no slot glow, and both are real items', () => {
  assert.ok(ITEMS.includes('shield'));
  assert.deepEqual(PASSIVE.sort(), ['armor', 'shield']);
  const s = give(board(), 0, { shield: 1, armor: 1 });
  assert.equal(itemUsable(s, 'shield'), false);
  assert.equal(useItem(s, 'shield').lastBlocked, 'no-item');
});

test('a snapping plant ends the turn but never holds anybody the next turn; a bite cannot repeat round after round', () => {
  let s = withTerrain(place(board(), 0, 3, 2), [[4, 2, 'plant']]);
  const snap = moveTo(s, 4, 2);
  assert.ok(snap.events.some((e) => e.type === 'snap'));
  assert.equal(snap.players[0].stunned, false);
  // A bite: stunned with a reason, then immune for the next round.
  let b = withTerrain(place(place(board(), 0, 3, 2), 1, 6, 4), [[4, 2, 'plant']]);
  b = planMonsters({ ...b, biteSpots: [{ x: 3, y: 2, plant: { x: 4, y: 2 } }] });
  b = { ...b, biteSpots: [{ x: 3, y: 2, plant: { x: 4, y: 2 } }] };
  const bit = critterRound(b);
  assert.equal(bit.players[0].why, 'bite');
  assert.ok(bit.events.some((e) => e.type === 'plantBite'));
  const again = critterRound({ ...bit, events: [], biteSpots: [{ x: 3, y: 2, plant: { x: 4, y: 2 } }] });
  assert.ok(!again.events.some((e) => e.type === 'plantBite' && e.player === 0), 'safe the next round');
  const third = critterRound({ ...again, events: [], biteSpots: [{ x: 3, y: 2, plant: { x: 4, y: 2 } }] });
  assert.ok(third.events.some((e) => e.type === 'plantBite' && e.player === 0), 'but not forever');
});

test('when you cannot walk the screen says why', () => {
  let s = place(board(), 0, 3, 2);
  s = { ...s, players: s.players.map((p, i) => (i === 1 ? { ...p, stunned: true, why: 'bite' } : p)) };
  const nxt = pass(s); // player 1 up, held by a bite
  assert.equal(nxt.held, 'bite');
  assert.equal(nxt.steps, 0);
  const t = turnPrompt(nxt);
  assert.match(t.title, /No walking/);
  assert.ok(t.sub.includes(HELD_WHY.bite));
  const turnEvent = nxt.events.find((e) => e.type === 'turn');
  assert.equal(turnEvent.held, 'bite');
});

test('the glove pulls a plant out in one punch, and the bow takes a plant at a distance', () => {
  const base = withTerrain(place(board(), 0, 3, 2), [[4, 2, 'plant'], [6, 2, 'plant']]);
  const glove = push(give(base, 0, { glove: 1 }), { kind: 'plant', x: 4, y: 2 });
  assert.equal(glove.terrain[2 * 7 + 4], null);
  const shot = shoot(give(base, 0, { bow: 1 }), { kind: 'plant', x: 4, y: 2 });
  assert.equal(shot.terrain[2 * 7 + 4], null);
  assert.ok(shot.events.some((e) => e.type === 'shoot' && e.from.x === 3 && e.x === 4));
});

test('the bow lights up its lines like the hook, and prompts say what a tool will hit', () => {
  const s = give(withTerrain(place(board(), 0, 3, 2), [[5, 2, 'plant']]), 0, { bow: 1, glove: 1 });
  const lanes = bowLanes(s);
  assert.equal(lanes.length, 8, 'all 8 directions are shown');
  const east = lanes.find((l) => l.dx === 1 && l.dy === 0);
  assert.deepEqual(east.squares.map((q) => q.x), [4, 5], 'the line stops at what it hits');
  assert.deepEqual(east.hit && [east.hit.x, east.hit.y], [5, 2]);
  assert.match(contextPrompt(s, 'bow'), /aim at the plant/);
  assert.deepEqual(toolBadges(s).filter((b) => b.item === 'bow').map((b) => b.key), ['A']);
  const near = give(withTerrain(place(board(), 0, 3, 2), [[4, 2, 'plant']]), 0, { glove: 1 });
  assert.match(contextPrompt(near, 'glove'), /punch the plant/);
  assert.ok(toolBadges(near).some((b) => b.key === 'F' && b.x === 4));
});

test('the Crystal Mine gets a big roamer too: the crystal golem', () => {
  let found = 0;
  for (let seed = 0; seed < 60 && !found; seed++) {
    const g = createGame({ seed, players: P(2), levels: 10, stealCost: 0, critters: true });
    if (g.ladder[9] !== 'crystal') continue;
    const lv = generateLevel(seed, 9, 'crystal', 2, true, { levels: 10 });
    assert.ok(lv.monsters.some((m) => m.kind === 'golem'), 'a golem roams the Crystal Mine');
    found = 1;
  }
  assert.ok(found, 'saw a crystal finale');
});

test('a loose key lying on a teleport pad is picked up before the zap', () => {
  const s = withTerrain(place(board(), 0, 1, 2), [[2, 2, 'pad'], [6, 0, 'pad']]);
  const r = moveTo({ ...s, looseKey: { x: 2, y: 2 } }, 2, 2);
  assert.equal(r.holder, 0);
  assert.equal(r.looseKey, null);
  assert.deepEqual(r.players[0].pos, { x: 6, y: 0 }, 'and you still zap');
});
