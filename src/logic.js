// Pure game logic. Every function takes a state and returns a NEW state; nothing here
// touches the DOM, the canvas, audio, the clock or Math.random.
//
// A turn has two parts: MOVE (up to `moveRange` steps, split over as many moves as you like),
// then one finishing action: DIG where you stand, STEAL the key (end within 1 square of the
// holder), or PASS. Power-ups (detector, bomb, boots, grappling hook) are free actions.
import { makeRng, mixSeed } from './rng.js';
import { buildLadder, IMPOSSIBLE_MODS } from './biomes.js';

export const RULES = {
  // Board size by number of players (cols x rows). More players need more room to run.
  boards: { 2: [7, 5], 3: [7, 5], 4: [9, 6] },
  moveRange: 2, // steps per turn (orthogonal; a diagonal costs 2)
  bootsBonus: 2, // extra steps for one turn
  grappleSelf: 5, // pull yourself up to this many squares in a straight line
  grappleGrab: 3, // or grab the key from a holder up to this far away in a straight line
  stealRange: 1, // touch steal: end your move within this many squares (diagonals count)
  coinValue: 1,
  gemValue: 5,
  lockedChestValue: 12,
  plainChestValue: 4,
  stealProtectTurns: 2, // the new holder's own next 2 turns
  // Weights for the tiles that are not the key or a chest.
  weights: { sand: 0.42, coin: 0.3, gem: 0.08, detector: 0.06, bomb: 0.06, boots: 0.04, grapple: 0.04 },
  // Safety net: a level that goes this many turns is reported as stuck by the simulator.
  turnCap: 400,
};

export const STEAL_COSTS = [0, 2];
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const ITEMS = ['detector', 'bomb', 'boots', 'grapple'];
const INV0 = () => ({ detector: 0, bomb: 0, boots: 0, grapple: 0 });

const idx = (s, x, y) => y * s.cols + x;
const inBounds = (s, x, y) => x >= 0 && y >= 0 && x < s.cols && y < s.rows;
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function freshStats() {
  return { coins: 0, gems: 0, digs: 0, steals: 0, keys: 0, powerups: 0, chests: 0, steps: 0, boots: 0, hooks: 0 };
}

export function boardSize(playerCount) {
  const [cols, rows] = RULES.boards[playerCount] ?? RULES.boards[2];
  return { cols, rows };
}

// Players start spread out, on pre-dug "start pads" (plain holes with nothing in them).
export function startPositions(cols, rows, n) {
  const mx = Math.floor((cols - 1) / 2), my = Math.floor((rows - 1) / 2);
  if (n === 2) return [{ x: 0, y: my }, { x: cols - 1, y: my }];
  if (n === 3) return [{ x: 0, y: 0 }, { x: cols - 1, y: 0 }, { x: mx, y: rows - 1 }];
  return [{ x: 0, y: 0 }, { x: cols - 1, y: rows - 1 }, { x: cols - 1, y: 0 }, { x: 0, y: rows - 1 }];
}

export function generateLevel(seed, levelIndex, biome, playerCount = 2) {
  const rng = makeRng(mixSeed(seed, levelIndex + 1, 0x1e7e1));
  const { cols, rows } = boardSize(playerCount);
  const { weights } = RULES;
  const n = cols * rows;
  const starts = new Set(startPositions(cols, rows, playerCount).map((p) => p.y * cols + p.x));
  const order = rng.shuffle([...Array(n).keys()].filter((i) => !starts.has(i)));
  const tiles = new Array(n);
  const mk = (kind, extra) => ({ kind, dug: false, revealed: false, ...extra });
  for (const i of starts) tiles[i] = { kind: 'sand', dug: true, revealed: true };
  tiles[order[0]] = mk('key');
  tiles[order[1]] = mk('chest', { locked: true, value: RULES.lockedChestValue });
  tiles[order[2]] = mk('chest', { locked: false, value: RULES.plainChestValue });
  const kinds = Object.keys(weights);
  const total = kinds.reduce((a, k) => a + weights[k], 0);
  for (let i = 3; i < order.length; i++) {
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
  const { cols, rows } = boardSize(players.length);
  const { tiles, mod } = generateLevel(seed, 0, ladder[0], players.length);
  const starts = startPositions(cols, rows, players.length);
  return {
    seed,
    cols,
    rows,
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
      pos: { ...starts[i] },
      inv: INV0(),
      stats: freshStats(),
    })),
    active: 0,
    steps: RULES.moveRange, // steps the active player still has this turn
    boosted: false, // boots used this turn
    moved: false, // has the active player moved (or been pulled) this turn? Opening a chest needs a still turn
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

