// Pure game logic. Every function takes a state and returns a NEW state; nothing here
// touches the DOM, the canvas, audio, the clock or Math.random.
import { makeRng, mixSeed } from './rng.js';
import { buildLadder, IMPOSSIBLE_MODS } from './biomes.js';

export const RULES = {
  cols: 7,
  rows: 5,
  coinValue: 1,
  gemValue: 5,
  lockedChestValue: 12,
  plainChestValue: 4,
  stealProtectTurns: 2,
  // Weights for the tiles that are not the key or a chest.
  weights: { sand: 0.5, coin: 0.3, gem: 0.08, detector: 0.06, bomb: 0.06 },
  // Safety net: a level that goes this many turns is reported as stuck by the simulator.
  turnCap: 400,
};

export const STEAL_COSTS = [0, 2];
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const ITEMS = ['detector', 'bomb'];

const idx = (s, x, y) => y * s.cols + x;

function freshStats() {
  return { coins: 0, gems: 0, digs: 0, steals: 0, keys: 0, powerups: 0, chests: 0 };
}

export function generateLevel(seed, levelIndex, biome) {
  const rng = makeRng(mixSeed(seed, levelIndex + 1, 0x1e7e1));
  const { cols, rows, weights } = RULES;
  const n = cols * rows;
  const order = rng.shuffle([...Array(n).keys()]);
  const tiles = new Array(n);
  const mk = (kind, extra) => ({ kind, dug: false, revealed: false, ...extra });
  tiles[order[0]] = mk('key');
  tiles[order[1]] = mk('chest', { locked: true, value: RULES.lockedChestValue });
  tiles[order[2]] = mk('chest', { locked: false, value: RULES.plainChestValue });
  const kinds = Object.keys(weights);
  const total = kinds.reduce((a, k) => a + weights[k], 0);
  for (let i = 3; i < n; i++) {
    let r = rng.next() * total;
    let kind = kinds[kinds.length - 1];
    for (const k of kinds) {
      r -= weights[k];
      if (r < 0) { kind = k; break; }
    }
    tiles[order[i]] = mk(kind);
  }
  const mod = biome === 'impossible' ? rng.pick(IMPOSSIBLE_MODS) : null;
  return { tiles, mod };
}

export function createGame({ seed, players, levels, stealCost }) {
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new RangeError('2 to 4 players');
  if (!STEAL_COSTS.includes(stealCost)) throw new RangeError('stealCost must be 0 or 2');
  const ladder = buildLadder(seed, levels);
  const { tiles, mod } = generateLevel(seed, 0, ladder[0]);
  return {
    seed,
    cols: RULES.cols,
    rows: RULES.rows,
    cfg: { levels, stealCost, playerCount: players.length },
    ladder,
    levelIndex: 0,
    phase: 'playing', // playing | levelEnd | gameOver
    tiles,
    mod,
    players: players.map((p, i) => ({
      name: p.name || `Player ${i + 1}`,
      avatar: p.avatar ?? i,
      money: 0,
      pos: null,
      inv: { detector: 0, bomb: 0 },
      stats: freshStats(),
    })),
    active: 0,
    cursor: { x: Math.floor(RULES.cols / 2), y: Math.floor(RULES.rows / 2) },
    holder: null,
    protect: 0,
    turn: 1, // turn number within this level
    totalTurns: 0,
    hint: null,
    levelResult: null,
    events: [],
    lastBlocked: null,
  };
}

// ---------- helpers ----------

function setPlayer(s, i, fn) {
  const players = s.players.slice();
  const p = { ...players[i], inv: { ...players[i].inv }, stats: { ...players[i].stats } };
  fn(p);
  players[i] = p;
  return players;
}

function setTile(s, i, patch) {
  const tiles = s.tiles.slice();
  tiles[i] = { ...tiles[i], ...patch };
  return tiles;
}

// Can the active player dig this tile right now?
export function canDigTile(s, x, y, who = s.active) {
  if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) return false;
  const t = s.tiles[idx(s, x, y)];
  if (t.dug) return false;
  if (t.kind === 'chest' && t.locked && t.revealed && s.holder !== who) return false;
  return true;
}

export function canStealNow(s, who = s.active) {
  return s.holder !== null && s.holder !== who &&
    s.protect === 0 && s.players[who].money >= s.cfg.stealCost && s.players[s.holder].pos !== null;
}

export function legalDigs(s, who = s.active) {
  const out = [];
  for (let y = 0; y < s.rows; y++) {
    for (let x = 0; x < s.cols; x++) if (canDigTile(s, x, y, who)) out.push({ x, y });
  }
  if (canStealNow(s, who)) {
    const { x, y } = s.players[s.holder].pos;
    out.push({ x, y, steal: true });
  }
  return out;
}

function nextPlayer(s, from) {
  return (from + 1) % s.players.length;
}

