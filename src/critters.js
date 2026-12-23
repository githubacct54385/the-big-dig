// Critters and monsters (roadmap stages 3 to 6). Pure functions: no DOM, canvas, clock or Math.random.
//
// What lives here:
//  - which levels get which critters (`levelFeatures`) and where they start (`placeCritters`)
//  - the "after everybody has played" step (`critterRound`): the key-thief critter dashes in, roaming
//    monsters shuffle one square, the chest guardian gets bored
//  - the sword and the net (`toolTargets`, `swingSword`, `throwNet`) and what a bomb or the glove does to critters
//  - friendly ambient critters that are only decoration (`ambientCritters`, `ambientPos`)
//
// Rules we keep: nothing here ever takes a coin. Monsters cost a turn or one power-up at worst, they never
// touch the key, and every move is shown one round ahead (`plan`).
import { makeRng, mixSeed } from './rng.js';
import { RULES, idx, inBounds, chebyshev, manhattan, terrainAt, setPlayer, ITEMS } from './logic.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------- which levels get what ----------

export function levelFeatures(levelIndex, levels, playerCount) {
  const c = RULES.critters;
  const deepFrom = Math.max(0, levels - c.monsterDeep);
  const guardFrom = Math.max(0, levels - c.guardianDeep);
  const monsters = levelIndex >= deepFrom
    ? Math.min(3, 1 + (levelIndex >= deepFrom + 2 ? 1 : 0) + (playerCount === 4 ? 1 : 0))
    : 0;
  return {
    plants: levelIndex >= c.plantFrom ? c.plants + (levelIndex >= c.plantMoreFrom ? 1 : 0) + (playerCount === 4 ? 1 : 0) : 0,
    thief: levelIndex >= c.thiefFrom,
    monsters,
    guardian: levelIndex >= guardFrom,
  };
}

// Monsters, the guardian and the swords they need. Called by generateLevel with the level's own tiles.
// Worms and butterflies stop being scenery when monsters are on: the level's own ambient kind turns into an attacker.
export const ATTACKERS = { worm: 'tangles you (one step next walk)', butterfly: 'dazzles you (blown 2 squares away)' };

export const BIG = { dragon: true, beast: true, golem: true }; // the big monsters of the finale levels

export function placeCritters({ seed, biome, levelIndex, levels, playerCount, cols, rows, tiles, terrain, order, starts }) {
  const rng = makeRng(mixSeed(seed, levelIndex + 1, 0xc17e));
  const f = levelFeatures(levelIndex, levels, playerCount);
  const startPts = [...starts].map((i) => ({ x: i % cols, y: Math.floor(i / cols) }));
  const special = new Set(order.slice(0, 3));
  const monsters = [];
  const spots = rng.shuffle(order.slice(3)).filter((i) => {
    if (terrain[i]) return false;
    const p = { x: i % cols, y: Math.floor(i / cols) };
    return startPts.every((st) => manhattan(st, p) >= 3);
  });
  for (let k = 0; k < f.monsters && k < spots.length; k++) {
    const i = spots[k];
    monsters.push({ kind: k === 0 && ATTACKERS[AMBIENT[biome]] ? AMBIENT[biome] : k % 2 === 0 ? 'grub' : 'swiper', x: i % cols, y: Math.floor(i / cols), plan: null, stun: 0, slow: 0 });
  }
  // The finale gets one big roamer too: a real dragon in the Dragon's Hoard, a crystal golem in the Crystal Mine, a wobbly beast on the Impossible Level.
  const bigKind = biome === 'dragon' ? 'dragon' : biome === 'impossible' ? 'beast' : biome === 'crystal' ? 'golem' : null;
  if (bigKind && f.monsters > 0) {
    const i = spots.find((q) => !monsters.some((m) => m.x === q % cols && m.y === Math.floor(q / cols)));
    if (i !== undefined) monsters.push({ kind: bigKind, x: i % cols, y: Math.floor(i / cols), plan: null, stun: 0, slow: 0 });
  }
  let guardian = null;
  if (f.guardian) {
    const ci = order[1]; // the locked chest
    guardian = { x: ci % cols, y: Math.floor(ci / cols), hits: 0, lastHitTurn: -1, patience: RULES.critters.guardianPatience };
    // The sword is the guardian's answer, so the level always hides enough of them.
    let have = tiles.filter((t) => t.kind === 'sword').length;
    const spare = rng.shuffle(order.slice(3));
    for (const rescue of [false, true]) for (const i of spare) {
      if (have >= RULES.critters.swordsForGuardian) break;
      if (special.has(i) || terrain[i] || tiles[i].kind === 'sword') continue;
      // Plain tiles go first; if the level is crowded with power-ups, a power-up gives way (the guardian must always be beatable).
      if (tiles[i].kind !== 'sand' && tiles[i].kind !== 'coin' && !rescue) continue;
      tiles[i] = { kind: 'sword', dug: false, revealed: false };
      have += 1;
    }
  }
  const thiefLevel = f.thief && rng.next() < RULES.critters.thiefChance;
  return { monsters, guardian, thiefLevel };
}