// Where the active player is standing (used for the detector, bomb and the "dim" level).
export const focus = (s) => s.players[s.active].pos;

// Who stands on this square (other than `who`)? Returns a player index or -1.
export function occupant(s, x, y, who = s.active) {
  return s.players.findIndex((p, i) => i !== who && p.pos && p.pos.x === x && p.pos.y === y);
}

// Can this player dig this tile (ignoring where they are standing)?
export function canDigTile(s, x, y, who = s.active) {
  if (!inBounds(s, x, y)) return false;
  const t = s.tiles[idx(s, x, y)];
  if (t.dug) return false;
  if (t.kind === 'chest' && t.locked && t.revealed && s.holder !== who) return false;
  return true;
}

// A revealed locked chest can only be opened by its key holder, and only after a turn spent
// standing still on it: arrive on one turn, open it on a later turn. That gives rivals a reply.
function chestNeedsRest(s, x, y, who) {
  const t = s.tiles[idx(s, x, y)];
  return t.kind === 'chest' && t.locked && t.revealed && s.holder === who && who === s.active && s.moved;
}

export function canDigHere(s, who = s.active) {
  const p = s.players[who].pos;
  return !!p && canDigTile(s, p.x, p.y, who) && occupant(s, p.x, p.y, who) === -1 && !chestNeedsRest(s, p.x, p.y, who);
}

// Every square the active player can walk to now (cost = steps used), with how many steps
// each costs. You can walk THROUGH other players but not stop on them. Includes your own
// square at cost 0.
// With `{ boots: true }` (and boots in the bag, not yet worn this turn) squares that only the
// boots can reach are included too, flagged `boots: true`. Nothing is spent by asking.
export function canUseBoots(s, who = s.active) {
  return who === s.active && s.phase === 'playing' && s.players[who].inv.boots > 0 && !s.boosted;
}

export function reachable(s, who = s.active, opts = {}) {
  const out = [];
  const me = s.players[who].pos;
  if (!me) return out;
  const base = who === s.active ? s.steps : RULES.moveRange;
  const extra = opts.boots && canUseBoots(s, who) ? RULES.bootsBonus : 0;
  const budget = base + extra;
  for (let y = 0; y < s.rows; y++) {
    for (let x = 0; x < s.cols; x++) {
      const cost = manhattan(me, { x, y });
      if (cost > budget) continue;
      if (cost > 0 && occupant(s, x, y, who) !== -1) continue;
      out.push(cost > base ? { x, y, cost, boots: true } : { x, y, cost });
    }
  }
  return out;
}

// A walking route: along the row, then along the column. Walks through players.
export function pathTo(from, to) {
  const path = [];
  let { x, y } = from;
  while (x !== to.x) { x += Math.sign(to.x - x); path.push({ x, y }); }
  while (y !== to.y) { y += Math.sign(to.y - y); path.push({ x, y }); }
  return path;
}

// Could `who` steal the key by touch from the square `from` (default: where they stand)?
export function canStealFrom(s, who = s.active, from = s.players[who].pos) {
  if (s.holder === null || s.holder === who || s.protect > 0) return false;
  if (s.players[who].money < s.cfg.stealCost) return false;
  const h = s.players[s.holder].pos;
  return !!h && !!from && chebyshev(from, h) <= RULES.stealRange;
}

// Squares the active player can walk to and steal from (empty if stealing is not possible).
export function stealSpots(s, who = s.active) {
  if (s.holder === null || s.holder === who || s.protect > 0 || s.players[who].money < s.cfg.stealCost) return [];
  return reachable(s, who).filter((r) => canStealFrom(s, who, r));
}

// Squares the active player can dig after walking there (not counting steals).
export function digSquares(s, who = s.active) {
  const me = s.players[who].pos;
  return reachable(s, who).filter((r) => {
    if (!canDigTile(s, r.x, r.y, who)) return false;
    // The key holder cannot walk onto a found chest and open it the same turn.
    const t = s.tiles[idx(s, r.x, r.y)];
    if (t.kind === 'chest' && t.locked && t.revealed && s.holder === who && !(r.x === me.x && r.y === me.y)) return false;
    return true;
  });
}

