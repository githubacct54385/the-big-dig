// Pure game logic. Every function takes a state and returns a NEW state; nothing here
// touches the DOM, the canvas, audio, the clock or Math.random.
//
// A turn has two parts: MOVE (up to `moveRange` steps, split over as many moves as you like),
// then one finishing action: DIG where you stand, STEAL the key (end within 1 square of the
// holder), or PASS. Power-ups (detector, bomb, boots, grappling hook) are free actions.
import { makeRng, mixSeed } from './rng.js';
import { buildLadder, IMPOSSIBLE_MODS } from './biomes.js';
import {
  placeCritters, levelFeatures, critterRound, planMonsters, critterAt, thiefAt, toolTargets, hitCritter,
  netCritter, bombCritters, keySpot, guardianActive,
} from './critters.js';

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
  plainChestDigs: [2, 3], // the unlocked chest is buried deep: it takes this many digs (min, max) to get out
  keyMinFromChest: 3, // the key is hidden at least this many squares (no diagonals) from the locked chest and its guardian
  stealProtectTurns: 2, // the new holder's own next 2 turns
  holderSlow: 0, // steps the key holder loses each turn (0 = off; a knob for the playtests)
  gloveShove: 2, // the push glove shoves a player this many squares
  gloveReach: 1, // ...from this close (diagonals count)
  // Hazards (no damage, nothing is ever lost): rocks block the way until a bomb breaks them,
  // mud costs 2 steps to enter, sinkholes can be walked over but never stopped on.
  hazards: { rock: 2, mud: 2, hole: 2, extraFromLevel: 3, extra4p: 1, trap: 1, extraTrap: 1 },
  // One teleport pad pair per level: end a move on one pad and you pop out on the other (the rest of your steps stay). Trap tiles: end your turn on one and you skip your next turn.
  padPairs: 1, padMinGap: 3,
  mudCost: 2,
  bombReach: 1, // the bomb also blows back players this close (diagonals count); 0 turns that off
  bombShove: 1, // how far they are blown
  bombBreaksProtection: true, // a bomb frees the key even from a protected holder (protection still stops steals, hooks and the glove)
  // Weights for the tiles that are not the key or a chest.
  weights: { sand: 0.38, coin: 0.3, gem: 0.08, detector: 0.06, bomb: 0.06, boots: 0.04, grapple: 0.04, glove: 0.04 },
  // Critters and monsters (only with the "Monsters" switch on). Nothing here ever takes coins.
  critters: {
    plantFrom: 0, plantMoreFrom: 4, plants: 1, // snapping plants: from the 1st level, one more from the 5th
    thiefFrom: 0, thiefChance: 1, // the key thief: on every level, from the 1st
    thiefTrips: 2, thiefAway: 2, // it may come back once per level, 2 rounds after it leaves
    thiefDash: 3, thiefHold: 4, // squares it dashes each round, and rounds it carries the key before it drops it
    monsterDeep: 10, monsterRest: 1, monsterStun: 2, // roaming monsters from the 1st level, a second one from the 3rd; rest after a grab; stun from a hit
    guardianDeep: 8, guardianHits: 2, guardianPatience: 8, swordsForGuardian: 2, // chest guardian from the 3rd level
    plantBiteSpots: 1, // bite spots each plant marks per round (sometimes one more), next to it, shown on the board
    plantHits: 1, // the glove needs this many punches to pull a plant out (a bomb or an arrow takes it at once)
    bigRest: 2, bigStun: 1, // the big beast on the finale levels: rests 2 rounds after a grab, shrugs a hit off after 1
    bowReach: 3, // an arrow flies up to 3 squares in a straight line
    netSlow: 4, netReach: 2, // a net slows a critter for 4 rounds; thrown up to 2 squares
    napAfter: 12, // nobody dug for this many turns in a row: the thief gives up and the monsters nap until somebody digs
  },
  monsterWeights: { sword: 0.03, net: 0.03, bow: 0.03, armor: 0.03, shield: 0.03 }, // extra tiles that come out of the sand share
  // Safety net: a level that goes this many turns is reported as stuck by the simulator.
  turnCap: 400,
};

export const STEAL_COSTS = [0, 2];
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const ITEMS = ['detector', 'bomb', 'boots', 'grapple', 'glove', 'sword', 'net', 'bow', 'armor', 'shield'];
const INV0 = () => ({ detector: 0, bomb: 0, boots: 0, grapple: 0, glove: 0, sword: 0, net: 0, bow: 0, armor: 0, shield: 0 });
// Passive items: nothing to press, they work by themselves (armor blocks one hit, the shield stops the key thief once).
export const PASSIVE = ['armor', 'shield'];

export const idx = (s, x, y) => y * s.cols + x;
export const inBounds = (s, x, y) => x >= 0 && y >= 0 && x < s.cols && y < s.rows;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const chebyshev = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function freshStats() {
  return { coins: 0, gems: 0, digs: 0, steals: 0, keys: 0, powerups: 0, chests: 0, steps: 0, boots: 0, hooks: 0, pushes: 0, swings: 0, nets: 0, snaps: 0, grabbed: 0 };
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

export const TERRAIN = ['rock', 'mud', 'hole', 'trap'];
export const PAD = 'pad'; // teleport pad: there is exactly one pair per level
export const TRAP = 'trap'; // end your turn on it and you skip your next turn
export const PLANT = 'plant'; // a snapping plant: step on it and the rest of your turn is lost

// Can a player, taking turns of `moveRange` steps and stopping only on squares they may stand
// on, get from `start` to EVERY standable square? (Rocks block, mud costs extra, holes can be
// crossed but not stopped on.) This is stricter than "the open squares touch each other": two
// holes in a row can wall off a corner that needs a 3-step walk.
function everyStopReachable(cols, rows, terrain, startList) {
  return startList.every((st) => reachesAll(cols, rows, terrain, st));
}

function reachesAll(cols, rows, terrain, start) {
  return reachesAllWith(cols, rows, terrain, start, true) && reachesAllWith(cols, rows, terrain, start, false);
}

// `special`: whether traps and pads count as squares you may stop on. Both must work: every square (those two included) can be
// reached, and every other square can be reached without ever stopping on a trap or a pad.
function reachesAllWith(cols, rows, terrain, start, special) {
  const n = cols * rows, R = RULES.moveRange;
  // A snapping plant ends your turn, so for "can I always get there" it counts as a wall.
  // Traps and pads are never squares you are forced to stop on (a trap costs a turn, a pad moves you), so every dig square must be reachable without stopping on one.
  const stand = (i) => terrain[i] !== 'rock' && terrain[i] !== 'hole' && terrain[i] !== 'plant' && (special || (terrain[i] !== 'trap' && terrain[i] !== 'pad'));
  const enter = (i) => (terrain[i] === 'rock' || terrain[i] === 'plant' ? Infinity : terrain[i] === 'mud' ? RULES.mudCost : 1);
  const seen = new Uint8Array(n);
  const dist = new Int16Array(n);
  const queue = [start];
  seen[start] = 1;
  const total = terrain.reduce((a, _, i) => a + (stand(i) ? 1 : 0), 0);
  let found = 1;
  for (let h = 0; h < queue.length; h++) {
    const u = queue[h];
    dist.fill(99);
    dist[u] = 0;
    const work = [u];
    for (let w = 0; w < work.length; w++) {
      const i = work[w], x = i % cols, y = (i - x) / cols;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx, c = dist[i] + enter(j);
        if (c <= R && c < dist[j]) { dist[j] = c; work.push(j); }
      }
    }
    for (const j of work) if (!seen[j] && stand(j)) { seen[j] = 1; found += 1; queue.push(j); }
  }
  return found === total;
}