// ---------- looking around ----------

export const thiefAt = (s, x, y) => !!s.thief && s.thief.x === x && s.thief.y === y;
// A napping monster (nobody has dug for a while) curls up and does not block the way.
export const monsterAt = (s, x, y) => (isNapping(s) ? -1 : (s.monsters ?? []).findIndex((m) => m.x === x && m.y === y));
// A thief or monster standing on this square (players cannot stop there). null when empty.
export function critterAt(s, x, y) {
  if (thiefAt(s, x, y)) return { kind: 'thief' };
  const m = monsterAt(s, x, y);
  return m >= 0 ? { kind: 'monster', i: m } : null;
}

const playerAt = (s, x, y) => s.players.some((p) => p.pos && p.pos.x === x && p.pos.y === y);
const occupied = (s, x, y) => playerAt(s, x, y) || !!critterAt(s, x, y);
const walkable = (s, x, y) => inBounds(s, x, y) && !['rock', 'hole', 'plant'].includes(terrainAt(s, x, y));

// Where the key is right now (carried, loose, or in the thief's paws), or null if nobody has found it.
export function keySpot(s) {
  if (s.holder !== null) return s.players[s.holder].pos;
  if (s.looseKey) return s.looseKey;
  if (s.thief && s.thief.carrying) return { x: s.thief.x, y: s.thief.y };
  return null;
}

// Critters nap when nobody has dug for a while.
export const isNapping = (s) => !!s.cfg.critters && s.idle >= RULES.critters.napAfter;

export const guardianActive = (s) => !!s.guardian && s.tiles[idx(s, s.guardian.x, s.guardian.y)].revealed;

// Squares within `steps` walking steps (4 directions), only through empty squares.
function bfs(s, from, steps) {
  const dist = new Map([[idx(s, from.x, from.y), 0]]);
  const q = [{ x: from.x, y: from.y }];
  for (let h = 0; h < q.length; h++) {
    const p = q[h], d = dist.get(idx(s, p.x, p.y));
    if (d >= steps) continue;
    for (const [dx, dy] of DIRS) {
      const x = p.x + dx, y = p.y + dy;
      if (!walkable(s, x, y) || occupied(s, x, y)) continue;
      const i = idx(s, x, y);
      if (dist.has(i)) continue;
      dist.set(i, d + 1);
      q.push({ x, y });
    }
  }
  return dist;
}

// The key or a chest that has not been dug up yet: critters never stop on these (they would block the dig).
const onTreasure = (s, x, y) => { const tl = s.tiles[idx(s, x, y)]; return (tl.kind === 'key' || tl.kind === 'chest') && !tl.dug; };

const pt = (s, i) => ({ x: i % s.cols, y: Math.floor(i / s.cols) });
const minPlayerDist = (s, p) => Math.min(...s.players.map((q) => (q.pos ? chebyshev(q.pos, p) : 99)));

// ---------- the key-thief critter ----------

