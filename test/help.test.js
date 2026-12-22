import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGES, PAGE_INDEX, TIPS } from '../src/help.js';
import { ITEMS, RULES } from '../src/logic.js';

const allLines = PAGES.flatMap((p) => p.rows.flatMap((r) => r.lines));
const allText = PAGES.flatMap((p) => p.rows.flatMap((r) => [r.head, ...r.lines])).join(' ');

test('every page has a title, a diagram and rows with a picture, a heading and short lines', () => {
  assert.ok(PAGES.length >= 6);
  for (const p of PAGES) {
    assert.ok(p.title && p.diagram, p.id);
    assert.ok(p.rows.length >= 1 && p.rows.length <= 4, `${p.id} has room for 4 rows`);
    for (const r of p.rows) {
      assert.ok(r.icon || r.badge || r.terrain, `${p.id}: ${r.head} needs a picture`);
      assert.ok(r.head && r.lines.length >= 1 && r.lines.length <= 4);
    }
  }
  assert.equal(new Set(PAGES.map((p) => p.id)).size, PAGES.length);
});

test('lines are short enough for large text', () => {
  for (const l of allLines) assert.ok(l.length <= 40, `too long: ${l}`);
  for (const t of Object.values(TIPS)) for (const l of t.lines) assert.ok(l.length <= 36, `tip too long: ${l}`);
});

test('every power-up, hazard, chest and the key are explained, and every power-up has a first-time tip', () => {
  for (const item of ITEMS) {
    assert.ok(PAGES.some((p) => p.rows.some((r) => r.icon === item)), `${item} is on a help page`);
    assert.ok(TIPS[item] && PAGE_INDEX[TIPS[item].page] !== undefined, `${item} has a tip that links to a page`);
  }
  for (const k of ['key', 'chest', 'lockedChest', 'coin', 'gem']) assert.ok(PAGES.some((p) => p.rows.some((r) => r.icon === k)), k);
  for (const t of ['rock', 'mud', 'hole']) assert.ok(PAGES.some((p) => p.rows.some((r) => r.terrain === t)), t);
});

test('the help quotes the real rules', () => {
  assert.match(allText, new RegExp(`${RULES.grappleSelf} squares`));
  assert.match(allText, new RegExp(`${RULES.grappleGrab} squares`));
  assert.match(allText, new RegExp(`${RULES.lockedChestValue} points`));
  assert.match(allText, new RegExp(`${RULES.moveRange + RULES.bootsBonus} in all`));
});

test('the monster pages and tips are there, and quote the real critter rules', () => {
  for (const id of ['swordnet', 'plants', 'thief', 'monsters']) assert.ok(PAGE_INDEX[id] !== undefined, id);
  for (const k of ['plant', 'thief', 'monster', 'guardian']) assert.ok(TIPS[k] && PAGE_INDEX[TIPS[k].page] !== undefined && TIPS[k].icon && TIPS[k].title, k);
  for (const k of ['plant', 'thief', 'grub', 'swiper', 'guardian', 'sword', 'net']) assert.ok(PAGES.some((p) => p.rows.some((r) => r.icon === k)), `${k} has a help row`);
  assert.match(allText, new RegExp(`${RULES.critters.guardianHits} times`));
  assert.match(allText, new RegExp(`${RULES.critters.thiefHold} rounds`));
  assert.match(allText, new RegExp(`${RULES.critters.netSlow} rounds`));
});