// End the active player's turn. Handles protection countdown, hint clearing and skipping a
// player who has nothing legal to do.
function endTurn(s, stoleThisTurn) {
  let protect = s.protect;
  if (!stoleThisTurn && protect > 0) protect -= 1;
  let next = {
    ...s,
    protect,
    hint: null,
    turn: s.turn + 1,
    totalTurns: s.totalTurns + 1,
    active: nextPlayer(s, s.active),
  };
  return settleTurn(next);
}

// Put the cursor on the new active player's shovel and skip players who are stuck.
function settleTurn(s) {
  let cur = s;
  for (let guard = 0; guard < cur.players.length; guard++) {
    const pos = cur.players[cur.active].pos;
    cur = { ...cur, cursor: pos ? { ...pos } : cur.cursor };
    if (legalDigs(cur).length > 0) {
      return { ...cur, events: [...cur.events, { type: 'turn', player: cur.active }] };
    }
    cur = { ...cur, active: nextPlayer(cur, cur.active), turn: cur.turn + 1, hint: null,
      events: [...cur.events, { type: 'skip', player: cur.active }] };
  }
  return cur;
}

function blocked(s, reason) {
  return { ...s, events: [{ type: 'blocked', reason, player: s.active }], lastBlocked: reason };
}

function fresh(s) {
  return { ...s, events: [], lastBlocked: null };
}

// ---------- actions ----------

export function move(s, dx, dy) {
  if (s.phase !== 'playing') return s;
  const x = Math.max(0, Math.min(s.cols - 1, s.cursor.x + dx));
  const y = Math.max(0, Math.min(s.rows - 1, s.cursor.y + dy));
  return { ...fresh(s), cursor: { x, y } };
}

export function setCursor(s, x, y) {
  if (s.phase !== 'playing') return s;
  return { ...fresh(s), cursor: { x: Math.max(0, Math.min(s.cols - 1, x)), y: Math.max(0, Math.min(s.rows - 1, y)) } };
}

// Apply what a dug tile holds to player i (not chests; those end the level).
function collect(s, i, tile) {
  const ev = [];
  const players = setPlayer(s, i, (p) => {
    if (tile.kind === 'coin') { p.money += RULES.coinValue; p.stats.coins += 1; ev.push({ type: 'coin', player: i, amount: RULES.coinValue }); }
    else if (tile.kind === 'gem') { p.money += RULES.gemValue; p.stats.gems += 1; ev.push({ type: 'gem', player: i, amount: RULES.gemValue }); }
    else if (tile.kind === 'detector' || tile.kind === 'bomb') { p.inv[tile.kind] += 1; ev.push({ type: 'powerup', player: i, item: tile.kind }); }
  });
  return { players, ev };
}

// Dig at the cursor (or at a given tile). Ends the turn when something is dug or stolen.
export function dig(s, pos) {
  if (s.phase !== 'playing') return s;
  const base = pos ? { ...s, cursor: { x: pos.x, y: pos.y } } : s;
  const { x, y } = base.cursor;
  const me = base.active;
  const i = idx(base, x, y);
  if (x < 0 || y < 0 || x >= base.cols || y >= base.rows) return blocked(s, 'off-board');
  const t = base.tiles[i];

  // Landing on the key holder's square: try to steal.
  if (t.dug) {
    const h = base.holder;
    if (h !== null && h !== me && base.players[h].pos && base.players[h].pos.x === x && base.players[h].pos.y === y) {
      if (base.protect > 0) return blocked(base, 'protected');
      if (base.players[me].money < base.cfg.stealCost) return blocked(base, 'too-poor');
      const cost = base.cfg.stealCost;
      const wasProtect = base.protect;
      const players = setPlayer(base, me, (p) => { p.money -= cost; p.stats.steals += 1; p.pos = { x, y }; });
      const ns = {
        ...fresh(base), players, holder: me, protect: RULES.stealProtectTurns,
        events: [{ type: 'steal', from: h, to: me, cost, protectBefore: wasProtect }],
      };
      return endTurn(ns, true);
    }
    return blocked(base, 'already-dug');
  }

  if (t.kind === 'chest' && t.locked && t.revealed && base.holder !== me) return blocked(base, 'locked');

  let ns = { ...fresh(base) };
  let players = setPlayer(ns, me, (p) => { p.stats.digs += 1; p.pos = { x, y }; });
  ns.players = players;

  if (t.kind === 'chest') {
    if (t.locked && base.holder !== me) {
      // Found a locked chest without the key: it is revealed, the dig is spent.
      ns.tiles = setTile(ns, i, { revealed: true });
      ns.events = [{ type: 'locked', player: me, x, y }];
      return endTurn(ns, false);
    }
    // Open the chest: the level ends.
    ns.tiles = setTile(ns, i, { dug: true, revealed: true });
    ns.players = setPlayer(ns, me, (p) => { p.money += t.value; p.stats.chests += 1; p.pos = { x, y }; });
    ns.phase = 'levelEnd';
    ns.hint = null;
    ns.levelResult = { opener: me, value: t.value, locked: t.locked, level: base.levelIndex };
    ns.events = [{ type: 'chest', player: me, value: t.value, locked: t.locked, x, y }];
    ns.totalTurns += 1;
    return ns;
  }

  ns.tiles = setTile(ns, i, { dug: true, revealed: true });
  if (t.kind === 'key') {
    ns.players = setPlayer(ns, me, (p) => { p.stats.keys += 1; });
    ns.holder = me;
    ns.protect = 0;
    ns.events = [{ type: 'key', player: me, x, y }];
  } else if (t.kind === 'sand') {
    ns.events = [{ type: 'sand', player: me, x, y }];
  } else {
    const { players: pl, ev } = collect(ns, me, t);
    ns.players = pl;
    ns.events = ev.map((e) => ({ ...e, x, y }));
  }
  ns.events = [{ type: 'dig', player: me, x, y }, ...ns.events];
  return endTurn(ns, false);
}