// Choose where the thief goes next round (shown to the players as an arrow).
function thiefPlan(s, th, rng) {
  const reach = [...bfs(s, th, RULES.critters.thiefDash).keys()].map((i) => pt(s, i)).filter((p) => (p.x !== th.x || p.y !== th.y) && !onTreasure(s, p.x, p.y));
  if (th.carrying) {
    // Run away from everybody. Nowhere better to run? It is cornered and gives the key up.
    const here = minPlayerDist(s, th);
    let best = null;
    for (const p of reach) {
      const score = minPlayerDist(s, p) * 10 + Math.min(p.x, s.cols - 1 - p.x) + Math.min(p.y, s.rows - 1 - p.y);
      if (!best || score > best.score) best = { p, score };
    }
    return best && minPlayerDist(s, best.p) > here ? best.p : null;
  }
  const target = keySpot(s);
  if (!target || !reach.length) return null;
  let best = null;
  for (const p of reach) {
    const d = manhattan(p, target) * 100 + rng.int(100);
    if (!best || d < best.d) best = { p, d };
  }
  return manhattan(best.p, target) < manhattan(th, target) ? best.p : null;
}

function spawnThief(s, rng) {
  const target = keySpot(s);
  const edge = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    if ((x === 0 || y === 0 || x === s.cols - 1 || y === s.rows - 1) && walkable(s, x, y) && !occupied(s, x, y) && !onTreasure(s, x, y)) edge.push({ x, y });
  }
  const far = edge.filter((p) => !target || manhattan(p, target) >= 4);
  const pool = far.length ? far : edge;
  if (!pool.length) return null;
  const at = rng.pick(pool);
  return { x: at.x, y: at.y, plan: null, carrying: false, carried: 0, stun: 0, slow: 0 };
}

// ---------- roaming monsters ----------

function monsterPlan(s, m, rng) {
  let target = null;
  for (const p of s.players) if (p.pos && (!target || manhattan(p.pos, m) < manhattan(target, m))) target = p.pos;
  if (!target) return null;
  let best = null;
  const here = manhattan(m, target);
  for (const [dx, dy] of DIRS) {
    const x = m.x + dx, y = m.y + dy;
    if (!walkable(s, x, y)) continue;
    if (critterAt(s, x, y)) continue;
    const t = s.tiles[idx(s, x, y)];
    if ((t.kind === 'key' || t.kind === 'chest') && !t.dug) continue; // never sit on the treasure squares
    if (s.looseKey && s.looseKey.x === x && s.looseKey.y === y) continue;
    const d = manhattan({ x, y }, target) * 100 + rng.int(100);
    if (!best || d < best.d) best = { x, y, d, dist: manhattan({ x, y }, target) };
  }
  return best && best.dist < here ? { x: best.x, y: best.y } : null;
}

// ---------- plants that bite ----------

// Each plant marks one or two of the squares right next to it (up, down, left, right) as bite spots for the
// coming round. They are drawn on the board; a player still standing on one when the round ends gets bitten:
// no walking on their next turn (they can still dig). The spots change every round.
export function planPlants(s) {
  if (!s.terrain || !s.cfg || !s.cfg.critters) return s;
  const rng = makeRng(mixSeed(s.seed, s.levelIndex + 1, s.round, 0xb17e));
  const spots = [];
  s.terrain.forEach((k, i) => {
    if (k !== 'plant') return;
    const px = i % s.cols, py = Math.floor(i / s.cols);
    const opts = rng.shuffle(DIRS.map(([dx, dy]) => ({ x: px + dx, y: py + dy })).filter((q) => inBounds(s, q.x, q.y) && terrainAt(s, q.x, q.y) !== 'rock' && terrainAt(s, q.x, q.y) !== 'plant'));
    const n = Math.min(opts.length, RULES.critters.plantBiteSpots + (rng.next() < 0.4 ? 1 : 0));
    for (const q of opts.slice(0, n)) spots.push({ x: q.x, y: q.y, plant: { x: px, y: py } });
  });
  return { ...s, biteSpots: spots };
}

