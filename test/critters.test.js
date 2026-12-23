import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, advance, generateLevel, moveTo, dig, steal, pass, push, pushArg, gloveTargets, swing, shoot, throwNet, useItem, grapple,
  reachable, routes, canDigHere, canStealFrom, RULES, ITEMS, boardSize, startPositions, turnDistance, canStandOn,
} from '../src/logic.js';
import {
  levelFeatures, critterRound, planMonsters, toolTargets, ambientCritters, ambientPos, guardianActive, keySpot,
} from '../src/critters.js';
import { itemOrder, itemUsable, turnPrompt } from '../src/ui.js';
import { playGame } from '../src/sim.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i }));
// A bare 7x5 board (all sand, no hazards) with the critters switch on and nothing placed yet.
const board = (players = 2, levels = 10) => {
  const s = createGame({ seed: 3, players: P(players), levels, stealCost: 0, hazards: false, critters: true });
  const tiles = s.tiles.map((q) => (q.dug ? q : { kind: 'sand', dug: false, revealed: false }));
  return { ...s, tiles, monsters: [], guardian: null, thief: null, thiefLevel: true, thiefUsed: false, terrain: s.terrain.map(() => null) };
};
const place = (s, who, x, y) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, pos: { x, y } } : p)) });
const give = (s, who, inv) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, inv: { ...p.inv, ...inv } } : p)) });
const withTerrain = (s, x, y, kind) => { const terrain = s.terrain.slice(); terrain[y * s.cols + x] = kind; return { ...s, terrain }; };
const dug = (s, x, y) => ({ ...s, tiles: s.tiles.map((t, i) => (i === y * s.cols + x ? { ...t, dug: true, revealed: true } : t)) });
// Play the rest of a round: everybody passes, so the critters get their turn.
const finishRound = (s) => { let cur = s; const r0 = s.round; while (cur.round === r0) cur = pass(cur); return cur; };

test('with the switch off the game has no critters at all (and the same maps as before)', () => {
  const off = createGame({ seed: 9, players: P(2), levels: 10, stealCost: 0 });
  assert.equal(off.cfg.critters, false);
  assert.deepEqual(off.monsters, []);
  assert.equal(off.guardian, null);
  assert.ok(!off.terrain.includes('plant'));
  let s = off;
  for (let k = 0; k < 9; k++) { s = advance({ ...s, phase: 'levelEnd', levelResult: { opener: 0 } }); assert.deepEqual(s.monsters, []); assert.equal(s.guardian, null); assert.ok(!s.terrain.includes('plant')); }
  const a = generateLevel(5, 3, 'stone', 2, true), b = generateLevel(5, 3, 'stone', 2, true, null);
  assert.deepEqual(a, b);
  assert.ok(!itemOrder(off).includes('sword'), 'no sword or net slots when monsters are off');
  assert.ok(itemOrder(board()).includes('net'));
});

test('levels get their critters early: a thief, a plant and a monster from the very first level', () => {
  assert.deepEqual(levelFeatures(0, 10, 2), { plants: 1, thief: true, monsters: 1, guardian: false });
  assert.equal(levelFeatures(1, 10, 2).thief, true);
  assert.equal(levelFeatures(2, 10, 2).monsters, 2);
  assert.equal(levelFeatures(2, 10, 4).monsters, 3);
  assert.equal(levelFeatures(4, 10, 2).plants, 2);
  assert.equal(levelFeatures(1, 10, 2).guardian, false);
  assert.equal(levelFeatures(2, 10, 2).guardian, true);
  assert.equal(levelFeatures(0, 4, 2).monsters, 1, 'a short game has them too');
});

test('the finale levels add one big roaming monster: a dragon, or a beast on the Impossible Level', () => {
  for (const [biome, kind] of [['dragon', 'dragon'], ['impossible', 'beast']]) {
    for (const players of [2, 3, 4]) for (let seed = 0; seed < 30; seed++) {
      const lv = generateLevel(seed, 9, biome, players, true, { levels: 10 });
      assert.equal(lv.monsters.filter((m) => m.kind === kind).length, 1, `${biome} seed ${seed}`);
    }
  }
  assert.equal(generateLevel(1, 9, 'stone', 2, true, { levels: 10 }).monsters.some((m) => m.kind === 'dragon' || m.kind === 'beast'), false);
});

