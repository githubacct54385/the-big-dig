// Two simple bots used for fairness playtests. They only use information a human could see:
// revealed tiles and the metal detector hint (never hidden tile contents).
// A bot call plays one whole turn: move, maybe power-ups, then dig, steal or pass.
import {
  moveTo, dig, steal, pass, useItem, grapple, grappleTargets, digSquares, stealSpots, canDigHere,
  canStealFrom, reachable, terrainAt, visibleKind, canDigTile, walkDistance, turnDistance, gloveTargets, push, pushArg, swing, shoot, throwNet, RULES,
} from './logic.js';
import { toolTargets, guardianActive } from './critters.js';

const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

const turnOver = (cur, me) => cur.active !== me || cur.phase !== 'playing';

// Finish the turn from where we stand: dig if we can, else steal if we can, else pass.
function finish(cur) {
  if (canDigHere(cur)) return dig(cur);
  if (canStealFrom(cur)) return steal(cur);
  return pass(cur);
}

// Walk to the reachable square closest to `target` (real walking cost, around boulders and
// through mud; ties: fewest steps), then finish. If nothing is closer than where we stand, we
// shuffle sideways on a tie (rotating by turn number) so a bot never freezes behind mud or a hole.
function approach(cur, target) {
  const me = cur.active;
  const here = cur.players[me].pos;
  const wd = walkDistance(cur, target);
  const td = turnDistance(cur, target);
  const dd = (r) => (td.get(r.y * cur.cols + r.x) ?? 99) * 100 + (wd.get(r.y * cur.cols + r.x) ?? 99);
  const own = dd(here);
  // Bots keep off trap tiles (they would lose a turn) and teleport pads (they do not plan around the jump), unless that is the only
  // way forward (then they take the pad or trap, like a child would).
  const special = (r) => ['trap', 'pad'].includes(terrainAt(cur, r.x, r.y)) && !(r.x === target.x && r.y === target.y);
  const all = reachable(cur).filter((r) => r.x !== here.x || r.y !== here.y);
  let best = null;
  // First anything that gets closer (keeping off traps and pads if possible); only then a sideways shuffle.
  const pools = [all.filter((r) => !special(r)), all].map((opts) => opts.sort((a, b) => dd(a) - dd(b) || a.cost - b.cost));
  for (const opts of pools) if (!best && opts[0] && dd(opts[0]) < own) best = opts[0];
  for (const opts of pools) {
    const ties = opts.filter((r) => dd(r) === own);
    if (!best && ties.length) best = ties[cur.turn % ties.length];
  }
  let next = cur;
  if (best) next = moveTo(cur, best.x, best.y);
  return turnOver(next, me) ? next : finish(next);
}

// Walk exactly to `target` (it must be one of the reachable squares), then dig.
function goAndDig(cur, target) {
  const next = moveTo(cur, target.x, target.y);
  return turnOver(next, cur.active) ? next : dig(next);
}