function plantBites(s, ev) {
  // Somebody bitten last round is safe from bites this round, so a plant can never hold the same player turn after turn.
  const safe = new Set(s.players.map((p, i) => (p.bitSafe ? i : -1)).filter((i) => i >= 0));
  let cur = safe.size ? { ...s, players: s.players.map((p) => (p.bitSafe ? { ...p, bitSafe: false } : p)) } : s;
  for (const b of s.biteSpots || []) {
    if (terrainAt(cur, b.plant.x, b.plant.y) !== 'plant') continue;
    const victim = cur.players.findIndex((p) => p.pos && p.pos.x === b.x && p.pos.y === b.y);
    if (victim < 0 || safe.has(victim)) continue;
    if (cur.players[victim].inv.armor > 0) {
      cur = { ...cur, players: setPlayer(cur, victim, (p) => { p.inv.armor -= 1; }) };
      ev.push({ type: 'armorBreak', player: victim });
      continue;
    }
    cur = { ...cur, players: setPlayer(cur, victim, (p) => { p.stunned = true; p.why = 'bite'; p.bitSafe = true; p.stats.grabbed = (p.stats.grabbed ?? 0) + 1; }) };
    ev.push({ type: 'plantBite', player: victim, x: b.x, y: b.y, plant: b.plant });
  }
  return cur;
}

// Plans for every monster (at the start of a level, and after every round).
export function planMonsters(s) {
  s = planPlants(s);
  if (!s.monsters || !s.monsters.length) return s;
  const rng = makeRng(mixSeed(s.seed, s.levelIndex + 1, s.round, 0x9a17));
  const monsters = s.monsters.map((m) => ({ ...m }));
  monsters.forEach((m, i) => {
    const view = { ...s, monsters };
    m.plan = m.stun > 0 ? null : monsterPlan(view, m, rng);
    void i;
  });
  return { ...s, monsters };
}

// ---------- the round: runs once after the last player of the round has finished ----------

export function critterRound(s) {
  if (!s.cfg.critters || s.phase !== 'playing') return s;
  let cur = { ...s, round: s.round + 1 };
  const rng = makeRng(mixSeed(s.seed, s.levelIndex + 1, cur.round, 0xc0de));
  const ev = [];

  // A long stretch without a single dig (a chase, or a stand-off): the critters get sleepy so the game can move on.
  if (isNapping(cur)) {
    if (cur.thief) {
      const carrying = cur.thief.carrying;
      ev.push({ type: 'thiefLeaves', x: cur.thief.x, y: cur.thief.y, dropped: carrying });
      cur = { ...cur, thief: null, thiefBackAt: cur.round + RULES.critters.thiefAway, looseKey: carrying ? { x: cur.thief.x, y: cur.thief.y } : cur.looseKey };
    }
    cur = { ...cur, monsters: cur.monsters.map((m) => ({ ...m, plan: null })) };
    if (cur.guardian && guardianActive(cur)) {
      const g = { ...cur.guardian, patience: cur.guardian.patience - 1 };
      if (g.patience <= 0) { cur = { ...cur, guardian: null }; ev.push({ type: 'guardianLeaves', x: g.x, y: g.y }); } else cur = { ...cur, guardian: g };
    }
    return { ...cur, events: [...cur.events, ...ev] };
  }

  // --- the thief ---
  const comesBack = cur.thiefUsed && (cur.thiefTrips || 1) < RULES.critters.thiefTrips && cur.round >= (cur.thiefBackAt || 0);
  if (!cur.thief && cur.thiefLevel && (!cur.thiefUsed || comesBack) && keySpot(cur)) {
    const th = spawnThief(cur, rng);
    if (th) {
      th.plan = null;
      cur = { ...cur, thief: th, thiefUsed: true, thiefTrips: (cur.thiefTrips || 0) + 1 };
      cur.thief.plan = thiefPlan(cur, cur.thief, rng);
      ev.push({ type: 'thiefAppears', x: th.x, y: th.y, plan: cur.thief.plan });
    }
  } else if (cur.thief) {
    cur = thiefRound(cur, rng, ev);
    if (!cur.thief) cur = { ...cur, thiefUsed: true, thiefBackAt: cur.round + RULES.critters.thiefAway };
  }

  cur = plantBites(cur, ev);

  // --- roaming monsters ---
  if (cur.monsters.length) cur = monstersRound(cur, ev);

  // --- the guardian gets bored once its chest has been found ---
  if (cur.guardian && guardianActive(cur)) {
    const g = { ...cur.guardian, patience: cur.guardian.patience - 1 };
    if (g.patience <= 0) { cur = { ...cur, guardian: null }; ev.push({ type: 'guardianLeaves', x: g.x, y: g.y }); }
    else cur = { ...cur, guardian: g };
  }

  cur = planMonsters(cur);
  return { ...cur, events: [...cur.events, ...ev] };
}

