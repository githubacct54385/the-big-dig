import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveTo, dig, step, RULES } from '../src/logic.js';
import { actionState, turnPrompt, itemPrompt, itemUsable, usableItems, grappleDirection, guides, ITEM_INFO, itemOrder, ITEM_ORDER } from '../src/ui.js';

const mk = (n = 2) => createGame({ seed: 11, players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, avatar: i })), levels: 5, stealCost: 0, hazards: false });
const give = (s, who, inv) => ({ ...s, players: s.players.map((p, i) => (i === who ? { ...p, inv: { ...p.inv, ...inv } } : p)) });

test('at the start you cannot dig (the start pad is already dug) and are told to move', () => {
  const s = mk();
  assert.equal(actionState(s).dig.enabled, false);
  assert.equal(actionState(s).steal.enabled, false);
  assert.match(turnPrompt(s).title, /Move/);
  assert.match(turnPrompt(s).sub, /2 steps left/);
});

test('after moving onto a fresh square the prompt says to dig', () => {
  const s = moveTo(mk(), 1, 2);
  assert.equal(actionState(s).dig.enabled, true);
  assert.match(turnPrompt(s).title, /Dig/);
  assert.match(turnPrompt(s).sub, /1 step left/);
});

test('steal prompt appears next to the key holder', () => {
  let s = mk();
  s = { ...s, holder: 1 };
  s = moveTo(s, 3, 2); // P1 is at (6,2): too far
  assert.equal(actionState(s).steal.enabled, false);
  assert.match(actionState(s).steal.why, /closer/i);
  s = { ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, pos: { x: 5, y: 1 } } : p)) };
  assert.equal(actionState(s).steal.enabled, true);
  assert.match(turnPrompt(s).title, /STEAL|steal/);
  assert.match(actionState({ ...s, protect: 1 }).steal.why, /protected/i);
});

test('item prompts name the key to press, only for items you can use', () => {
  let s = mk();
  assert.equal(itemPrompt(s), null);
  s = give(s, 0, { bomb: 1, boots: 1 });
  assert.deepEqual(usableItems(s), ['bomb', 'boots']);
  assert.match(itemPrompt(s, 0).text, /Press B/);
  assert.match(itemPrompt(s, 1).text, /Press S/);
  assert.equal(itemUsable(s, 'bomb', 1), false, 'only the active player can use items');
  assert.equal(itemUsable({ ...s, boosted: true }, 'boots'), false);
  for (const info of Object.values(ITEM_INFO).filter((i) => i.key)) assert.match(info.prompt, new RegExp(`Press ${info.key.toUpperCase()}\\b`));
});

test('hook with nowhere to go is not offered; aim by arrow key picks the farthest square or the key', () => {
  let s = give(mk(), 0, { grapple: 1 });
  assert.ok(itemUsable(s, 'grapple'));
  const right = grappleDirection(s, 1, 0);
  assert.deepEqual([right.x, right.y, right.mode], [5, 2, 'pull'], 'P1 stands on (6,2): hook stops at 5 squares anyway');
  assert.equal(grappleDirection(s, -1, 0), null, 'wall');
  // P1 holds the key 3 squares away in a line: that way means grab.
  s = { ...s, holder: 1, players: s.players.map((p, i) => (i === 1 ? { ...p, pos: { x: 3, y: 2 } } : p)) };
  assert.deepEqual(grappleDirection(s, 1, 0), { x: 3, y: 2, mode: 'grab' });
});

test('guides light up exactly the squares reachable within the steps left', () => {
  let s = mk();
  const g = guides(s);
  assert.ok(g.reach.every((r) => r.cost <= RULES.moveRange));
  s = step(s, 1, 0);
  assert.ok(guides(s).reach.every((r) => r.cost <= RULES.moveRange - 1));
  assert.equal(dig(s).active, 1);
});

test('the sword and the net only get card slots, prompts and keys when monsters are on', () => {
  const off = mk(), on = createGame({ seed: 11, players: [{ name: 'A' }, { name: 'B' }], levels: 5, stealCost: 0, hazards: false, critters: true });
  assert.deepEqual(itemOrder(off), ITEM_ORDER.slice(0, 5));
  assert.deepEqual(itemOrder(on), ITEM_ORDER);
  assert.equal(ITEM_INFO.sword.key, 'w');
  assert.equal(ITEM_INFO.net.key, 'e');
  const keyed = ITEM_ORDER.filter((k) => ITEM_INFO[k].key);
  assert.equal(new Set(keyed.map((k) => ITEM_INFO[k].key)).size, keyed.length, 'every power-up you press has its own key');
  assert.equal(itemUsable(give(on, 0, { sword: 1 }), 'sword'), false, 'nothing next to you to hit');
});

test('the steal button turns into "take the key back" while the thief runs off with it', () => {
  let s = createGame({ seed: 11, players: [{ name: 'A' }, { name: 'B' }], levels: 5, stealCost: 0, hazards: false, critters: true });
  s = { ...s, holder: null, thief: { x: 1, y: 1, plan: null, carrying: true, carried: 0, stun: 0, slow: 0 }, thiefUsed: true };
  assert.equal(actionState(s).steal.enabled, true);
  assert.match(turnPrompt(s).title, /thief/i);
  const far = { ...s, thief: { ...s.thief, x: 6, y: 4 } };
  assert.equal(actionState(far).steal.enabled, false);
  assert.match(actionState(far).steal.why, /Chase/);
});