// Hook targets: straight-line squares for the pull, and the holder if grabbing is possible.
export function grappleTargets(s, who = s.active) {
  const me = s.players[who].pos;
  const pulls = [], grab = [];
  if (!me) return { pulls, grab };
  for (let y = 0; y < s.rows; y++) {
    for (let x = 0; x < s.cols; x++) {
      if ((x !== me.x && y !== me.y) || (x === me.x && y === me.y)) continue;
      const d = manhattan(me, { x, y });
      if (d <= RULES.grappleSelf && occupant(s, x, y, who) === -1) pulls.push({ x, y, cost: d });
    }
  }
  if (s.holder !== null && s.holder !== who && s.protect === 0 && s.players[who].money >= s.cfg.stealCost) {
    const h = s.players[s.holder].pos;
    if (h && (h.x === me.x || h.y === me.y) && manhattan(me, h) <= RULES.grappleGrab) grab.push({ x: h.x, y: h.y });
  }
  return { pulls, grab };
}

function nextPlayer(s, from) {
  return (from + 1) % s.players.length;
}

// Does this player have any reason to take a turn? (Something to dig somewhere, or a key to chase.)
function hasPurpose(s, who) {
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (canDigTile(s, x, y, who)) return true;
  return s.holder !== null && s.holder !== who && s.protect === 0 && s.players[who].money >= s.cfg.stealCost;
}

// End the active player's turn. Handles protection countdown, hint clearing and skipping a
// player who has nothing to do.
function endTurn(s, stoleThisTurn) {
  let protect = s.protect;
  // Protection counts the HOLDER'S OWN turns (not everybody's), so a thief always gets a walk
  // to the chest plus a dig turn before the key can be taken back, however many players there are.
  if (!stoleThisTurn && protect > 0 && s.active === s.holder) protect -= 1;
  const next = {
    ...s,
    protect,
    hint: null,
    turn: s.turn + 1,
    totalTurns: s.totalTurns + 1,
    active: nextPlayer(s, s.active),
  };
  return settleTurn(next);
}

// Give the new active player a fresh move budget, and skip players who have nothing to do.
function settleTurn(s) {
  let cur = s;
  for (let guard = 0; guard < cur.players.length; guard++) {
    cur = { ...cur, steps: RULES.moveRange, boosted: false, moved: false };
    if (hasPurpose(cur, cur.active)) {
      return { ...cur, events: [...cur.events, { type: 'turn', player: cur.active }] };
    }
    cur = { ...cur, active: nextPlayer(cur, cur.active), turn: cur.turn + 1, hint: null,
      events: [...cur.events, { type: 'skip', player: cur.active }] };
  }
  return cur;
}

// After a move or a power-up: if the player has no way left to act, the turn passes by itself.
function maybeAutoEnd(s) {
  if (s.phase !== 'playing') return s;
  const me = s.players[s.active];
  if (canDigHere(s) || canStealFrom(s)) return s;
  if (s.steps > 0) return s;
  if (me.inv.boots > 0 && !s.boosted) return s;
  if (me.inv.grapple > 0 || me.inv.bomb > 0) return s; // the player may still want these
  return endTurn({ ...s, events: [...s.events, { type: 'pass', player: s.active, auto: true }] }, false);
}

function blocked(s, reason) {
  return { ...s, events: [{ type: 'blocked', reason, player: s.active }], lastBlocked: reason };
}

function fresh(s) {
  return { ...s, events: [], lastBlocked: null };
}

// ---------- actions ----------

// Walk to (x, y). Costs the distance in steps (a diagonal costs 2). Can pass through players.
// Pass `{ boots: true }` to wear your boots for a move that is too far without them.
export function moveTo(s, x, y, opts = {}) {
  if (s.phase !== 'playing') return s;
  if (!inBounds(s, x, y)) return blocked(s, 'off-board');
  const me = s.players[s.active];
  const from = me.pos;
  const cost = manhattan(from, { x, y });
  if (cost === 0) return fresh(s);
  if (occupant(s, x, y) !== -1) return blocked(s, 'occupied');
  let steps = s.steps;
  let wearing = false;
  if (cost > steps) {
    if (!(opts.boots && canUseBoots(s) && cost <= steps + RULES.bootsBonus)) return blocked(s, 'too-far');
    steps += RULES.bootsBonus;
    wearing = true;
  }
  const ns = { ...fresh(s), steps: steps - cost, hint: null, moved: true };
  ns.players = setPlayer(ns, s.active, (p) => {
    p.pos = { x, y }; p.stats.steps += cost;
    if (wearing) { p.inv.boots -= 1; p.stats.powerups += 1; p.stats.boots += 1; }
  });
  if (wearing) ns.boosted = true;
  ns.events = [{ type: 'move', player: s.active, from: { ...from }, to: { x, y }, cost, path: pathTo(from, { x, y }), boots: wearing }];
  return maybeAutoEnd(ns);
}