export function generateLevel(seed, levelIndex, biome, playerCount = 2, hazards = true, crit = null) {
  const rng = makeRng(mixSeed(seed, levelIndex + 1, 0x1e7e1));
  const { cols, rows } = boardSize(playerCount);
  const weights = crit
    ? { ...RULES.weights, sand: RULES.weights.sand - Object.values(RULES.monsterWeights).reduce((a, b) => a + b, 0), ...RULES.monsterWeights }
    : RULES.weights;
  const n = cols * rows;
  const starts = new Set(startPositions(cols, rows, playerCount).map((p) => p.y * cols + p.x));
  const order = rng.shuffle([...Array(n).keys()].filter((i) => !starts.has(i)));
  // Never hide the key beside the locked chest (where the guardian sleeps): trade places with the first square far enough off.
  const xy = (i) => ({ x: i % cols, y: Math.floor(i / cols) });
  if (manhattan(xy(order[0]), xy(order[1])) < RULES.keyMinFromChest) {
    const k = order.findIndex((i, at) => at > 2 && manhattan(xy(i), xy(order[1])) >= RULES.keyMinFromChest);
    [order[0], order[k]] = [order[k], order[0]];
  }
  const tiles = new Array(n);
  const mk = (kind, extra) => ({ kind, dug: false, revealed: false, ...extra });
  for (const i of starts) tiles[i] = { kind: 'sand', dug: true, revealed: true };
  tiles[order[0]] = mk('key');
  tiles[order[1]] = mk('chest', { locked: true, value: RULES.lockedChestValue });
  const [minDigs, maxDigs] = RULES.plainChestDigs;
  const digs = minDigs + makeRng(mixSeed(seed, levelIndex + 1, 0xd165)).int(maxDigs - minDigs + 1);
  tiles[order[2]] = mk('chest', { locked: false, value: RULES.plainChestValue, digsLeft: digs });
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
  // Hazards go on ordinary squares only (never the start pads, the key or a chest). Rocks and
  // sinkholes hold nothing, so no treasure is ever lost; a rock is only placed where every
  // other square can still be reached.
  const terrain = new Array(n).fill(null);
  const startIdx = [...starts];
  if (hazards) {
    const h = RULES.hazards;
    const extra = levelIndex >= h.extraFromLevel ? 1 : 0;
    const counts = { rock: h.rock + extra + (playerCount === 4 ? h.extra4p : 0), mud: h.mud + extra, hole: h.hole + extra, trap: h.trap + (extra ? h.extraTrap : 0) };
    const pool = rng.shuffle(order.slice(3));
    for (const kind of TERRAIN) {
      let left = counts[kind];
      for (let k = 0; k < pool.length && left > 0; k++) {
        const i = pool[k];
        if (terrain[i]) continue;
        terrain[i] = kind;
        if (!everyStopReachable(cols, rows, terrain, startIdx)) { terrain[i] = null; continue; }
        if (kind !== 'mud') tiles[i] = mk('sand');
        left -= 1;
      }
    }
    // One pair of teleport pads, far enough apart to be worth it. Nothing is ever hidden under them.
    for (let pair = 0; pair < RULES.padPairs; pair++) {
      let first = -1;
      for (let k = 0; k < pool.length; k++) {
        const i = pool[k];
        if (terrain[i]) continue;
        const x = i % cols, y = (i - x) / cols;
        if (first >= 0) {
          const fx = first % cols, fy = (first - fx) / cols;
          if (Math.abs(fx - x) + Math.abs(fy - y) < RULES.padMinGap) continue;
        }
        terrain[i] = PAD;
        if (!everyStopReachable(cols, rows, terrain, startIdx)) { terrain[i] = null; continue; }
        tiles[i] = mk('sand');
        if (first < 0) first = i; else break;
      }
      if (first >= 0 && terrain.filter((t) => t === PAD).length % 2 === 1) terrain[first] = null; // no partner: no pad
    }
  }
  let monsters = [], guardian = null, thiefLevel = false;
  if (crit) {
    // Snapping plants sit on empty squares (never a start pad, the key or a chest) and never wall anybody off.
    const f = levelFeatures(levelIndex, crit.levels, playerCount);
    const prng = makeRng(mixSeed(seed, levelIndex + 1, 0x91a47));
    const pool = prng.shuffle(order.slice(3));
    let left = f.plants;
    for (let k = 0; k < pool.length && left > 0; k++) {
      const i = pool[k];
      if (terrain[i]) continue;
      terrain[i] = PLANT;
      if (!everyStopReachable(cols, rows, terrain, startIdx)) { terrain[i] = null; continue; }
      tiles[i] = mk('sand');
      left -= 1;
    }
    ({ monsters, guardian, thiefLevel } = placeCritters({ seed, biome, levelIndex, levels: crit.levels, playerCount, cols, rows, tiles, terrain, order, starts }));
  }
  return { tiles, mod, terrain, monsters, guardian, thiefLevel };
}