test('a big monster grabs and swipes: you lose a power-up and your next walk, never coins or the key', () => {
  const base = board();
  const m = { kind: 'dragon', x: 3, y: 2, plan: { x: 2, y: 2 }, stun: 0, slow: 0 };
  let s = { ...base, monsters: [m], thiefLevel: false, thief: null, players: base.players.map((p, i) => (i === 0 ? { ...p, pos: { x: 2, y: 2 }, inv: { ...p.inv, bomb: 1 } } : p)) };
  const coins = s.players[0].coins;
  s = critterRound(s);
  assert.equal(s.players[0].inv.bomb, 0);
  assert.equal(s.players[0].stunned, true);
  assert.equal(s.players[0].coins, coins);
  assert.equal(s.monsters[0].stun, RULES.critters.bigRest);
});

test('level audit: plants never wall anybody off or sit on a pad, the key or a chest; a guardian level hides its swords', () => {
  for (const players of [2, 3, 4]) {
    const { cols, rows } = boardSize(players);
    for (let seed = 0; seed < 60; seed++) for (let level = 0; level < 10; level++) {
      const lv = generateLevel(seed, level, 'stone', players, true, { levels: 10 });
      const f = levelFeatures(level, 10, players);
      assert.equal(lv.terrain.filter((k) => k === 'plant').length, f.plants);
      assert.equal(lv.monsters.length, f.monsters);
      lv.terrain.forEach((k, i) => { if (k === 'plant') { assert.equal(lv.tiles[i].kind, 'sand'); } });
      const g = { cols, rows, terrain: lv.terrain, tiles: lv.tiles, players: [], phase: 'playing' };
      for (const st of startPositions(cols, rows, players)) {
        assert.equal(lv.terrain[st.y * cols + st.x], null);
        const d = turnDistance(g, st, { from: true });
        lv.terrain.forEach((k, i) => { if (k !== 'plant' && canStandOn(g, i % cols, Math.floor(i / cols))) assert.ok(d.has(i), `seed ${seed} level ${level}: square ${i} unreachable`); });
      }
      for (const m of lv.monsters) { assert.equal(lv.terrain[m.y * cols + m.x], null); assert.ok(!['key', 'chest'].includes(lv.tiles[m.y * cols + m.x].kind)); }
      if (f.guardian) {
        const c = lv.tiles.findIndex((t) => t.kind === 'chest' && t.locked);
        assert.deepEqual([lv.guardian.x, lv.guardian.y], [c % cols, Math.floor(c / cols)]);
        assert.ok(lv.tiles.filter((t) => t.kind === 'sword').length >= RULES.critters.swordsForGuardian);
      } else assert.equal(lv.guardian, null);
    }
  }
});

test('a snapping plant: you can step on it but never through it, and it ends the rest of your turn', () => {
  let s = place(withTerrain(board(), 3, 2, 'plant'), 0, 2, 2);
  s = { ...s, steps: 2 };
  assert.ok(reachable(s).some((r) => r.x === 3 && r.y === 2), 'you may step onto it');
  assert.ok(!reachable(s).some((r) => r.x === 4 && r.y === 2), 'but the square behind it is out of reach');
  assert.ok(!routes(s, { x: 2, y: 2 }, 3).has(2 * 7 + 4), 'routes stop at the plant');
  const after = moveTo(s, 3, 2);
  assert.ok(after.events.some((e) => e.type === 'snap'));
  assert.equal(after.active, 1, 'the turn is over');
  assert.equal(after.players[0].stats.snaps, 1);
  assert.equal(after.players[0].money, 0, 'nothing is ever lost');
  assert.equal(canDigHere({ ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, pos: { x: 3, y: 2 } } : p)) }), false, 'there is nothing to dig on a plant');
});