function thiefRound(s, rng, ev) {
  let th = { ...s.thief };
  let cur = { ...s, thief: th };
  if (th.stun > 0) { th.stun -= 1; th.plan = null; return cur; }
  // A thief that has lost the key for good is done for this level: it slinks away.
  if (th.leaving) {
    ev.push({ type: 'thiefLeaves', x: th.x, y: th.y, dropped: false });
    return { ...cur, thief: null };
  }
  // A thief in a net moves every other round.
  if (th.slow > 0) { th.slow -= 1; if (th.slow % 2 === 1) { return cur; } }

  // Move to the square we announced (or the nearest square to it if it is taken now).
  let goal = th.plan;
  if (goal && (occupied(cur, goal.x, goal.y) || !walkable(cur, goal.x, goal.y))) goal = null;
  if (!goal) goal = thiefPlan(cur, th, rng);
  if (goal) { th.x = goal.x; th.y = goal.y; }
  ev.push({ type: 'thiefMove', x: th.x, y: th.y });

  if (!th.carrying) {
    // Grab a loose key it ran onto, or the key out of the hands of an unprotected holder next to it.
    if (cur.looseKey && cur.looseKey.x === th.x && cur.looseKey.y === th.y) {
      th.carrying = true; th.carried = 0; cur = { ...cur, looseKey: null };
      ev.push({ type: 'thiefSteal', from: null, x: th.x, y: th.y });
    } else if (cur.holder !== null && cur.protect === 0 && chebyshev(th, cur.players[cur.holder].pos) <= 1) {
      const from = cur.holder;
      if (cur.players[from].inv.shield > 0) {
        // The key holder's shield stops the thief once: it bounces off, is dizzy, and gives up for this level.
        cur = { ...cur, players: setPlayer(cur, from, (p) => { p.inv.shield -= 1; }) };
        th.stun = RULES.critters.monsterStun; th.plan = null; th.leaving = true;
        ev.push({ type: 'shieldBlock', player: from, x: th.x, y: th.y });
        return { ...cur, thief: th };
      }
      th.carrying = true; th.carried = 0;
      cur = { ...cur, holder: null, protect: 0, idle: 0, players: setPlayer(cur, from, () => {}) };
      ev.push({ type: 'thiefSteal', from, x: th.x, y: th.y });
    }
  } else {
    th.carried += 1;
  }

  if (th.carrying) {
    // Bored of carrying, or cornered: it drops the key right here and leaves for good.
    th.plan = thiefPlan(cur, th, rng);
    if (th.carried >= RULES.critters.thiefHold || !th.plan) {
      ev.push({ type: 'thiefLeaves', x: th.x, y: th.y, dropped: true });
      return { ...cur, thief: null, looseKey: { x: th.x, y: th.y }, thiefUsed: true };
    }
  } else {
    th.plan = thiefPlan(cur, th, rng);
  }
  return { ...cur, thief: th };
}

// The thief loses the key (a hit, a bomb or a glove): it drops where it stands and is dizzy for a while.
function dropThiefKey(s) {
  const th = { ...s.thief, stun: RULES.critters.monsterStun, plan: null };
  const dropped = th.carrying;
  th.carrying = false; th.carried = 0;
  if (dropped) th.leaving = true; // it only gets one try per level
  return { ...s, thief: th, looseKey: dropped ? { x: s.thief.x, y: s.thief.y } : s.looseKey };
}