function randomTurn(s, rng) {
  let cur = s;
  const me = cur.active;
  // Sometimes use a power-up first.
  const inv = (k) => cur.players[me].inv[k];
  if (inv('boots') > 0 && !cur.boosted && rng.next() < 0.3) cur = useItem(cur, 'boots');
  if (inv('grapple') > 0 && rng.next() < 0.3) {
    const { pulls, grab } = grappleTargets(cur);
    const all = [...pulls, ...grab];
    if (all.length) {
      const t = rng.pick(all);
      cur = grapple(cur, t.x, t.y);
      if (turnOver(cur, me)) return cur;
    }
  }
  if (inv('glove') > 0 && rng.next() < 0.3) {
    const t = gloveTargets(cur);
    if (t.length) return push(cur, pushArg(rng.pick(t)));
  }
  if (inv('net') > 0 && rng.next() < 0.5) {
    const t = toolTargets(cur, 'net');
    if (t.length) { cur = throwNet(cur, rng.pick(t)); if (turnOver(cur, me)) return cur; }
  }
  if (inv('bow') > 0 && rng.next() < 0.5) {
    const t = toolTargets(cur, 'bow');
    if (t.length) return shoot(cur, rng.pick(t));
  }
  if (inv('sword') > 0 && rng.next() < 0.5) {
    const t = toolTargets(cur, 'sword');
    if (t.length) return swing(cur, rng.pick(t));
  }
  for (const item of ['bomb', 'detector']) {
    if (inv(item) > 0 && rng.next() < 0.3) {
      cur = useItem(cur, item);
      if (turnOver(cur, me)) return cur;
    }
  }
  // Anybody standing on a half-dug chest keeps digging it (a child would).
  const at = cur.players[me].pos;
  if (visibleKind(cur.tiles[at.y * cur.cols + at.x]) === 'chest' && canDigHere(cur)) return dig(cur);
  // A key holder who stands on the found chest opens it (a child would). And now and then
  // they wander over to it: the chest needs a still turn, so they must arrive first.
  if (cur.holder === me) {
    const chest = [];
    for (let y = 0; y < cur.rows; y++) for (let x = 0; x < cur.cols; x++) if (visibleKind(cur.tiles[y * cur.cols + x]) === 'lockedChest') chest.push({ x, y });
    if (chest.length) {
      const here = cur.players[me].pos;
      if (chest[0].x === here.x && chest[0].y === here.y && canDigHere(cur)) return dig(cur);
      // After a long stretch with no dig the holder stops dithering and goes straight there.
      if (cur.idle >= 20 || rng.next() < 0.6) return approach(cur, chest[0]);
    }
  }
  if (cur.looseKey && cur.holder === null && rng.next() < 0.5) return approach(cur, cur.looseKey);
  const digs = digSquares(cur);
  const spots = stealSpots(cur);
  const n = digs.length + (spots.length ? 1 : 0);
  if (n === 0) {
    // Nothing to dig in reach: walk toward a random square that could be dug, then pass.
    const targets = [];
    for (let y = 0; y < cur.rows; y++) for (let x = 0; x < cur.cols; x++) if (canDigTile(cur, x, y)) targets.push({ x, y });
    return targets.length ? approach(cur, rng.pick(targets)) : pass(cur);
  }
  if (cur.idle >= 20 && digs.length) return goAndDig(cur, rng.pick(digs)); // enough chasing: somebody dig
  const k = rng.int(n);
  if (k < digs.length) return goAndDig(cur, digs[k]);
  const spot = rng.pick(spots);
  const next = moveTo(cur, spot.x, spot.y);
  return turnOver(next, me) ? next : steal(next);
}

// Everybody is on the same side against the key thief and the chest guardian. Returns a finished turn, or null.
function critterPlan(cur, rng) {
  const me = cur.active;
  const inv = cur.players[me].inv;
  const th = cur.thief;
  if (th && th.carrying) {
    if (canStealFrom(cur)) return steal(cur);
    const near = toolTargets(cur, 'sword').find((g) => g.kind === 'thief');
    if (near && inv.sword > 0) return swing(cur, near);
    const glove = gloveTargets(cur).find((g) => g.kind === 'thief');
    if (glove && inv.glove > 0) return push(cur, pushArg(glove));
    const { grab } = grappleTargets(cur);
    const hook = grab.find((g) => g.thief);
    if (hook && inv.grapple > 0) return grapple(cur, hook.x, hook.y);
    const spots = stealSpots(cur);
    if (spots.length) {
      spots.sort((a, b) => a.cost - b.cost);
      const next = moveTo(cur, spots[0].x, spots[0].y);
      return turnOver(next, me) ? next : steal(next);
    }
    if (inv.net > 0 && toolTargets(cur, 'net').some((g) => g.kind === 'thief')) {
      const netted = throwNet(cur, toolTargets(cur, 'net').find((g) => g.kind === 'thief'));
      if (netted.lastBlocked === null) return approach(netted, th);
    }
    return approach(cur, th);
  }
  if (guardianActive(cur) && inv.sword > 0) {
    const hit = toolTargets(cur, 'sword').find((g) => g.kind === 'guardian');
    if (hit) { const r = swing(cur, hit); if (r.lastBlocked === null) return r; }
    else return approach(cur, cur.guardian);
  }
  return null;
}