test('a bomb in its row and the glove next to it both clear a snapping plant', () => {
  const s = place(withTerrain(board(), 4, 2, 'plant'), 0, 1, 2);
  const bombed = useItem(give(s, 0, { bomb: 1 }), 'bomb');
  assert.equal(bombed.terrain[2 * 7 + 4], null);
  assert.ok(bombed.events.some((e) => e.type === 'plantGone'));
  const g = give(place(withTerrain(board(), 4, 2, 'plant'), 0, 3, 2), 0, { glove: 1 });
  const t = gloveTargets(g).find((x) => x.kind === 'plant');
  assert.deepEqual([t.x, t.y], [4, 2]);
  const first = push(g, pushArg(t));
  assert.equal(first.terrain[2 * 7 + 4], 'plant', 'one punch only shakes it');
  assert.ok(first.events.some((e) => e.type === 'plantHit' && e.left === 1));
  assert.equal(first.active, 1, 'the glove ends your turn');
  const again = give({ ...first, active: 0 }, 0, { glove: 1 });
  const done = push(again, pushArg(t));
  assert.equal(done.terrain[2 * 7 + 4], null, 'the second punch pulls it out');
  assert.ok(done.events.some((e) => e.type === 'plantGone'));
  assert.equal(done.players[0].inv.glove, 0);
});

test('the key thief appears once the key is out, shows where it goes next, and never twice in a level', () => {
  let s = place(place(board(), 0, 1, 2), 1, 5, 2);
  s = { ...s, holder: 0, protect: 2 };
  assert.deepEqual(keySpot(s), { x: 1, y: 2 });
  s = finishRound(s);
  assert.ok(s.thief, 'it sneaks in');
  assert.ok(s.thief.plan, 'with its next stop shown');
  assert.ok(s.events.some((e) => e.type === 'thiefAppears'));
  assert.ok(s.thiefUsed);
  const plan = { ...s.thief.plan };
  s = finishRound(s);
  assert.deepEqual([s.thief.x, s.thief.y], [plan.x, plan.y], 'it goes exactly where the arrow said');
  // Gone for good: it never comes back on this level.
  const gone = finishRound({ ...s, thief: null });
  assert.equal(gone.thief, null);
});

test('the thief steals from an unprotected holder next to it, never a protected one, and never takes coins', () => {
  const base = place(place(board(), 0, 3, 2), 1, 0, 0);
  const near = { ...base, holder: 0, protect: 0, round: 4, thief: { x: 4, y: 2, plan: { x: 4, y: 3 }, carrying: false, carried: 0, stun: 0, slow: 0 }, thiefUsed: true };
  near.players = near.players.map((p) => ({ ...p, money: 7 }));
  const robbed = finishRound(near);
  assert.equal(robbed.holder, null, 'the holder lost the key');
  assert.ok(robbed.thief.carrying);
  assert.ok(robbed.events.some((e) => e.type === 'thiefSteal' && e.from === 0));
  assert.deepEqual(robbed.players.map((p) => p.money), [7, 7], 'coins are never touched');
  const safe = finishRound({ ...near, protect: 2 });
  assert.equal(safe.holder, 0, 'a protected holder keeps the key');
  assert.ok(!safe.thief.carrying);
});

test('the thief with the key can be touched: take it back for free, and you are protected after', () => {
  let s = place(place(board(), 0, 2, 2), 1, 0, 0);
  s = { ...s, holder: null, thief: { x: 3, y: 2, plan: { x: 5, y: 2 }, carrying: true, carried: 1, stun: 0, slow: 0 }, thiefUsed: true };
  assert.equal(canStealFrom(s), true);
  const back = steal(s);
  assert.equal(back.holder, 0);
  assert.equal(back.protect, RULES.stealProtectTurns);
  assert.ok(!back.thief.carrying);
  assert.ok(back.thief.stun > 0, 'the thief is startled');
  assert.equal(back.players[0].money, 0);
  const far = place(s, 0, 0, 4);
  assert.equal(canStealFrom(far), false);
  assert.equal(steal(far).lastBlocked, 'too-far-to-steal');
});