export function createGame({ seed, players, levels, stealCost, hazards = true, critters = false, friendly = false }) {
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new RangeError('2 to 4 players');
  if (!STEAL_COSTS.includes(stealCost)) throw new RangeError('stealCost must be 0 or 2');
  const ladder = buildLadder(seed, levels);
  const { cols, rows } = boardSize(players.length);
  const { tiles, mod, terrain, monsters, guardian, thiefLevel } = generateLevel(seed, 0, ladder[0], players.length, hazards, critters ? { levels } : null);
  const starts = startPositions(cols, rows, players.length);
  return planMonsters({
    seed,
    cols,
    rows,
    cfg: { levels, stealCost, playerCount: players.length, hazards, critters, friendly },
    ladder,
    levelIndex: 0,
    phase: 'playing', // playing | levelEnd | gameOver
    tiles,
    terrain,
    mod,
    players: players.map((p, i) => ({
      name: p.name || `Player ${i + 1}`,
      avatar: p.avatar ?? i,
      money: 0,
      pos: { ...starts[i] },
      inv: INV0(),
      stats: freshStats(),
      stunned: false, // pushed last turn: this player cannot walk on their next turn
    })),
    active: 0,
    steps: RULES.moveRange, // steps the active player still has this turn
    boosted: false, // boots used this turn
    idle: 0, // turns in a row that ended without anybody digging (bots use it to break a stalemate)
    moved: false, // has the active player moved (or been pulled) this turn? Opening a chest needs a still turn
    holder: null,
    looseKey: null, // {x, y} when a push knocked the key out of its holder's hands
    // Critters (only when cfg.critters): the key thief, roaming monsters, the chest guardian. Each moves after all players.
    round: 0, // rounds finished in this level (everybody has played once)
    thief: null, // {x, y, plan, carrying, carried, stun, slow}
    thiefLevel, // may a thief show up on this level? (it does when the key is found)
    thiefUsed: false, // has the thief come yet this level?
    biteSpots: [], // squares a plant will bite this round, [{x, y, plant: {x, y}}]
    plantHits: {}, // square index -> punches a plant has taken
    thiefTrips: 0, thiefBackAt: 0, // how many times it came, and the round it may come back
    monsters, // [{kind: 'grub' | 'swiper', x, y, plan, stun, slow}]
    guardian, // {x, y, hits, lastHitTurn, patience} sleeping on the locked chest
    protect: 0,
    turn: 1, // turn number within this level
    totalTurns: 0,
    hint: null,
    levelResult: null,
    events: [],
    lastBlocked: null,
  });
}

// ---------- helpers ----------

export function setPlayer(s, i, fn) {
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

// The key holder may stand on a found locked chest even if a rival is standing there, so
// nobody can block a chest by sitting on it.
export function sharesChest(s, x, y, who) {
  if (s.holder !== who) return false;
  const t = s.tiles[idx(s, x, y)];
  return t.kind === 'chest' && t.locked && t.revealed && !t.dug;
}
// Other players, the key thief and roaming monsters cannot be stood on.
const blockedByPlayer = (s, x, y, who) => (occupant(s, x, y, who) !== -1 && !sharesChest(s, x, y, who)) || critterAt(s, x, y) !== null;

export const terrainAt = (s, x, y) => (s.terrain ? s.terrain[idx(s, x, y)] : null);
// Squares you can stop on: not a rock, not a sinkhole.
export const canStandOn = (s, x, y) => inBounds(s, x, y) && !['rock', 'hole'].includes(terrainAt(s, x, y));
const enterCost = (s, x, y) => {
  const t = terrainAt(s, x, y);
  return t === 'rock' ? Infinity : t === 'mud' ? RULES.mudCost : 1;
};

// Cheapest walk (in steps) from `from` to every square within `budget`: rocks block, mud costs
// more, players and sinkholes can be crossed. Returns Map(index -> { cost, prev }).
export function routes(s, from, budget) {
  const best = new Map([[idx(s, from.x, from.y), { cost: 0, prev: -1 }]]);
  const todo = [idx(s, from.x, from.y)];
  while (todo.length) {
    todo.sort((a, b) => best.get(a).cost - best.get(b).cost);
    const i = todo.shift();
    const c = best.get(i).cost, x = i % s.cols, y = (i - x) / s.cols;
    // A snapping plant ends the walk: you can step onto it, but never through it.
    if (c > 0 && terrainAt(s, x, y) === PLANT) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(s, nx, ny)) continue;
      const nc = c + enterCost(s, nx, ny), j = idx(s, nx, ny);
      if (nc > budget) continue;
      if (!best.has(j) || nc < best.get(j).cost) { best.set(j, { cost: nc, prev: i }); todo.push(j); }
    }
  }
  return best;
}

// The squares walked through, in order, to get to (x, y) by the cheapest route.
export function routePath(s, from, x, y, budget = Infinity) {
  const r = routes(s, from, budget);
  const out = [];
  let i = idx(s, x, y);
  if (!r.has(i)) return out;
  while (i !== idx(s, from.x, from.y)) { out.unshift({ x: i % s.cols, y: (i - (i % s.cols)) / s.cols }); i = r.get(i).prev; }
  return out;
}

// Steps needed to walk from every square to `target`, around rocks and through mud. For bots.
export function walkDistance(s, target) {
  const d = new Map([[idx(s, target.x, target.y), 0]]);
  const todo = [idx(s, target.x, target.y)];
  while (todo.length) {
    todo.sort((a, b) => d.get(a) - d.get(b));
    const i = todo.shift(), x = i % s.cols, y = (i - x) / s.cols;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(s, nx, ny) || terrainAt(s, nx, ny) === 'rock' || terrainAt(s, nx, ny) === PLANT) continue;
      const j = idx(s, nx, ny), nd = d.get(i) + enterCost(s, x, y);
      if (!d.has(j) || nd < d.get(j)) { d.set(j, nd); todo.push(j); }
    }
  }
  return d;
}