function monstersRound(s, ev) {
  let cur = { ...s, monsters: s.monsters.map((m) => ({ ...m })) };
  const rng = makeRng(mixSeed(s.seed, s.levelIndex + 1, cur.round, 0x5ca7));
  for (let i = 0; i < cur.monsters.length; i++) {
    const m = cur.monsters[i];
    if (m.stun > 0) { m.stun -= 1; m.plan = null; continue; }
    if (m.slow > 0) { m.slow -= 1; if (m.slow % 2 === 1) continue; }
    const goal = m.plan;
    if (!goal) continue;
    const victim = cur.players.findIndex((p) => p.pos && p.pos.x === goal.x && p.pos.y === goal.y);
    if (victim >= 0) {
      cur = monsterHit(cur, m, victim, rng, ev, i);
      continue;
    }
    if (occupied(cur, goal.x, goal.y) || !walkable(cur, goal.x, goal.y)) continue;
    m.x = goal.x; m.y = goal.y;
  }
  return cur;
}

// A monster reaches a player: a grub holds them (they cannot walk next turn); a swiper takes one power-up
// if they have one. Never coins, never the key. The monster then rests for 2 rounds.
function monsterHit(s, m, victim, rng, ev, i) {
  if (s.players[victim].inv.armor > 0) {
    ev.push({ type: 'armorBreak', player: victim });
    m.stun = RULES.critters.monsterRest; m.plan = null;
    return { ...s, players: setPlayer(s, victim, (p) => { p.inv.armor -= 1; }) };
  }
  m.stun = BIG[m.kind] ? RULES.critters.bigRest : RULES.critters.monsterRest; m.plan = null;
  if (m.kind === 'worm') {
    ev.push({ type: 'monsterTangle', monster: i, player: victim, x: m.x, y: m.y, kind: 'worm' });
    return { ...s, players: setPlayer(s, victim, (p) => { p.tangled = true; p.stats.grabbed = (p.stats.grabbed ?? 0) + 1; }) };
  }
  if (m.kind === 'butterfly') {
    const me = s.players[victim].pos;
    const dx = Math.sign(me.x - m.x) || 1, dy = Math.sign(me.y - m.y);
    let x = me.x, y = me.y;
    for (let n = 0; n < 2; n++) {
      const nx = x + dx, ny = dy && n === 1 ? y + dy : y;
      if (!inBounds(s, nx, ny) || !walkable(s, nx, ny) || s.players.some((q) => q.pos && q.pos.x === nx && q.pos.y === ny) || critterAt(s, nx, ny)) break;
      const tl = s.tiles[idx(s, nx, ny)];
      if (terrainAt(s, nx, ny) || ((tl.kind === 'key' || tl.kind === 'chest') && !tl.dug)) break;
      x = nx; y = ny;
    }
    ev.push({ type: 'monsterDazzle', monster: i, player: victim, x: m.x, y: m.y, to: { x, y }, kind: 'butterfly' });
    return { ...s, players: setPlayer(s, victim, (p) => { p.pos = { x, y }; }) };
  }
  const inv = s.players[victim].inv;
  const have = ITEMS.filter((k) => inv[k] > 0);
  if ((m.kind === 'swiper' || BIG[m.kind]) && have.length) {
    const item = rng.pick(have);
    ev.push({ type: 'monsterSwipe', monster: i, player: victim, item, x: m.x, y: m.y, kind: m.kind });
    // A big monster swipes AND grabs: you lose a power-up and your next walk.
    return { ...s, players: setPlayer(s, victim, (p) => { p.inv[item] -= 1; if (BIG[m.kind]) { p.stunned = true; p.why = 'big'; p.stats.grabbed = (p.stats.grabbed ?? 0) + 1; } }) };
  }
  ev.push({ type: 'monsterGrab', monster: i, player: victim, x: m.x, y: m.y, kind: m.kind });
  return { ...s, players: setPlayer(s, victim, (p) => { p.stunned = true; p.why = BIG[m.kind] ? 'big' : 'grub'; p.stats.grabbed = (p.stats.grabbed ?? 0) + 1; }) };
}

// ---------- sword, net, glove and bomb against critters ----------