// One keyboard step. Stepping onto another player hops over them (costs 2) if the square
// behind is free.
export function step(s, dx, dy, opts = {}) {
  if (s.phase !== 'playing') return s;
  const p = s.players[s.active].pos;
  let x = p.x + dx, y = p.y + dy;
  if (!inBounds(s, x, y)) return blocked(s, 'off-board');
  if (occupant(s, x, y) !== -1) { x += dx; y += dy; if (!inBounds(s, x, y)) return blocked(s, 'occupied'); }
  return moveTo(s, x, y, opts);
}

// Apply what a dug tile holds to player i (not chests; those end the level).
function collect(s, i, tile) {
  const ev = [];
  const players = setPlayer(s, i, (p) => {
    if (tile.kind === 'coin') { p.money += RULES.coinValue; p.stats.coins += 1; ev.push({ type: 'coin', player: i, amount: RULES.coinValue }); }
    else if (tile.kind === 'gem') { p.money += RULES.gemValue; p.stats.gems += 1; ev.push({ type: 'gem', player: i, amount: RULES.gemValue }); }
    else if (ITEMS.includes(tile.kind)) { p.inv[tile.kind] += 1; ev.push({ type: 'powerup', player: i, item: tile.kind }); }
  });
  return { players, ev };
}

// Dig the square the active player stands on. Ends the turn.
export function dig(s) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  const { x, y } = s.players[me].pos;
  const i = idx(s, x, y);
  const t = s.tiles[i];
  if (t.dug) return blocked(s, 'already-dug');
  if (t.kind === 'chest' && t.locked && t.revealed && s.holder !== me) return blocked(s, 'locked');
  if (t.kind === 'chest' && t.locked && t.revealed && s.holder === me && s.moved) return blocked(s, 'chest-needs-rest');

  let ns = { ...fresh(s) };
  ns.players = setPlayer(ns, me, (p) => { p.stats.digs += 1; });

  if (t.kind === 'chest') {
    if (t.locked && (s.holder !== me || !t.revealed)) {
      // Found a locked chest without the key: it is revealed, the dig is spent.
      ns.tiles = setTile(ns, i, { revealed: true });
      ns.events = [{ type: 'dig', player: me, x, y }, { type: 'locked', player: me, x, y, holder: s.holder === me }];
      return endTurn(ns, false);
    }
    // Open the chest: the level ends.
    ns.tiles = setTile(ns, i, { dug: true, revealed: true });
    ns.players = setPlayer(ns, me, (p) => { p.money += t.value; p.stats.chests += 1; });
    ns.phase = 'levelEnd';
    ns.hint = null;
    ns.levelResult = { opener: me, value: t.value, locked: t.locked, level: s.levelIndex };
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

// Hand the key over: shared by the touch steal and the grappling-hook grab.
function doSteal(s, via, before = []) {
  const me = s.active;
  const h = s.holder;
  const cost = s.cfg.stealCost;
  const players = setPlayer(s, me, (p) => { p.money -= cost; p.stats.steals += 1; });
  const ns = {
    ...fresh(s), players, holder: me, protect: RULES.stealProtectTurns,
    events: [...before, { type: 'steal', from: h, to: me, cost, protectBefore: s.protect, via }],
  };
  return endTurn(ns, true);
}

// Steal the key by touch: you must be within `stealRange` of the holder (diagonals count).
// Replaces your dig and ends the turn.
export function steal(s) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.holder === null) return blocked(s, 'no-key-holder');
  if (s.holder === me) return blocked(s, 'own-key');
  if (s.protect > 0) return blocked(s, 'protected');
  if (s.players[me].money < s.cfg.stealCost) return blocked(s, 'too-poor');
  if (!canStealFrom(s, me)) return blocked(s, 'too-far-to-steal');
  return doSteal(s, 'touch');
}