test('the hook can snatch the key from a thief in a straight line', () => {
  let s = give(place(place(board(), 0, 1, 2), 1, 0, 0), 0, { grapple: 1 });
  s = { ...s, holder: null, thief: { x: 3, y: 2, plan: null, carrying: true, carried: 0, stun: 0, slow: 0 }, thiefUsed: true };
  const r = grapple(s, 3, 2);
  assert.equal(r.holder, 0);
  assert.equal(r.players[0].inv.grapple, 0);
});

test('the thief gives up after a few rounds, or when cornered, and drops the key for anybody to pick up', () => {
  let s = place(place(board(), 0, 0, 0), 1, 0, 4);
  s = { ...s, holder: null, thief: { x: 6, y: 2, plan: { x: 6, y: 2 }, carrying: true, carried: RULES.critters.thiefHold - 1, stun: 0, slow: 0 }, thiefUsed: true };
  const gone = finishRound(s);
  assert.equal(gone.thief, null);
  assert.ok(gone.looseKey, 'the key is on the floor');
  assert.ok(gone.events.some((e) => e.type === 'thiefLeaves'));
  assert.equal(gone.holder, null);
});

test('a sword, the glove or a bomb makes the thief drop the key and go dizzy', () => {
  const mk = () => {
    const s = place(place(board(), 0, 2, 2), 1, 0, 0);
    return { ...s, holder: null, thief: { x: 3, y: 2, plan: null, carrying: true, carried: 0, stun: 0, slow: 0 }, thiefUsed: true };
  };
  const swung = swing(give(mk(), 0, { sword: 1 }), { kind: 'thief', x: 3, y: 2 });
  assert.ok(swung.looseKey && !swung.thief.carrying && swung.thief.stun > 0);
  assert.equal(swung.players[0].inv.sword, 0);
  assert.equal(swung.active, 1, 'a swing ends the turn');
  const shoved = push(give(mk(), 0, { glove: 1 }), { kind: 'thief', x: 3, y: 2 });
  assert.ok(shoved.looseKey && shoved.thief.x > 3, 'knocked back');
  const bombed = useItem(give(mk(), 0, { bomb: 1 }), 'bomb');
  assert.ok(bombed.looseKey && bombed.thief.stun > 0);
});

test('a net slows a critter: it only moves every other round for a while', () => {
  let s = give(place(place(board(), 0, 2, 2), 1, 0, 4), 0, { net: 1 });
  s = { ...s, monsters: [{ kind: 'grub', x: 4, y: 2, plan: { x: 3, y: 2 }, stun: 0, slow: 0 }] };
  const netted = throwNet(s, { kind: 'monster', i: 0, x: 4, y: 2 });
  assert.equal(netted.monsters[0].slow, RULES.critters.netSlow);
  assert.equal(netted.players[0].inv.net, 0);
  assert.equal(netted.active, 0, 'throwing a net is free: the turn goes on');
  assert.equal(throwNet({ ...s, players: s.players.map((p) => ({ ...p, inv: { ...p.inv, net: 0 } })) }, { kind: 'monster', i: 0, x: 4, y: 2 }).lastBlocked, 'no-item');
  let moves = 0, cur = { ...netted, players: netted.players.map((p) => ({ ...p, stunned: false })) };
  for (let r = 0; r < RULES.critters.netSlow; r++) { const before = { x: cur.monsters[0].x, y: cur.monsters[0].y }; cur = finishRound({ ...cur, players: place(place(cur, 0, 0, 0), 1, 0, 4).players }); if (cur.monsters[0].x !== before.x || cur.monsters[0].y !== before.y) moves += 1; }
  assert.ok(moves <= Math.ceil(RULES.critters.netSlow / 2), `moved ${moves} times in ${RULES.critters.netSlow} rounds`);
});