// How many whole turns (of `moveRange` steps) it takes to get between squares,
// stopping only on squares you may stand on. For bots, so they plan around holes, rocks and mud.
const stopGraphs = new WeakMap();
function stopGraph(s) {
  let g = s.terrain ? stopGraphs.get(s.terrain) : null;
  if (g) return g;
  const out = new Map();
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    if (!canStandOn(s, x, y) || terrainAt(s, x, y) === PLANT) continue;
    const list = [];
    for (const [i, { cost }] of routes(s, { x, y }, RULES.moveRange)) {
      const tx = i % s.cols, ty = (i - tx) / s.cols;
      if (cost > 0 && canStandOn(s, tx, ty) && terrainAt(s, tx, ty) !== PLANT) list.push(i);
    }
    out.set(idx(s, x, y), list);
  }
  // Walking INTO mud costs more than walking out of it, so the arrows are not symmetric: keep
  // both directions ("where can I get to in one turn" and "who can get to me in one turn").
  const into = new Map([...out.keys()].map((k) => [k, []]));
  for (const [u, outs] of out) for (const v of outs) into.get(v).push(u);
  g = { out, into };
  if (s.terrain) stopGraphs.set(s.terrain, g);
  return g;
}

// Turns needed to walk TO `target` from every square (default), or FROM `target` to every square
// with `{ from: true }`. Squares you cannot get to are missing from the result.
export function turnDistance(s, target, opts = {}) {
  const g = opts.from ? stopGraph(s).out : stopGraph(s).into;
  const d = new Map([[idx(s, target.x, target.y), 0]]);
  const q = [idx(s, target.x, target.y)];
  while (q.length) {
    const i = q.shift();
    for (const j of g.get(i) ?? []) if (!d.has(j)) { d.set(j, d.get(i) + 1); q.push(j); }
  }
  return d;
}

// Can this player dig this tile (ignoring where they are standing)?
export function canDigTile(s, x, y, who = s.active) {
  if (!inBounds(s, x, y)) return false;
  if (!canStandOn(s, x, y) || [PLANT, PAD, TRAP].includes(terrainAt(s, x, y))) return false;
  const t = s.tiles[idx(s, x, y)];
  if (t.dug) return false;
  if (t.kind === 'chest' && t.locked && t.revealed && s.holder !== who) return false;
  if (t.kind === 'chest' && t.locked && t.revealed && guardianActive(s)) return false; // the guardian sleeps on it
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
  return !!p && canDigTile(s, p.x, p.y, who) && !blockedByPlayer(s, p.x, p.y, who) && !chestNeedsRest(s, p.x, p.y, who);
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
  const r = routes(s, me, base + extra);
  for (const [i, { cost }] of r) {
    const x = i % s.cols, y = (i - x) / s.cols;
    if (!canStandOn(s, x, y)) continue;
    if (cost > 0 && blockedByPlayer(s, x, y, who)) continue;
    out.push(cost > base ? { x, y, cost, boots: true } : { x, y, cost });
  }
  return out.sort((a, b) => idx(s, a.x, a.y) - idx(s, b.x, b.y));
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
// The key thief critter running off with the key can be touched (no coins, no waiting): stand next to it.
export function canTakeFromThief(s, who = s.active, from = s.players[who].pos) {
  return s.holder === null && !!s.thief && s.thief.carrying && !!from && chebyshev(from, s.thief) <= 1;
}

export function canStealFrom(s, who = s.active, from = s.players[who].pos) {
  if (canTakeFromThief(s, who, from)) return true;
  if (s.holder === null || s.holder === who || s.protect > 0) return false;
  if (s.players[who].money < s.cfg.stealCost) return false;
  const h = s.players[s.holder].pos;
  return !!h && !!from && chebyshev(from, h) <= RULES.stealRange;
}

// Squares the active player can walk to and steal from (empty if stealing is not possible).
export function stealSpots(s, who = s.active) {
  const fromHolder = s.holder !== null && s.holder !== who && s.protect === 0 && s.players[who].money >= s.cfg.stealCost;
  if (!fromHolder && !(s.thief && s.thief.carrying)) return [];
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

// No rock between two squares in a straight line (the hook cannot fly through a boulder).
function lineClear(s, a, b) {
  const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  let x = a.x + dx, y = a.y + dy;
  while (x !== b.x || y !== b.y) {
    if (terrainAt(s, x, y) === 'rock') return false;
    x += dx; y += dy;
  }
  return terrainAt(s, b.x, b.y) !== 'rock';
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
      if (d <= RULES.grappleSelf && !blockedByPlayer(s, x, y, who) && canStandOn(s, x, y) && terrainAt(s, x, y) !== PLANT && lineClear(s, me, { x, y })) pulls.push({ x, y, cost: d });
    }
  }
  if (s.holder !== null && s.holder !== who && s.protect === 0 && s.players[who].money >= s.cfg.stealCost) {
    const h = s.players[s.holder].pos;
    if (h && (h.x === me.x || h.y === me.y) && manhattan(me, h) <= RULES.grappleGrab) grab.push({ x: h.x, y: h.y });
  }
  // The thief with the key in its paws: the hook can snatch it back (no coins, no protection to wait for).
  const th = s.thief;
  if (th && th.carrying && (th.x === me.x || th.y === me.y) && manhattan(me, th) <= RULES.grappleGrab && lineClear(s, me, th)) grab.push({ x: th.x, y: th.y, thief: true });
  return { pulls, grab };
}

function nextPlayer(s, from) {
  return (from + 1) % s.players.length;
}

// Does this player have any reason to take a turn? (Something to dig somewhere, or a key to chase.)
function hasPurpose(s, who) {
  if (s.looseKey || (s.thief && s.thief.carrying)) return true;
  if (guardianActive(s) && s.players[who].inv.sword > 0) return true;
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
  // Ending your turn on a trap tile costs you your whole next turn.
  const me = s.players[s.active];
  const trapped = me.pos && terrainAt(s, me.pos.x, me.pos.y) === TRAP;
  const next = {
    ...s,
    protect,
    players: trapped ? setPlayer(s, s.active, (p) => { p.skip = true; }) : s.players,
    events: trapped ? [...s.events, { type: 'trapped', player: s.active, x: me.pos.x, y: me.pos.y }] : s.events,
    hint: null,
    turn: s.turn + 1,
    totalTurns: s.totalTurns + 1,
    active: nextPlayer(s, s.active),
  };
  // When the last player of a round is done, the critters take their turn.
  return settleTurn(s.active === s.players.length - 1 ? critterRound(next) : next);
}