// Where a critter lands when it is shoved away from `from`: up to `n` empty squares in a line.
function knockBack(s, pos, from, n) {
  const dx = Math.sign(pos.x - from.x), dy = Math.sign(pos.y - from.y);
  let x = pos.x, y = pos.y;
  for (let k = 0; k < n; k++) {
    const nx = x + dx, ny = y + dy;
    if (!walkable(s, nx, ny) || occupied(s, nx, ny)) break;
    const tl = s.tiles[idx(s, nx, ny)];
    if ((tl.kind === 'key' || tl.kind === 'chest') && !tl.dug) break; // never shove a critter onto the treasure
    if (s.looseKey && s.looseKey.x === nx && s.looseKey.y === ny) break;
    x = nx; y = ny;
  }
  return { x, y };
}
export { knockBack };

// The first critter or plant in each straight line (8 directions) within bowReach. Rocks and other plants block the line.
function bowTargets(s, me) {
  const out = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    for (let n = 1; n <= RULES.critters.bowReach; n++) {
      const x = me.x + dx * n, y = me.y + dy * n;
      if (!inBounds(s, x, y)) break;
      if (thiefAt(s, x, y)) { out.push({ kind: 'thief', x, y }); break; }
      const mi = s.monsters.findIndex((m) => m.x === x && m.y === y);
      if (mi >= 0) { out.push({ kind: 'monster', i: mi, x, y }); break; }
      const tr = terrainAt(s, x, y);
      if (tr === 'plant') { out.push({ kind: 'plant', x, y }); break; }
      if (tr === 'rock') break;
    }
  }
  return out;
}

// Things a player could hit or net from where they stand.
export function toolTargets(s, item, who = s.active) {
  const me = s.players[who].pos;
  if (!me || !s.cfg.critters) return [];
  if (item === 'bow') return bowTargets(s, me);
  const reach = item === 'net' ? RULES.critters.netReach : 1;
  const out = [];
  if (s.thief && chebyshev(me, s.thief) <= reach) out.push({ kind: 'thief', x: s.thief.x, y: s.thief.y });
  s.monsters.forEach((m, i) => { if (chebyshev(me, m) <= reach) out.push({ kind: 'monster', i, x: m.x, y: m.y }); });
  if (item === 'sword' && guardianActive(s) && chebyshev(me, s.guardian) <= 1) out.push({ kind: 'guardian', x: s.guardian.x, y: s.guardian.y });
  return out;
}

// Hit one critter with a sword, bomb or glove. Returns the new state and an event, or a reason it failed.
export function hitCritter(s, target, how, from) {
  if (target.kind === 'guardian') {
    const g = s.guardian;
    if (!g) return { fail: 'no-target' };
    if (g.lastHitTurn === s.turn) return { fail: 'guardian-dizzy' };
    const hits = g.hits + 1;
    if (hits >= RULES.critters.guardianHits) return { state: { ...s, guardian: null }, event: { type: 'guardianDown', x: g.x, y: g.y, how } };
    return { state: { ...s, guardian: { ...g, hits, lastHitTurn: s.turn } }, event: { type: 'guardianHit', x: g.x, y: g.y, hits, how } };
  }
  if (target.kind === 'thief') {
    if (!s.thief) return { fail: 'no-target' };
    const lands = how === 'bomb' || how === 'bow' ? { x: s.thief.x, y: s.thief.y } : knockBack(s, s.thief, from, RULES.gloveShove);
    const dropped = s.thief.carrying;
    let ns = dropThiefKey(s);
    ns = { ...ns, thief: { ...ns.thief, x: lands.x, y: lands.y }, looseKey: dropped ? { x: s.thief.x, y: s.thief.y } : ns.looseKey };
    return { state: ns, event: { type: 'thiefHit', x: lands.x, y: lands.y, dropped, how } };
  }
  if (target.kind === 'monster') {
    const m = s.monsters[target.i];
    if (!m) return { fail: 'no-target' };
    const lands = how === 'bomb' || how === 'bow' ? { x: m.x, y: m.y } : knockBack(s, m, from, RULES.gloveShove);
    const monsters = s.monsters.map((q, i) => (i === target.i ? { ...q, x: lands.x, y: lands.y, stun: BIG[q.kind] ? RULES.critters.bigStun : RULES.critters.monsterStun, plan: null } : q));
    return { state: { ...s, monsters }, event: { type: 'monsterHit', monster: target.i, x: lands.x, y: lands.y, how } };
  }
  return { fail: 'no-target' };
}

