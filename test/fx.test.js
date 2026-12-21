import test from 'node:test';
import assert from 'node:assert/strict';
import { digOutcome, digTiming, foundMessage, stepCounter, easeInOut, descentText, descentTiming } from '../src/fx.js';
import { createGame, dig, moveTo, advance, digSquares } from '../src/logic.js';

const players = [{ name: 'Mia', avatar: 0 }, { name: 'Sam', avatar: 1 }];

test('every dig in a real game has an outcome and a message', () => {
  let s = createGame({ seed: 7, players, levels: 4, stealCost: 0 });
  let seen = 0;
  for (let guard = 0; guard < 200 && s.phase === 'playing'; guard++) {
    const open = digSquares(s);
    if (!open.length) break;
    const o = open[guard % open.length];
    const next = dig(moveTo(s, o.x, o.y));
    if (next.events.length) {
      const o = digOutcome(next.events);
      if (o) {
        seen += 1;
        const m = foundMessage(o, 'Mia');
        assert.ok(m && m.title && m.sub, `message for ${o.type}`);
        assert.ok(digTiming(o.type).suspense > 0);
      }
    }
    s = next;
  }
  assert.ok(seen > 3);
});

test('non-dig events have no dig outcome', () => {
  assert.equal(digOutcome([{ type: 'bomb', player: 0, y: 1 }, { type: 'coin', player: 0, amount: 1, x: 1, y: 1 }]), null);
  assert.equal(digOutcome([{ type: 'steal', from: 0, to: 1, cost: 0 }]), null);
  assert.equal(digOutcome([]), null);
});

test('messages say what was found', () => {
  assert.equal(foundMessage({ type: 'coin', amount: 1 }, 'Mia').title, 'You found a coin!');
  assert.equal(foundMessage({ type: 'coin', amount: 5 }, 'Mia').title, 'You found 5 coins!');
  assert.match(foundMessage({ type: 'gem', amount: 5 }, 'Mia').sub, /\+5/);
  assert.equal(foundMessage({ type: 'sand' }, 'Mia').title, 'Just sand!');
  assert.match(foundMessage({ type: 'powerup', item: 'bomb' }, 'Mia').title, /bomb/);
  assert.match(foundMessage({ type: 'powerup', item: 'detector' }, 'Mia').title, /detector/);
  assert.match(foundMessage({ type: 'powerup', item: 'boots' }, 'Mia').sub, /Press S/);
  assert.match(foundMessage({ type: 'powerup', item: 'grapple' }, 'Mia').sub, /Press G/);
  assert.match(foundMessage({ type: 'chest', value: 12 }, 'Mia').title, /12 coins/);
});

test('big finds get more suspense than sand, and reduced motion is short', () => {
  assert.ok(digTiming('chest').suspense > digTiming('coin').suspense);
  assert.ok(digTiming('coin').suspense > digTiming('sand').suspense);
  assert.ok(digTiming('chest', 0).suspense < 0.5);
  assert.ok(descentTiming(0) < descentTiming(1));
});

test('counter ticks up and lands exactly on the target', () => {
  let n = 0;
  for (let i = 0; i < 100 && n !== 12; i++) { const m = stepCounter(n, 12, 0.016); assert.ok(m > n && m <= 12); n = m; }
  assert.equal(n, 12);
  assert.equal(stepCounter(5, 5, 0.1), 5);
});

test('easing and descent text', () => {
  assert.equal(easeInOut(0), 0); assert.equal(easeInOut(1), 1); assert.equal(easeInOut(-3), 0);
  assert.equal(descentText(2, 5, 'Stone Caverns').depth, '20 meters down');
  assert.equal(descentText(4, 5, 'X').title, 'THE FINAL LEVEL!');
});

test('advance still works as before (animations never change game rules)', () => {
  let s = createGame({ seed: 3, players, levels: 4, stealCost: 0 });
  s = { ...s, phase: 'levelEnd', levelResult: { opener: 0, value: 4, locked: false, level: 0 } };
  assert.equal(advance(s).events[0].type, 'level');
});