// Give the new active player a fresh move budget, and skip players who have nothing to do.
function settleTurn(s) {
  let cur = s;
  for (let guard = 0; guard < cur.players.length; guard++) {
    const slow = cur.holder === cur.active ? RULES.holderSlow : 0;
    const who = cur.players[cur.active];
    const stunned = who.stunned;
    const tangled = who.tangled;
    const trapped = !!who.skip;
    // Why can't this player walk (all the way) this turn? The screen says so in words.
    const held = trapped ? 'trap' : stunned ? (who.why || 'stun') : tangled ? 'worm' : null;
    cur = { ...cur, steps: stunned ? 0 : tangled ? 1 : Math.max(1, RULES.moveRange - slow), boosted: false, moved: false, held };
    if (stunned || tangled || trapped) cur.players = setPlayer(cur, cur.active, (p) => { p.stunned = false; p.tangled = false; p.skip = false; p.why = null; });
    if (!trapped && hasPurpose(cur, cur.active)) {
      // Somebody who got shoved onto the loose key picks it up as their turn starts.
      const up = pickUpKey(cur);
      return { ...up, events: [...up.events, { type: 'turn', player: cur.active, held }] };
    }
    const skipped = cur.active;
    cur = { ...cur, active: nextPlayer(cur, cur.active), turn: cur.turn + 1, hint: null, held: null,
      events: [...cur.events, { type: 'skip', player: cur.active, why: trapped ? 'trap' : null }] };
    if (skipped === cur.players.length - 1) cur = critterRound(cur);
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
  if (me.inv.sword > 0 && toolTargets(s, 'sword').length) return s;
  if (me.inv.net > 0 && toolTargets(s, 'net').length) return s;
  if (me.inv.bow > 0 && toolTargets(s, 'bow').length) return s;
  return endTurn({ ...s, idle: s.idle + 1, events: [...s.events, { type: 'pass', player: s.active, auto: true }] }, false);
}

function blocked(s, reason) {
  return { ...s, events: [{ type: 'blocked', reason, player: s.active }], lastBlocked: reason };
}

function fresh(s) {
  return { ...s, events: [], lastBlocked: null };
}

// ---------- actions ----------

// Ending a move on the key that a push knocked loose picks it up (the new holder is protected like after a steal, so the key cannot ping-pong).
function pickUpKey(s) {
  const k = s.looseKey, me = s.active;
  const p = s.players[me].pos;
  if (!k || k.x !== p.x || k.y !== p.y) return s;
  return { ...s, looseKey: null, holder: me, protect: RULES.stealProtectTurns, idle: 0,
    players: setPlayer(s, me, (q) => { q.stats.keys += 1; }),
    events: [...s.events, { type: 'keyPickup', player: me, x: k.x, y: k.y }] };
}

// Walk to (x, y). Costs the distance in steps (a diagonal costs 2). Can pass through players.
// Pass `{ boots: true }` to wear your boots for a move that is too far without them.
export function moveTo(s, x, y, opts = {}) {
  if (s.phase !== 'playing') return s;
  if (!inBounds(s, x, y)) return blocked(s, 'off-board');
  const me = s.players[s.active];
  const from = me.pos;
  if (x === from.x && y === from.y) return fresh(s);
  const terr = terrainAt(s, x, y);
  if (terr === 'rock') return blocked(s, 'rock');
  if (terr === 'hole') return blocked(s, 'hole');
  if (blockedByPlayer(s, x, y, s.active)) return blocked(s, 'occupied');
  const withBoots = opts.boots && canUseBoots(s);
  const r = routes(s, from, s.steps + (withBoots ? RULES.bootsBonus : 0));
  const hit = r.get(idx(s, x, y));
  if (!hit) return blocked(s, 'too-far');
  const cost = hit.cost;
  const wearing = cost > s.steps;
  const steps = s.steps + (wearing ? RULES.bootsBonus : 0);
  let ns = { ...fresh(s), steps: steps - cost, hint: null, moved: true };
  ns.players = setPlayer(ns, s.active, (p) => {
    p.pos = { x, y }; p.stats.steps += cost;
    if (wearing) { p.inv.boots -= 1; p.stats.powerups += 1; p.stats.boots += 1; }
  });
  if (wearing) ns.boosted = true;
  ns.events = [{ type: 'move', player: s.active, from: { ...from }, to: { x, y }, cost, path: routePath(s, from, x, y, s.steps + (withBoots ? RULES.bootsBonus : 0)), boots: wearing }];
  if (terr === PLANT) {
    // SNAP! The plant holds you for the rest of this turn (you cannot dig on a plant either, so the turn is over).
    // Next turn you walk as normal. Nothing is ever lost.
    if (s.players[s.active].inv.armor > 0) {
      ns.players = setPlayer(ns, s.active, (p) => { p.inv.armor -= 1; });
      ns.events.push({ type: 'armorBreak', player: s.active });
    } else {
      ns.steps = 0;
      ns.players = setPlayer(ns, s.active, (p) => { p.stats.snaps += 1; });
      ns.events.push({ type: 'snap', player: s.active, x, y });
    }
  }
  ns = pickUpKey(ns); // a loose key lying on a pad is picked up before you zap away
  if (terr === PAD) {
    // Teleport pad: end a move on one and you pop out on its partner (the steps you have left stay yours).
    const out = padPartner(ns, x, y);
    if (out && !blockedByPlayer(ns, out.x, out.y, s.active)) {
      ns.players = setPlayer(ns, s.active, (p) => { p.pos = { x: out.x, y: out.y }; });
      ns.events = [...ns.events, { type: 'teleport', player: s.active, from: { x, y }, to: { x: out.x, y: out.y } }];
    }
  }
  return maybeAutoEnd(pickUpKey(ns));
}

// The other end of a teleport pad (or null).
export function padPartner(s, x, y) {
  if (!s.terrain || s.terrain[idx(s, x, y)] !== PAD) return null;
  const j = s.terrain.findIndex((t, i) => t === PAD && i !== idx(s, x, y));
  return j < 0 ? null : { x: j % s.cols, y: (j - (j % s.cols)) / s.cols };
}

// One keyboard step. Stepping onto another player or a sinkhole hops past it to the next square
// (the walk costs what it costs); rocks and the board edge stop you.
export function step(s, dx, dy, opts = {}) {
  if (s.phase !== 'playing') return s;
  const p = s.players[s.active].pos;
  let x = p.x + dx, y = p.y + dy;
  if (!inBounds(s, x, y)) return blocked(s, 'off-board');
  if (terrainAt(s, x, y) === 'rock') return blocked(s, 'rock');
  while (inBounds(s, x, y) && (blockedByPlayer(s, x, y, s.active) || terrainAt(s, x, y) === 'hole')) {
    x += dx; y += dy;
    if (inBounds(s, x, y) && terrainAt(s, x, y) === 'rock') return blocked(s, 'rock');
  }
  if (!inBounds(s, x, y)) return blocked(s, 'occupied');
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
  if (terrainAt(s, x, y) === PLANT) return blocked(s, 'plant');
  if (terrainAt(s, x, y) === PAD) return blocked(s, 'pad');
  if (terrainAt(s, x, y) === TRAP) return blocked(s, 'trap');
  if (t.kind === 'chest' && t.locked && t.revealed && guardianActive(s)) return blocked(s, 'guarded');
  if (t.kind === 'chest' && t.locked && t.revealed && s.holder === me && s.moved) return blocked(s, 'chest-needs-rest');

  let ns = { ...fresh(s), idle: 0 };
  ns.players = setPlayer(ns, me, (p) => { p.stats.digs += 1; });

  if (t.kind === 'chest') {
    if (!t.locked && t.digsLeft > 1) {
      // The unlocked chest is buried deep: this dig brings it closer. The work stays in the ground for whoever digs next.
      const left = t.digsLeft - 1;
      ns.tiles = setTile(ns, i, { revealed: true, digsLeft: left });
      ns.events = [{ type: 'dig', player: me, x, y }, { type: 'chestDig', player: me, x, y, left }];
      return endTurn(ns, false);
    }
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
    ...fresh(s), players, holder: me, protect: RULES.stealProtectTurns, idle: s.idle + 1,
    events: [...before, { type: 'steal', from: h, to: me, cost, protectBefore: s.protect, via }],
  };
  return endTurn(ns, true);
}

// Take the key back from the thief critter. Free, and the new holder is protected like after any steal.
function takeFromThief(s, via, before = []) {
  const me = s.active;
  const players = setPlayer(s, me, (p) => { p.stats.steals += 1; });
  const ns = {
    ...fresh(s), players, holder: me, protect: RULES.stealProtectTurns, idle: s.idle + 1,
    thief: { ...s.thief, carrying: false, carried: 0, stun: RULES.critters.monsterStun, plan: null, leaving: true },
    events: [...before, { type: 'steal', from: 'thief', to: me, cost: 0, protectBefore: 0, via }],
  };
  return endTurn(ns, true);
}

// Steal the key by touch: you must be within `stealRange` of the holder (diagonals count).
// Replaces your dig and ends the turn.
export function steal(s) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.holder === null && s.thief && s.thief.carrying) {
    if (!canTakeFromThief(s, me)) return blocked(s, 'too-far-to-steal');
    return takeFromThief(s, 'touch');
  }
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
  if (s.thief && s.thief.carrying && s.thief.x === x && s.thief.y === y) {
    if (d > RULES.grappleGrab) return blocked(s, 'too-far-to-grab');
    if (!lineClear(s, here, { x, y })) return blocked(s, 'rock');
    return takeFromThief(spend(fresh(s)), 'grapple', [{ type: 'grapple', player: me, mode: 'grab', from: { ...here }, to: { x, y } }]);
  }
  const h = s.holder !== null && s.holder !== me ? s.players[s.holder].pos : null;
  if (h && h.x === x && h.y === y) {
    if (s.protect > 0) return blocked(s, 'protected');
    if (s.players[me].money < s.cfg.stealCost) return blocked(s, 'too-poor');
    if (d > RULES.grappleGrab) return blocked(s, 'too-far-to-grab');
    const ns = spend(fresh(s));
    return doSteal(ns, 'grapple', [{ type: 'grapple', player: me, mode: 'grab', from: { ...here }, to: { x, y } }]);
  }
  if (blockedByPlayer(s, x, y, me)) return blocked(s, 'occupied');
  if (terrainAt(s, x, y) === 'hole') return blocked(s, 'hole');
  if (terrainAt(s, x, y) === PLANT) return blocked(s, 'plant');
  if (!lineClear(s, here, { x, y })) return blocked(s, 'rock');
  if (d > RULES.grappleSelf) return blocked(s, 'too-far');
  const ns = spend(fresh(s));
  ns.players = setPlayer(ns, me, (p) => { p.pos = { x, y }; });
  ns.moved = true;
  ns.hint = null;
  ns.events = [{ type: 'grapple', player: me, mode: 'pull', from: { ...here }, to: { x, y } }];
  return maybeAutoEnd(pickUpKey(ns));
}