export function digAt(s, x, y) {
  return dig(s, { x, y });
}

const HOT = 2;
const WARM = 4;

// Distance from (x, y) to the nearest hidden treasure (key or chest).
export function nearestTreasureDistance(s, x, y) {
  let best = Infinity;
  for (let ty = 0; ty < s.rows; ty++) {
    for (let tx = 0; tx < s.cols; tx++) {
      const t = s.tiles[idx(s, tx, ty)];
      if (t.dug || t.revealed) continue;
      if (t.kind !== 'key' && t.kind !== 'chest') continue;
      best = Math.min(best, Math.abs(tx - x) + Math.abs(ty - y));
    }
  }
  return best;
}

export function useItem(s, item) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (!ITEMS.includes(item) || s.players[me].inv[item] < 1) return blocked(s, 'no-item');
  let ns = { ...fresh(s) };
  ns.players = setPlayer(ns, me, (p) => { p.inv[item] -= 1; p.stats.powerups += 1; });
  if (item === 'detector') {
    const d = nearestTreasureDistance(s, s.cursor.x, s.cursor.y);
    const level = d <= HOT ? 'hot' : d <= WARM ? 'warm' : 'cold';
    ns.hint = { level, x: s.cursor.x, y: s.cursor.y };
    ns.events = [{ type: 'detector', player: me, level }];
    return ns;
  }
  // Bomb: clears the whole row. Sand, coins, gems and power-ups are collected. The key and
  // chests are only revealed (they still have to be dug up).
  const y = s.cursor.y;
  let tiles = ns.tiles.slice();
  const events = [{ type: 'bomb', player: me, y }];
  for (let x = 0; x < s.cols; x++) {
    const i = idx(s, x, y);
    const t = tiles[i];
    if (t.dug) continue;
    if (t.kind === 'key' || t.kind === 'chest') {
      tiles[i] = { ...t, revealed: true };
    } else {
      tiles[i] = { ...t, dug: true, revealed: true };
      if (t.kind !== 'sand') {
        const { players, ev } = collect(ns, me, t);
        ns.players = players;
        events.push(...ev.map((e) => ({ ...e, x, y })));
      }
    }
  }
  ns.tiles = tiles;
  ns.events = events;
  // If the bomb left nothing legal to dig, the turn passes on its own.
  if (legalDigs(ns).length === 0) return endTurn(ns, false);
  return ns;
}

// Move on after a level ends: drop to the next level, or finish the game.
export function advance(s) {
  if (s.phase !== 'levelEnd') return s;
  const nextIndex = s.levelIndex + 1;
  if (nextIndex >= s.cfg.levels) {
    return { ...s, phase: 'gameOver', events: [{ type: 'gameOver' }] };
  }
  const biome = s.ladder[nextIndex];
  const { tiles, mod } = generateLevel(s.seed, nextIndex, biome);
  const opener = s.levelResult.opener;
  const next = {
    ...s,
    levelIndex: nextIndex,
    phase: 'playing',
    tiles,
    mod,
    players: s.players.map((p) => ({ ...p, pos: null })),
    active: nextPlayer(s, opener),
    holder: null,
    protect: 0,
    turn: 1,
    hint: null,
    levelResult: null,
    events: [{ type: 'level', index: nextIndex, biome }],
    lastBlocked: null,
    cursor: { x: Math.floor(s.cols / 2), y: Math.floor(s.rows / 2) },
  };
  return settleTurn(next);
}

// ---------- read-only views ----------

// Places by total money; ties share a place (1, 1, 3, ...).
export function standings(s) {
  return s.players
    .map((p, i) => ({ index: i, money: p.money, place: 1 + s.players.filter((q) => q.money > p.money).length }))
    .sort((a, b) => a.place - b.place || a.index - b.index);
}

export function placeOf(s, i) {
  return 1 + s.players.filter((q) => q.money > s.players[i].money).length;
}

export function winners(s) {
  return standings(s).filter((r) => r.place === 1).map((r) => r.index);
}

// What a player is allowed to know about a tile.
export function visibleKind(t) {
  if (t.dug) return 'dug';
  if (t.revealed) return t.kind === 'chest' ? (t.locked ? 'lockedChest' : 'chest') : t.kind;
  return 'hidden';
}