test('a monster shows its next step, moves exactly there, and never takes coins or the key', () => {
  let s = place(place(board(), 0, 0, 0), 1, 0, 1);
  s = { ...s, monsters: [{ kind: 'grub', x: 5, y: 4, plan: null, stun: 0, slow: 0 }], holder: 0, protect: 0 };
  s.players = s.players.map((p) => ({ ...p, money: 9 }));
  s = planMonsters(s);
  const plan = { ...s.monsters[0].plan };
  assert.ok(plan.x !== undefined, 'a plan is shown');
  assert.equal(Math.abs(plan.x - 5) + Math.abs(plan.y - 4), 1, 'one square at a time');
  const after = finishRound(s);
  assert.deepEqual([after.monsters[0].x, after.monsters[0].y], [plan.x, plan.y]);
  assert.deepEqual(after.players.map((p) => p.money), [9, 9]);
  assert.equal(after.holder, 0, 'the key is never touched');
});

test('a grub that reaches a player holds them: no walking next turn, but they can still dig', () => {
  let s = place(place(board(), 0, 0, 0), 1, 3, 2);
  s = { ...s, monsters: [{ kind: 'grub', x: 2, y: 2, plan: { x: 3, y: 2 }, stun: 0, slow: 0 }] };
  s.players = s.players.map((p) => ({ ...p, money: 5 }));
  const after = finishRound({ ...s, active: 1 });
  const grab = after.events.find((e) => e.type === 'monsterGrab');
  assert.ok(grab && grab.player === 1);
  assert.equal(after.monsters[0].stun, RULES.critters.monsterRest, 'the monster rests afterwards');
  assert.deepEqual(after.players.map((p) => p.money), [5, 5]);
});

test('a swiper takes one power-up, never coins', () => {
  let s = give(place(place(board(), 0, 0, 0), 1, 3, 2), 1, { bomb: 2, glove: 1 });
  s = { ...s, monsters: [{ kind: 'swiper', x: 2, y: 2, plan: { x: 3, y: 2 }, stun: 0, slow: 0 }] };
  s.players = s.players.map((p) => ({ ...p, money: 5 }));
  const after = finishRound({ ...s, active: 1 });
  const sw = after.events.find((e) => e.type === 'monsterSwipe');
  assert.ok(sw);
  const total = (p) => Object.values(p.inv).reduce((a, b) => a + b, 0);
  assert.equal(total(after.players[1]), 2, 'exactly one power-up gone');
  assert.deepEqual(after.players.map((p) => p.money), [5, 5]);
});

test('a monster hit by a sword or a bomb is dizzy; the glove knocks it back', () => {
  const mk = () => ({ ...place(place(board(), 0, 2, 2), 1, 0, 4), monsters: [{ kind: 'grub', x: 3, y: 2, plan: null, stun: 0, slow: 0 }] });
  const sw = swing(give(mk(), 0, { sword: 1 }), { kind: 'monster', i: 0, x: 3, y: 2 });
  assert.equal(sw.monsters[0].stun, RULES.critters.monsterStun);
  const gl = push(give(mk(), 0, { glove: 1 }), { kind: 'monster', i: 0, x: 3, y: 2 });
  assert.ok(gl.monsters[0].x > 3);
  const bomb = useItem(give(mk(), 0, { bomb: 1 }), 'bomb');
  assert.equal(bomb.monsters[0].stun, RULES.critters.monsterStun);
  assert.equal(toolTargets(give(mk(), 0, { sword: 1 }), 'sword').length, 1);
  assert.ok(itemUsable(give(mk(), 0, { sword: 1 }), 'sword'));
  assert.ok(!itemUsable(give(place(mk(), 0, 0, 0), 0, { sword: 1 }), 'sword'), 'nothing next to you');
});

test('players cannot stop on a monster or the thief', () => {
  let s = place(place(board(), 0, 2, 2), 1, 0, 4);
  s = { ...s, monsters: [{ kind: 'grub', x: 3, y: 2, plan: null, stun: 0, slow: 0 }] };
  assert.equal(moveTo(s, 3, 2).lastBlocked, 'occupied');
  assert.ok(!reachable(s).some((r) => r.x === 3 && r.y === 2));
});