// Push glove: players within `gloveReach` of the active player (diagonals count).
export function gloveTargets(s, who = s.active) {
  const me = s.players[who].pos;
  if (!me) return [];
  const out = s.players
    .map((p, i) => ({ i, p }))
    .filter(({ i, p }) => i !== who && p.pos && chebyshev(me, p.pos) <= RULES.gloveReach && (p.pos.x !== me.x || p.pos.y !== me.y))
    .map(({ i, p }) => ({ kind: 'player', player: i, x: p.pos.x, y: p.pos.y, to: pushLanding(s, p.pos, me) }));
  if (s.cfg.critters) {
    // The glove also knocks a snapping plant out of the ground, and shoves the thief and monsters.
    for (let y = me.y - RULES.gloveReach; y <= me.y + RULES.gloveReach; y++) for (let x = me.x - RULES.gloveReach; x <= me.x + RULES.gloveReach; x++) {
      if (inBounds(s, x, y) && terrainAt(s, x, y) === PLANT) out.push({ kind: 'plant', x, y });
    }
    for (const g of toolTargets(s, 'sword', who)) if (g.kind !== 'guardian') out.push(g);
  }
  return out;
}

// What to pass to `push` for a glove target: a player's number, or the critter or plant itself.
export const pushArg = (g) => (g.kind === 'player' ? g.player : { kind: g.kind, x: g.x, y: g.y, i: g.i });

