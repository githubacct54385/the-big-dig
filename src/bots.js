// Two simple bots used for fairness playtests. They only use information a human could see:
// revealed tiles and the metal detector hint (never hidden tile contents).
import { digAt, setCursor, useItem, legalDigs, canStealNow, visibleKind, dig } from './logic.js';

const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function randomTurn(s, rng) {
  let cur = s;
  const me = cur.active;
  // Sometimes use a power-up first.
  for (const item of ['bomb', 'detector']) {
    if (cur.players[me].inv[item] > 0 && rng.next() < 0.3) {
      const x = rng.int(cur.cols), y = rng.int(cur.rows);
      cur = useItem(setCursor(cur, x, y), item);
      if (cur.active !== me || cur.phase !== 'playing') return cur;
    }
  }
  const options = legalDigs(cur);
  const o = rng.pick(options);
  return digAt(cur, o.x, o.y);
}

function greedyTurn(s, rng) {
  let cur = s;
  const me = cur.active;
  const find = (pred) => {
    const out = [];
    for (let y = 0; y < cur.rows; y++) for (let x = 0; x < cur.cols; x++) {
      if (pred(visibleKind(cur.tiles[y * cur.cols + x]), x, y)) out.push({ x, y });
    }
    return out;
  };
  const lockedKnown = find((k) => k === 'lockedChest');

  // 1. Open the locked chest if we hold the key.
  if (cur.holder === me && lockedKnown.length) return digAt(cur, lockedKnown[0].x, lockedKnown[0].y);
  // 2. Open a plain chest we can see.
  const plain = find((k) => k === 'chest');
  if (plain.length) return digAt(cur, plain[0].x, plain[0].y);
  // 3. Grab a key we can see.
  const key = find((k) => k === 'key');
  if (key.length && cur.holder !== me) return digAt(cur, key[0].x, key[0].y);
  // 4. Steal when it is worth it.
  if (canStealNow(cur, me)) {
    const worth = lockedKnown.length > 0 || (cur.cfg.stealCost === 0 && rng.next() < 0.5);
    if (worth) {
      const p = cur.players[cur.holder].pos;
      return digAt(cur, p.x, p.y);
    }
  }
  const hidden = find((k) => k === 'hidden').filter((p) => legalDigs(cur).some((o) => !o.steal && o.x === p.x && o.y === p.y));
  // 5. Bomb the row with the most hidden tiles.
  if (cur.players[me].inv.bomb > 0 && hidden.length > 0) {
    const rows = new Array(cur.rows).fill(0);
    for (const h of hidden) rows[h.y] += 1;
    const best = rows.indexOf(Math.max(...rows));
    if (rows[best] >= 3) {
      cur = useItem(setCursor(cur, 0, best), 'bomb');
      if (cur.active !== me || cur.phase !== 'playing') return cur;
      return greedyTurn(cur, rng);
    }
  }
  const opts = legalDigs(cur).filter((o) => !o.steal);
  if (opts.length === 0) { const o = legalDigs(cur)[0]; return digAt(cur, o.x, o.y); }
  // 6. Metal detector: probe a random tile and dig near the answer.
  let pool = opts;
  if (cur.players[me].inv.detector > 0 && hidden.length > 0) {
    const probe = rng.pick(hidden);
    cur = useItem(setCursor(cur, probe.x, probe.y), 'detector');
    const lvl = cur.hint.level;
    const near = opts.filter((o) => {
      const d = dist(o, probe);
      return lvl === 'hot' ? d <= 2 : lvl === 'warm' ? d > 2 && d <= 4 : d > 4;
    });
    if (near.length) pool = near;
  }
  const o = rng.pick(pool);
  return digAt(cur, o.x, o.y);
}

export const BOTS = { random: randomTurn, greedy: greedyTurn };

export function botTurn(s, kind, rng) {
  return BOTS[kind](s, rng);
}