// A level with a guardian: the locked chest is found, the key holder stands on it.
const guarded = () => {
  let s = place(place(board(), 0, 3, 2), 1, 0, 0);
  const i = 2 * 7 + 3;
  s = { ...s, holder: 0, protect: 0, thiefLevel: false, tiles: s.tiles.map((t, k) => (k === i ? { kind: 'chest', locked: true, value: 12, dug: false, revealed: true } : t)), guardian: { x: 3, y: 2, hits: 0, lastHitTurn: -1, patience: RULES.critters.guardianPatience } };
  return s;
};

test('the guardian blocks the locked chest until it has taken two hits on different turns', () => {
  let s = give(guarded(), 0, { sword: 2 });
  assert.ok(guardianActive(s));
  assert.equal(canDigHere(s), false);
  assert.equal(dig(s).lastBlocked, 'guarded');
  assert.match(turnPrompt(s).title, /guardian/i);
  const hit1 = swing(s, { kind: 'guardian', x: 3, y: 2 });
  assert.equal(hit1.guardian.hits, 1);
  assert.ok(hit1.events.some((e) => e.type === 'guardianHit'));
  // Same turn again is not allowed (here: pretend the turn did not change).
  const sameTurn = swing({ ...hit1, active: 0, turn: s.turn }, { kind: 'guardian', x: 3, y: 2 });
  assert.equal(sameTurn.lastBlocked, 'guardian-dizzy');
  const hit2 = swing({ ...hit1, active: 0, turn: s.turn + 2 }, { kind: 'guardian', x: 3, y: 2 });
  assert.equal(hit2.guardian, null, 'beaten');
  assert.ok(hit2.events.some((e) => e.type === 'guardianDown'));
});

test('a bomb counts as a hit on the guardian, and the chest opens once it is beaten', () => {
  let s = give(guarded(), 0, { bomb: 1, sword: 1 });
  const bombed = useItem(s, 'bomb');
  assert.equal(bombed.guardian.hits, 1);
  const done = swing({ ...bombed, turn: bombed.turn + 1, active: 0 }, { kind: 'guardian', x: 3, y: 2 });
  assert.equal(done.guardian, null);
  const beaten = { ...done, active: 0, moved: false, steps: 2 };
  assert.equal(canDigHere(beaten), true);
  assert.equal(dig(beaten).phase, 'levelEnd', 'the chest opens');
});

test('a guardian that nobody can beat gets bored and wanders off, so no level is ever stuck', () => {
  let s = guarded();
  for (let r = 0; r < RULES.critters.guardianPatience; r++) s = finishRound(s);
  assert.equal(s.guardian, null);
  assert.ok(s.events.some((e) => e.type === 'guardianLeaves') || s.guardian === null);
  assert.equal(canDigHere({ ...s, active: 0, moved: false }), true);
});

test('a hidden guardian does not count: it only matters once its chest is found', () => {
  let s = guarded();
  s = { ...s, tiles: s.tiles.map((t) => (t.kind === 'chest' ? { ...t, revealed: false } : t)) };
  assert.equal(guardianActive(s), false);
  const bombed = useItem(give(s, 0, { bomb: 1 }), 'bomb');
  assert.equal(bombed.guardian.hits, 1, 'a bomb reveals the chest, then hits the guardian');
});

test('swords and nets exist as items with their own keys and are part of ITEMS', () => {
  assert.ok(ITEMS.includes('sword') && ITEMS.includes('net'));
  assert.equal(createGame({ seed: 1, players: P(2), levels: 4, stealCost: 0 }).players[0].inv.sword, 0);
});

test('whole bot games with monsters on always finish (no stuck level)', () => {
  for (let g = 0; g < 12; g++) {
    const r = playGame({ seed: 400 + g, players: 2 + (g % 3), levels: 6, bots: ['greedy', 'random', 'greedy', 'random'].slice(0, 2 + (g % 3)), critters: true });
    assert.equal(r.stuck, false, `seed ${400 + g}`);
    assert.equal(r.state.phase, 'gameOver');
  }
});