// Where a player lands when shoved away from `from`: up to `gloveShove` squares in a straight
// line (or diagonal), stopping short of boulders, the edge and other players. Sinkholes can be
// flown over but never landed on.
function pushLanding(s, pos, from, far = RULES.gloveShove, keepOff = null) {
  const dx = Math.sign(pos.x - from.x), dy = Math.sign(pos.y - from.y);
  let x = pos.x, y = pos.y;
  const path = [];
  for (let k = 0; k < far; k++) {
    const nx = x + dx, ny = y + dy;
    if (keepOff && keepOff.x === nx && keepOff.y === ny) break;
    if (!inBounds(s, nx, ny) || terrainAt(s, nx, ny) === 'rock' || occupant(s, nx, ny, -1) !== -1 || critterAt(s, nx, ny)) break;
    x = nx; y = ny; path.push({ x, y });
  }
  while (path.length && terrainAt(s, path[path.length - 1].x, path[path.length - 1].y) === 'hole') path.pop();
  return path.length ? path[path.length - 1] : { x: pos.x, y: pos.y };
}

// A free square next to `from` for a dropped key, the one nearest to whoever knocked it loose.
// Needed when the holder is cornered: a key left under their own feet would go straight back.
function popSpot(s, from, near) {
  const spots = [];
  for (let y = from.y - 1; y <= from.y + 1; y++) for (let x = from.x - 1; x <= from.x + 1; x++) {
    if ((x === from.x && y === from.y) || !canStandOn(s, x, y) || terrainAt(s, x, y) === PLANT) continue;
    if (occupant(s, x, y, -1) !== -1 || critterAt(s, x, y)) continue;
    spots.push({ x, y });
  }
  spots.sort((a, b) => manhattan(a, near) - manhattan(b, near));
  return spots[0] ?? null;
}

// The bomb also blows back every player right next to the bomber: they are dizzy (no walking on
// their next turn) and a key holder drops the key even while protected (bombBreaksProtection), unlike the glove.
function blastPlayers(s, me) {
  const here = s.players[me].pos;
  const hit = s.players
    .map((p, i) => i)
    .filter((i) => i !== me && s.players[i].pos && chebyshev(here, s.players[i].pos) <= RULES.bombReach)
    .sort((a, b) => (b === s.holder) - (a === s.holder)); // the holder first, so nobody lands on the dropped key
  let ns = s;
  const events = [];
  for (const i of hit) {
    const from = { ...ns.players[i].pos };
    let to = pushLanding(ns, from, here, RULES.bombShove, ns.looseKey);
    const moved = to.x !== from.x || to.y !== from.y;
    let dropped = false;
    if (ns.holder === i && (ns.protect === 0 || RULES.bombBreaksProtection)) {
      const lands = moved ? from : popSpot(ns, from, here);
      if (lands) { ns = { ...ns, holder: null, looseKey: lands, protect: 0 }; dropped = true; }
    }
    ns = { ...ns, players: setPlayer(ns, i, (p) => { p.pos = { ...to }; p.stunned = true; p.why = 'blast'; }) };
    events.push({ type: 'blast', player: me, target: i, from, to: { ...to }, moved, dropped });
  }
  return { state: ns, events };
}

// Push a player with the glove. It ends your turn. They slide up to 2 squares away and cannot
// walk on their next turn (they can still dig). If they hold an unprotected key, it pops out onto
// the square they were standing on, for anybody to pick up by walking onto it.
function pushCritter(s, target) {
  const me = s.active;
  const t = gloveTargets(s).find((g) => g.kind === target.kind && g.x === target.x && g.y === target.y);
  if (!t) return blocked(s, 'too-far-to-push');
  let ns = { ...fresh(s), idle: s.idle + 1 };
  ns.players = setPlayer(ns, me, (p) => { p.inv.glove -= 1; p.stats.powerups += 1; p.stats.pushes += 1; });
  if (t.kind === 'plant') {
    const k = idx(s, t.x, t.y);
    const hits = ((s.plantHits || {})[k] || 0) + 1;
    if (hits >= RULES.critters.plantHits) {
      ns.terrain = ns.terrain.slice();
      ns.terrain[k] = null;
      ns.plantHits = { ...(s.plantHits || {}) }; delete ns.plantHits[k];
      ns.events = [{ type: 'plantGone', player: me, x: t.x, y: t.y, how: 'glove' }];
    } else {
      ns.plantHits = { ...(s.plantHits || {}), [k]: hits };
      ns.events = [{ type: 'plantHit', player: me, x: t.x, y: t.y, hits, left: RULES.critters.plantHits - hits }];
    }
  } else {
    const r = hitCritter(ns, t, 'glove', s.players[me].pos);
    if (r.fail) return blocked(s, r.fail);
    ns = { ...r.state, events: [{ type: 'push', player: me, target: t.kind, from: { x: t.x, y: t.y }, to: { x: r.event.x, y: r.event.y }, moved: true, dropped: !!r.event.dropped }, r.event] };
  }
  return endTurn(ns, false);
}

export function push(s, target) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.players[me].inv.glove < 1) return blocked(s, 'no-item');
  if (target !== null && typeof target === 'object') return pushCritter(s, target);
  const t = gloveTargets(s).find((g) => g.kind === 'player' && g.player === target);
  if (!t) return blocked(s, 'too-far-to-push');
  const from = { ...s.players[target].pos };
  const moved = t.to.x !== from.x || t.to.y !== from.y;
  const drops = s.holder === target && s.protect === 0;
  let ns = { ...fresh(s), idle: s.idle + 1 };
  ns.players = setPlayer(ns, me, (p) => { p.inv.glove -= 1; p.stats.powerups += 1; p.stats.pushes += 1; });
  ns.players = setPlayer(ns, target, (p) => { p.pos = { ...t.to }; if (p.inv.armor > 0) { p.inv.armor -= 1; ns.events = [...(ns.events || []), { type: 'armorBreak', player: target }]; } else { p.stunned = true; p.why = 'push'; } });
  if (drops) {
    const lands = moved ? from : popSpot(ns, from, s.players[me].pos);
    if (lands) { ns.holder = null; ns.looseKey = lands; ns.protect = 0; }
  }
  ns.events = [{ type: 'push', player: me, target, from, to: { ...t.to }, moved, dropped: drops }];
  return endTurn(ns, false);
}