function greedyTurn(s, rng) {
  // Stalemate breaker: after a long stretch with no digging (boulders, holes and a blocker can
  // pin two careful players in place), wander like a random player until somebody digs.
  if (s.idle >= 8) return randomTurn(s, rng);
  let cur = s;
  const me = cur.active;
  const chased = critterPlan(cur, rng);
  if (chased) return chased;
  const find = (pred) => {
    const out = [];
    for (let y = 0; y < cur.rows; y++) for (let x = 0; x < cur.cols; x++) {
      if (pred(visibleKind(cur.tiles[y * cur.cols + x]), x, y)) out.push({ x, y });
    }
    return out;
  };
  const lockedKnown = find((k) => k === 'lockedChest');

  // Head for a goal square: dig it if we can reach it this turn (using boots or the hook if
  // that makes it possible), otherwise walk as close as we can.
  const goTo = (target) => {
    if (digSquares(cur).some((r) => r.x === target.x && r.y === target.y)) return goAndDig(cur, target);
    const inv = cur.players[me].inv;
    const here = cur.players[me].pos;
    if (inv.grapple > 0 && (target.x === here.x || target.y === here.y) && dist(here, target) <= RULES.grappleSelf &&
        dist(here, target) > cur.steps) {
      const g = grapple(cur, target.x, target.y);
      if (turnOver(g, me)) return g;
      if (g.lastBlocked === null) { cur = g; return goAndDig(cur, target); }
    }
    if (inv.boots > 0 && !cur.boosted && dist(here, target) > cur.steps && dist(here, target) <= cur.steps + RULES.bootsBonus) {
      cur = useItem(cur, 'boots');
      if (digSquares(cur).some((r) => r.x === target.x && r.y === target.y)) return goAndDig(cur, target);
    }
    return approach(cur, target);
  };

  // 1. Open the locked chest if we hold the key.
  if (cur.holder === me && lockedKnown.length) return goTo(lockedKnown[0]);
  // 2. Open a plain chest we can see.
  const plain = find((k) => k === 'chest');
  if (plain.length) return goTo(plain[0]);
  // 3a. A key a push knocked loose: run onto it.
  if (cur.looseKey) return approach(cur, cur.looseKey);
  // 3. Grab a key we can see.
  const key = find((k) => k === 'key');
  if (key.length && cur.holder !== me) return goTo(key[0]);
  // 4. Steal when it is worth it.
  if (cur.holder !== null && cur.holder !== me && cur.protect === 0) {
    const worth = lockedKnown.length > 0 || (cur.cfg.stealCost === 0 && rng.next() < 0.5);
    if (worth && cur.players[me].money >= cur.cfg.stealCost) {
      // Bomb right next to the holder: the key drops, then run onto it.
      const theirs = cur.players[cur.holder].pos, mine = cur.players[me].pos;
      const close = Math.max(Math.abs(theirs.x - mine.x), Math.abs(theirs.y - mine.y)) <= RULES.bombReach;
      if (cur.players[me].inv.bomb > 0 && close && (cur.cfg.stealCost > 0 || rng.next() < 0.5)) {
        const next = useItem(cur, 'bomb');
        return turnOver(next, me) ? next : greedyTurn(next, rng);
      }
      // Push glove: knocks the key loose and stuns the holder, and costs no coins.
      if (cur.players[me].inv.glove > 0) {
        const hit = gloveTargets(cur).find((g) => g.player === cur.holder);
        if (hit && (cur.cfg.stealCost > 0 || rng.next() < 0.5)) return push(cur, hit.player);
      }
      if (canStealFrom(cur)) return steal(cur);
      const spots = stealSpots(cur);
      if (spots.length) {
        spots.sort((a, b) => a.cost - b.cost);
        const next = moveTo(cur, spots[0].x, spots[0].y);
        return turnOver(next, me) ? next : steal(next);
      }
      const { grab } = grappleTargets(cur);
      if (cur.players[me].inv.grapple > 0 && grab.length) return grapple(cur, grab[0].x, grab[0].y);
      // Chase the holder (boots help if they put the holder within reach).
      if (cur.players[me].inv.boots > 0 && !cur.boosted) {
        const boosted = useItem(cur, 'boots');
        if (stealSpots(boosted).length) cur = boosted;
      }
      const spots2 = stealSpots(cur);
      if (spots2.length) {
        spots2.sort((a, b) => a.cost - b.cost);
        const next = moveTo(cur, spots2[0].x, spots2[0].y);
        return turnOver(next, me) ? next : steal(next);
      }
      return approach(cur, cur.players[cur.holder].pos);
    }
  }
  const hidden = find((k) => k === 'hidden');
  // 5. Bomb the row with the most hidden tiles (walk into that row first).
  if (cur.players[me].inv.bomb > 0 && hidden.length > 0) {
    const reach = reachable(cur);
    const rows = new Array(cur.rows).fill(0);
    for (const h of hidden) rows[h.y] += 1;
    let bestRow = -1;
    for (const r of reach) if (bestRow < 0 || rows[r.y] > rows[bestRow]) bestRow = r.y;
    if (bestRow >= 0 && rows[bestRow] >= 3) {
      const spot = reach.filter((r) => r.y === bestRow).sort((a, b) => a.cost - b.cost)[0];
      cur = moveTo(cur, spot.x, spot.y);
      if (turnOver(cur, me)) return cur;
      cur = useItem(cur, 'bomb');
      if (turnOver(cur, me)) return cur;
      return greedyTurn(cur, rng);
    }
  }
  const opts = digSquares(cur);
  if (opts.length === 0) {
    // Nothing to dig in reach: walk toward the nearest square we could dig.
    let near = null;
    const here = cur.players[me].pos;
    const wdHere = walkDistance(cur, here), tdHere = turnDistance(cur, here, { from: true });
    for (let y = 0; y < cur.rows; y++) for (let x = 0; x < cur.cols; x++) {
      if (!canDigTile(cur, x, y)) continue;
      const d = (tdHere.get(y * cur.cols + x) ?? 99) * 100 + (wdHere.get(y * cur.cols + x) ?? 99);
      if (!near || d < near.d) near = { x, y, d };
    }
    return near ? approach(cur, near) : pass(cur);
  }
  // 6. Metal detector: walk to a square, probe it, and dig near the answer.
  if (cur.players[me].inv.detector > 0 && hidden.length > 0) {
    const probe = rng.pick(opts);
    cur = moveTo(cur, probe.x, probe.y);
    if (turnOver(cur, me)) return cur;
    cur = useItem(cur, 'detector');
    const lvl = cur.hint.level;
    const near = digSquares(cur).filter((o) => {
      const d = dist(o, probe);
      return lvl === 'hot' ? d <= 2 : lvl === 'warm' ? d > 2 && d <= 4 : d > 4;
    });
    if (near.length) return goAndDig(cur, rng.pick(near));
    return finish(cur);
  }
  return goAndDig(cur, rng.pick(opts));
}

export const BOTS = { random: randomTurn, greedy: greedyTurn };

export function botTurn(s, kind, rng) {
  const out = BOTS[kind](s, rng);
  // Safety net: a bot must always end its turn (or the level).
  return out.active === s.active && out.phase === 'playing' && out.turn === s.turn ? pass(out) : out;
}