// Net: slows a critter (it moves every other round for a while).
export function netCritter(s, target) {
  if (target.kind === 'thief' && s.thief) return { ...s, thief: { ...s.thief, slow: RULES.critters.netSlow } };
  if (target.kind === 'monster' && s.monsters[target.i]) {
    return { ...s, monsters: s.monsters.map((m, i) => (i === target.i ? { ...m, slow: RULES.critters.netSlow } : m)) };
  }
  return null;
}

// A bomb blasts the row: critters in it are stunned (a thief drops the key), plants are blown away,
// and the guardian counts it as a hit.
export function bombCritters(s, row, from) {
  let cur = s;
  const events = [];
  if (cur.thief && cur.thief.y === row) {
    const r = hitCritter(cur, { kind: 'thief' }, 'bomb', from);
    if (r.state) { cur = r.state; events.push(r.event); }
  }
  cur.monsters.forEach((m, i) => {
    if (m.y !== row) return;
    const r = hitCritter(cur, { kind: 'monster', i }, 'bomb', from);
    if (r.state) { cur = r.state; events.push(r.event); }
  });
  if (cur.guardian && cur.guardian.y === row && guardianActive(cur)) {
    const r = hitCritter(cur, { kind: 'guardian' }, 'bomb', from);
    if (r.state) { cur = r.state; events.push(r.event); }
  }
  return { state: cur, events };
}

// ---------- friendly ambient critters (decoration only) ----------

const AMBIENT = {
  grass: 'butterfly', dirt: 'worm', stone: 'beetle', ores: 'bat', lava: 'firefly', mushroom: 'firefly',
  lake: 'fish', frozen: 'butterfly', swamp: 'worm', underworld: 'bat', dragon: 'bat', crystal: 'firefly', impossible: 'butterfly',
};
const AMBIENT_COUNT = 4;

// A few friendly critters per level. They only wander around the edge of the board: they never
// touch the game, hide a square or change a rule.
export function ambientCritters(seed, levelIndex, biome) {
  const rng = makeRng(mixSeed(seed, levelIndex + 1, 0xa3b1e));
  const kind = AMBIENT[biome] ?? 'butterfly';
  const out = [];
  for (let k = 0; k < AMBIENT_COUNT; k++) {
    out.push({ kind, phase: rng.next(), speed: 0.012 + rng.next() * 0.01, lane: 0.3 + rng.next() * 0.7, wobble: rng.next() * 6.28, dir: rng.next() < 0.5 ? 1 : -1, hue: rng.int(4) });
  }
  return out;
}

// Where a critter is at time `t` (seconds), going round a loop just outside the board rectangle
// `box` = {x0, y0, x1, y1}. Returns {x, y, angle, flap}. The same inputs always give the same answer.
export function ambientPos(c, t, box, margin = 34) {
  const w = box.x1 - box.x0 + margin * 2, h = box.y1 - box.y0 + margin * 2;
  const per = 2 * (w + h);
  const u = (((c.phase + c.dir * c.speed * t) % 1) + 1) % 1;
  let d = u * per;
  const off = (1 - c.lane) * margin * 0.6 + Math.sin(t * 1.3 + c.wobble) * 6;
  const left = box.x0 - margin + off, top = box.y0 - margin + off, right = box.x1 + margin - off, bottom = box.y1 + margin - off;
  let x, y, angle;
  if (d < w) { x = left + d; y = top; angle = 0; }
  else if ((d -= w) < h) { x = right; y = top + d; angle = Math.PI / 2; }
  else if ((d -= h) < w) { x = right - d; y = bottom; angle = Math.PI; }
  else { d -= w; x = left; y = bottom - d; angle = -Math.PI / 2; }
  if (c.dir < 0) angle += Math.PI;
  return { x, y: y + Math.sin(t * 2 + c.wobble) * 3, angle, flap: Math.sin(t * 14 + c.wobble) };
}