// Sword: one swing at a thief, monster or the chest guardian right next to you. Ends your turn.
// A monster or the thief is scared off (the thief drops the key); the guardian needs two hits on different turns.
export function swing(s, target) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.players[me].inv.sword < 1) return blocked(s, 'no-item');
  const list = toolTargets(s, 'sword');
  const t = target ? list.find((g) => g.kind === target.kind && g.x === target.x && g.y === target.y) : list[0];
  if (!t) return blocked(s, 'nothing-to-hit');
  const r = hitCritter(s, t, 'sword', s.players[me].pos);
  if (r.fail) return blocked(s, r.fail);
  const ns = { ...r.state, events: [{ type: 'swing', player: me, target: t.kind, x: t.x, y: t.y }, r.event], lastBlocked: null, idle: s.idle + 1 };
  ns.players = setPlayer(ns, me, (p) => { p.inv.sword -= 1; p.stats.powerups += 1; p.stats.swings += 1; });
  return endTurn(ns, false);
}

// Bow: one arrow at a thief, a monster or a snapping plant up to 3 squares away in a straight line. Ends your turn.
// A monster or the thief is scared off (the thief drops the key); a plant is pulled out at once.
export function shoot(s, target) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.players[me].inv.bow < 1) return blocked(s, 'no-item');
  const list = toolTargets(s, 'bow');
  const t = target ? list.find((g) => g.kind === target.kind && g.x === target.x && g.y === target.y) : list[0];
  if (!t) return blocked(s, 'nothing-to-shoot');
  let ns;
  let ev;
  if (t.kind === 'plant') {
    const terrain = s.terrain.slice();
    terrain[idx(s, t.x, t.y)] = null;
    ns = { ...s, terrain };
    ev = { type: 'plantGone', player: me, x: t.x, y: t.y, how: 'bow' };
  } else {
    const r = hitCritter(s, t, 'bow', s.players[me].pos);
    if (r.fail) return blocked(s, r.fail);
    ns = r.state; ev = r.event;
  }
  ns = { ...ns, events: [{ type: 'shoot', player: me, target: t.kind, x: t.x, y: t.y, from: { ...s.players[me].pos } }, ev], lastBlocked: null, idle: s.idle + 1 };
  ns.players = setPlayer(ns, me, (p) => { p.inv.bow -= 1; p.stats.powerups += 1; p.stats.swings += 1; });
  return endTurn(ns, false);
}

// Net: throw it at a thief or monster up to 2 squares away. It moves only every other round for a while.
// A free action, like the bomb.
export function throwNet(s, target) {
  if (s.phase !== 'playing') return s;
  const me = s.active;
  if (s.players[me].inv.net < 1) return blocked(s, 'no-item');
  const list = toolTargets(s, 'net');
  const t = target ? list.find((g) => g.kind === target.kind && g.x === target.x && g.y === target.y) : list[0];
  if (!t) return blocked(s, 'nothing-to-net');
  const ns = netCritter(s, t);
  if (!ns) return blocked(s, 'nothing-to-net');
  const out = { ...ns, events: [{ type: 'net', player: me, target: t.kind, x: t.x, y: t.y }], lastBlocked: null };
  out.players = setPlayer(out, me, (p) => { p.inv.net -= 1; p.stats.powerups += 1; p.stats.nets += 1; });
  return maybeAutoEnd(out);
}

export const HOT = 2;
export const WARM = 4;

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
  if (!ITEMS.includes(item) || ['grapple', 'glove', 'sword', 'net', 'bow', ...PASSIVE].includes(item) || s.players[me].inv[item] < 1) return blocked(s, 'no-item');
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
  const terrain = ns.terrain ? ns.terrain.slice() : null;
  let broken = 0;
  for (let x = 0; x < s.cols; x++) {
    const i = idx(s, x, y);
    if (terrain && terrain[i] === 'rock') { terrain[i] = null; broken += 1; events.push({ type: 'rock-break', player: me, x, y }); }
    if (terrain && terrain[i] === PLANT) { terrain[i] = null; events.push({ type: 'plantGone', player: me, x, y, how: 'bomb' }); }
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
  if (terrain) ns.terrain = terrain;
  events[0].rocks = broken;
  if (s.cfg.critters) {
    // The blast stuns critters in the row (a thief drops the key) and counts as a hit on the guardian.
    const r = bombCritters(ns, y, here);
    ns = r.state;
    events.push(...r.events);
  }
  const blast = blastPlayers(ns, me);
  ns = blast.state;
  events.push(...blast.events);
  ns.events = events;
  return maybeAutoEnd(ns);
}

// End your turn without digging (for example after only moving).
export function pass(s) {
  if (s.phase !== 'playing') return s;
  const ns = { ...fresh(s), idle: s.idle + 1, events: [{ type: 'pass', player: s.active }] };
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
  const { tiles, mod, terrain, monsters, guardian, thiefLevel } = generateLevel(s.seed, nextIndex, biome, s.players.length, s.cfg.hazards, s.cfg.critters ? { levels: s.cfg.levels } : null);
  const opener = s.levelResult.opener;
  const starts = startPositions(s.cols, s.rows, s.players.length);
  const next = planMonsters({
    ...s,
    levelIndex: nextIndex,
    phase: 'playing',
    tiles,
    terrain,
    mod,
    round: 0,
    thief: null,
    thiefLevel,
    thiefUsed: false,
    thiefTrips: 0,
    thiefBackAt: 0,
    plantHits: {},
    biteSpots: [],
    monsters,
    guardian,
    players: s.players.map((p, i) => ({ ...p, pos: { ...starts[i] }, stunned: false })),
    active: nextPlayer(s, opener),
    holder: null,
    looseKey: null,
    protect: 0,
    idle: 0,
    turn: 1,
    hint: null,
    levelResult: null,
    events: [{ type: 'level', index: nextIndex, biome }],
    lastBlocked: null,
  });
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