test('friendly critters are decoration: same seed, same critters, and they stay outside the board', () => {
  const a = ambientCritters(11, 3, 'grass'), b = ambientCritters(11, 3, 'grass');
  assert.deepEqual(a, b);
  assert.equal(a[0].kind, 'butterfly');
  assert.equal(ambientCritters(11, 3, 'dirt')[0].kind, 'worm');
  assert.notDeepEqual(ambientCritters(12, 3, 'grass'), a);
  const box = { x0: 450, y0: 122, x1: 1178, y1: 642 };
  for (const c of a) for (let t = 0; t < 30; t += 0.7) {
    const p = ambientPos(c, t, box);
    const inside = p.x > box.x0 && p.x < box.x1 && p.y > box.y0 && p.y < box.y1;
    assert.equal(inside, false, `critter at ${p.x.toFixed(0)},${p.y.toFixed(0)} is on the board`);
    assert.deepEqual(ambientPos(c, t, box), p, 'pure: same time, same place');
  }
  const s = createGame({ seed: 1, players: P(2), levels: 4, stealCost: 0, friendly: true });
  assert.equal(s.cfg.friendly, true);
  assert.deepEqual(createGame({ seed: 1, players: P(2), levels: 4, stealCost: 0 }).tiles, s.tiles, 'the switch changes no rule or map');
});

test('plants mark bite spots next to them each round and bite whoever stays on one', () => {
  const base = withTerrain(board(), 4, 2, 'plant');
  let s = planMonsters(place(base, 0, 3, 2));
  assert.ok(s.biteSpots.length >= 1 && s.biteSpots.length <= 2);
  for (const b of s.biteSpots) assert.equal(Math.abs(b.x - 4) + Math.abs(b.y - 2), 1, 'only up, down, left, right of the plant');
  const spot = s.biteSpots[0];
  s = place(s, 0, spot.x, spot.y);
  s = critterRound(s);
  assert.equal(s.players[0].stunned, true);
  assert.ok(s.events.some((e) => e.type === 'plantBite'));
});

test('worms tangle (1 step next walk) and butterflies blow you away; never coins or the key', () => {
  const base = board();
  for (const kind of ['worm', 'butterfly']) {
    const m = { kind, x: 3, y: 2, plan: { x: 2, y: 2 }, stun: 0, slow: 0 };
    let s = { ...base, monsters: [m], thiefLevel: false, thief: null, players: base.players.map((p, i) => (i === 0 ? { ...p, pos: { x: 2, y: 2 } } : p)) };
    const coins = s.players[0].coins;
    s = critterRound(s);
    assert.equal(s.players[0].coins, coins);
    if (kind === 'worm') assert.equal(s.players[0].tangled, true);
    else assert.notDeepEqual(s.players[0].pos, { x: 2, y: 2 });
  }
});

test('the bow hits the first critter or plant in a straight line within 3 squares, and armor takes one hit', () => {
  let s = give(place(withTerrain(board(), 4, 2, 'plant'), 0, 1, 2), 0, { bow: 1 });
  const t = toolTargets(s, 'bow');
  assert.ok(t.some((g) => g.kind === 'plant'), 'plant 3 squares away');
  const far = place(withTerrain(board(), 5, 2, 'plant'), 0, 1, 2);
  assert.equal(toolTargets(give(far, 0, { bow: 1 }), 'bow').length, 0, '4 squares is too far');
  const shot = shoot(s, t.find((g) => g.kind === 'plant'));
  assert.equal(shot.terrain[2 * 7 + 4], null);
  assert.equal(shot.players[0].inv.bow, 0);
  const m = { kind: 'grub', x: 3, y: 2, plan: { x: 2, y: 2 }, stun: 0, slow: 0 };
  let a = { ...give(board(), 0, { armor: 1 }), monsters: [m], thiefLevel: false, thief: null };
  a = { ...a, players: a.players.map((p, i) => (i === 0 ? { ...p, pos: { x: 2, y: 2 } } : p)) };
  a = critterRound(a);
  assert.equal(a.players[0].inv.armor, 0);
  assert.equal(a.players[0].stunned, false);
  assert.ok(a.events.some((e) => e.type === 'armorBreak'));
});