// Grappling hook, aimed at (x, y). If (x, y) is the key holder, grab the key (straight line,
// up to grappleGrab squares; ignores the 1-square rule but not the protection). Otherwise pull
// yourself there (straight line, up to grappleSelf squares; costs no steps).
export function grapple(s, x, y) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.players[me].inv.grapple < 1) return blocked(s, 'no-item');
  const here = s.players[me].pos;
  if (!inBounds(s, x, y)) return blocked(s, 'off-board');
  if ((x !== here.x && y !== here.y) || (x === here.x && y === here.y)) return blocked(s, 'not-straight');
  const d = manhattan(here, { x, y });
  const spend = (st) => ({ ...st, players: setPlayer(st, me, (p) => { p.inv.grapple -= 1; p.stats.powerups += 1; p.stats.hooks += 1; }) });
  const h = s.holder !== null && s.holder !== me ? s.players[s.holder].pos : null;
  if (h && h.x === x && h.y === y) {
    if (s.protect > 0) return blocked(s, 'protected');
    if (s.players[me].money < s.cfg.stealCost) return blocked(s, 'too-poor');
    if (d > RULES.grappleGrab) return blocked(s, 'too-far-to-grab');
    const ns = spend(fresh(s));
    return doSteal(ns, 'grapple', [{ type: 'grapple', player: me, mode: 'grab', from: { ...here }, to: { x, y } }]);
  }
  if (occupant(s, x, y) !== -1) return blocked(s, 'occupied');
  if (d > RULES.grappleSelf) return blocked(s, 'too-far');
  const ns = spend(fresh(s));
  ns.players = setPlayer(ns, me, (p) => { p.pos = { x, y }; });
  ns.moved = true;
  ns.hint = null;
  ns.events = [{ type: 'grapple', player: me, mode: 'pull', from: { ...here }, to: { x, y } }];
  return maybeAutoEnd(ns);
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

// Free actions: detector (hot/warm/cold for the square you stand on), bomb (clears your row),
// boots (+2 steps this turn). The grappling hook has its own function, `grapple`.
export function useItem(s, item) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (!ITEMS.includes(item) || item === 'grapple' || s.players[me].inv[item] < 1) return blocked(s, 'no-item');
  if (item === 'boots' && s.boosted) return blocked(s, 'boots-active');
  const here = s.players[me].pos;
  let ns = { ...fresh(s) };
  ns.players = setPlayer(ns, me, (p) => { p.inv[item] -= 1; p.stats.powerups += 1; if (item === 'boots') p.stats.boots += 1; });
  if (item === 'boots') {
    ns.steps = s.steps + RULES.bootsBonus;
    ns.boosted = true;
    ns.events = [{ type: 'boots', player: me, steps: ns.steps }];
    return ns;
  }
  if (item === 'detector') {
    const d = nearestTreasureDistance(s, here.x, here.y);
    const level = d <= HOT ? 'hot' : d <= WARM ? 'warm' : 'cold';
    ns.hint = { level, x: here.x, y: here.y };
    ns.events = [{ type: 'detector', player: me, level }];
    return ns;
  }
  // Bomb: clears the whole row you stand in. Sand, coins, gems and power-ups are collected.
  // The key and chests are only revealed (they still have to be dug up).
  const y = here.y;
  const tiles = ns.tiles.slice();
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
  return maybeAutoEnd(ns);
}

// End your turn without digging (for example after only moving).
export function pass(s) {
  if (s.phase !== 'playing') return s;
  const ns = { ...fresh(s), events: [{ type: 'pass', player: s.active }] };
  return endTurn(ns, false);
}

// Move on after a level ends: drop to the next level, or finish the game.
export function advance(s) {
  if (s.phase !== 'levelEnd') return s;
  const nextIndex = s.levelIndex + 1;
  if (nextIndex >= s.cfg.levels) {
    return { ...s, phase: 'gameOver', events: [{ type: 'gameOver' }] };
  }
  const biome = s.ladder[nextIndex];
  const { tiles, mod } = generateLevel(s.seed, nextIndex, biome, s.players.length);
  const opener = s.levelResult.opener;
  const starts = startPositions(s.cols, s.rows, s.players.length);
  const next = {
    ...s,
    levelIndex: nextIndex,
    phase: 'playing',
    tiles,
    mod,
    players: s.players.map((p, i) => ({ ...p, pos: { ...starts[i] } })),
    active: nextPlayer(s, opener),
    holder: null,
    protect: 0,
    turn: 1,
    hint: null,
    levelResult: null,
    events: [{ type: 'level', index: nextIndex, biome }],
    lastBlocked: null,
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
