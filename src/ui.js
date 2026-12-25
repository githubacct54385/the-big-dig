// Pure helpers that decide what the screen should tell the active player (prompts, which
// actions are possible, where a hook can go). No DOM, canvas or clock, so they can be tested.
import { canDigHere, canStealFrom, stealSpots, reachable, digSquares, grappleTargets, canUseBoots, gloveTargets, terrainAt, PASSIVE, RULES } from './logic.js';
import { toolTargets, guardianActive } from './critters.js';

// Order matters: this is the order of the power-up slots on a player card.
export const ITEM_ORDER = ['detector', 'bomb', 'boots', 'grapple', 'glove', 'sword', 'net', 'bow', 'armor', 'shield'];
// The slots on a card: the sword, net, bow, armor and shield only show when monsters are on.
export const itemOrder = (s) => (s.cfg.critters ? ITEM_ORDER : ITEM_ORDER.slice(0, 5));
export const ITEM_INFO = {
  detector: { label: 'Detect', key: 'd', prompt: 'Press D to use the Metal Detector!' },
  bomb: { label: 'Bomb', key: 'b', prompt: 'Press B to blow up your row!' },
  boots: { label: 'Boots', key: 's', prompt: 'Press S to preview the boots!' },
  grapple: { label: 'Hook', key: 'g', prompt: 'Press G to throw the Grappling Hook!' },
  glove: { label: 'Glove', key: 'f', prompt: 'Press F to PUNCH what is next to you!' },
  sword: { label: 'Sword', key: 'w', prompt: 'Press W to swing your Sword!' },
  net: { label: 'Net', key: 'e', prompt: 'Press E to throw your Net!' },
  bow: { label: 'Bow', key: 'a', prompt: 'Press A to aim your Bow: 3 squares in a line!' },
  armor: { label: 'Armor', key: '', prompt: 'Your armor blocks the next hit.' },
  shield: { label: 'Shield', key: '', prompt: 'Your shield stops the key thief once.' },
};

// Is this power-up worth using right now? (It must be owned, and make sense.)
export function itemUsable(s, item, who = s.active) {
  if (s.phase !== 'playing' || who !== s.active) return false;
  if (s.players[who].inv[item] < 1) return false;
  if (item === 'boots') return canUseBoots(s, who);
  if (item === 'grapple') {
    const t = grappleTargets(s, who);
    return t.pulls.length + t.grab.length > 0;
  }
  if (item === 'glove') return gloveTargets(s, who).length > 0;
  if (PASSIVE.includes(item)) return false;
  if (item === 'sword' || item === 'net' || item === 'bow') return toolTargets(s, item, who).length > 0;
  return true;
}

export function usableItems(s) {
  return itemOrder(s).filter((k) => itemUsable(s, k));
}

// The big buttons for the active player's finishing actions.
export function actionState(s) {
  const holder = s.holder;
  const me = s.active;
  const canDig = canDigHere(s);
  const canSteal = canStealFrom(s);
  let stealWhy = '';
  if (!canSteal) {
    if (s.thief && s.thief.carrying) stealWhy = 'Chase the thief!';
    else if (holder === null) stealWhy = 'Nobody has the key';
    else if (holder === me) stealWhy = 'You have the key';
    else if (s.protect > 0) stealWhy = 'Key is protected';
    else if (s.players[me].money < s.cfg.stealCost) stealWhy = `Costs ${s.cfg.stealCost} coins`;
    else stealWhy = 'Get closer';
  }
  return { dig: { enabled: canDig }, steal: { enabled: canSteal, why: stealWhy }, pass: { enabled: true } };
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// Why a player cannot walk (or can only take one step) this turn. Shown at the start of their turn.
export const HELD_WHY = {
  bite: 'A plant bit you last round.',
  push: 'You were pushed last round.',
  blast: 'A bomb blew you back last round.',
  grub: 'A grub grabbed you last round.',
  big: 'A big monster grabbed you last round.',
  worm: 'A worm tangled you: only 1 step.',
  stun: 'You are dizzy.',
  trap: 'You stepped on a trap, so this turn is skipped.',
};

// Two short lines that say what to do next. Written for a 6-year-old reader.
export function turnPrompt(s) {
  const a = actionState(s);
  const left = s.steps;
  const pos = s.players[s.active].pos;
  if (terrainAt(s, pos.x, pos.y) === 'trap') return { title: 'You are on a TRAP!', sub: 'End your turn here and you skip the next one. Move off!' };
  if (s.held && !s.moved && s.held !== 'trap') {
    const why = HELD_WHY[s.held] ?? HELD_WHY.stun;
    if (s.held === 'worm') return { title: 'Tangled! Only 1 step this turn', sub: why };
    if (a.dig.enabled) return { title: 'No walking this turn: dig here!', sub: `${why} You can still dig.` };
    return { title: 'No walking this turn', sub: `${why} Press P to skip.` };
  }
  const steps = left > 0 ? `${plural(left, 'step')} left` : 'No steps left';
  if (a.steal.enabled && s.thief && s.thief.carrying) return { title: 'Take the key back from the thief!', sub: 'Press T or click Steal. It is free.' };
  if (a.steal.enabled && a.dig.enabled) return { title: 'Dig here, or steal the key!', sub: `${steps}. Space digs. T steals.` };
  if (a.steal.enabled) return { title: 'You can STEAL the key!', sub: 'Press T or click Steal.' };
  const under = s.tiles[pos.y * s.cols + pos.x];
  if (a.dig.enabled && under.kind === 'chest' && !under.locked && under.revealed) return { title: 'Keep digging the chest!', sub: `${plural(under.digsLeft, 'more dig')} to go. Press Space or click Dig here.` };
  if (a.dig.enabled) return { title: 'Dig where you stand!', sub: `${steps}. Press Space or click Dig here.` };
  const standing = s.tiles[s.players[s.active].pos.y * s.cols + s.players[s.active].pos.x];
  const here = s.players[s.active].pos;
  const ht = s.tiles[here.y * s.cols + here.x];
  if (s.holder === s.active && ht.kind === 'chest' && ht.locked && ht.revealed && guardianActive(s)) return { title: 'A guardian sleeps on the chest!', sub: 'Hit it twice with swords (W), or use a bomb.' };
  if (s.holder === s.active && ht.kind === 'chest' && ht.locked && ht.revealed && s.moved) return { title: 'Your chest is here!', sub: 'Skip now (P). Dig here next turn to open it.' };
  if (left > 0) return { title: 'Move to a bright square', sub: standing.dug ? `${steps}. Already dug here: find a fresh square.` : `${steps}. Click a square or use the arrows.` };
  return { title: 'No dig here', sub: 'Press P or click Skip to end your turn.' };
}

// "Press B to use your Bomb!" for the first usable item, rotating through them with `tick`.
export function itemPrompt(s, tick = 0) {
  const items = usableItems(s);
  if (!items.length) return null;
  const k = items[Math.floor(tick) % items.length];
  return { item: k, text: contextPrompt(s, k), count: items.length };
}

const KIND_NAME = { plant: 'plant', thief: 'key thief', guardian: 'guardian', player: 'player', grub: 'grub', swiper: 'swiper', worm: 'worm', butterfly: 'butterfly', dragon: 'dragon', beast: 'big beast', golem: 'crystal golem' };
// What a thing the tool can reach is called ("plant", "grub", "Mia"...).
export function targetName(s, t) {
  if (t.kind === 'player') return s.players[t.player].name;
  if (t.kind === 'monster') return KIND_NAME[s.monsters[t.i]?.kind] ?? 'monster';
  return KIND_NAME[t.kind] ?? t.kind;
}

// "Press F to punch the plant!": says what the power-up will hit right now, not just what it is.
export function contextPrompt(s, item, who = s.active) {
  const info = ITEM_INFO[item];
  const names = (list) => [...new Set(list.map((t) => targetName(s, t)))];
  const join = (a) => (a.length > 2 ? `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}` : a.join(' or '));
  if (item === 'glove') { const n = names(gloveTargets(s, who)); if (n.length) return `Press F to ${n.every((x) => x === 'plant') ? 'punch' : 'push'} the ${join(n)}!`; }
  if (item === 'sword' || item === 'net' || item === 'bow') {
    const n = names(toolTargets(s, item, who));
    if (n.length) return item === 'bow' ? `Press A to aim at the ${join(n)}!` : `Press ${info.key.toUpperCase()} to ${item === 'sword' ? 'swing at' : 'net'} the ${join(n)}!`;
  }
  if (item === 'grapple') {
    const t = grappleTargets(s, who);
    if (t.grab.length) return 'Press G to GRAB the key!';
    return 'Press G to zip across with the hook!';
  }
  if (item === 'bomb') {
    const row = s.players[who].pos.y;
    const hit = [];
    for (let x = 0; x < s.cols; x++) { const tr = terrainAt(s, x, row); if (tr === 'plant' || tr === 'rock') hit.push(tr); }
    if (hit.length) return `Press B to blast the ${[...new Set(hit)].join(' and ')} in your row!`;
  }
  return info.prompt;
}

// Small key badges to draw on the board so the player sees what each usable tool will hit:
// [{ x, y, key, item }]. The hook's key-grab square is included.
export function toolBadges(s, who = s.active) {
  const out = [];
  if (s.phase !== 'playing' || who !== s.active) return out;
  const inv = s.players[who].inv;
  if (inv.glove > 0) for (const t of gloveTargets(s, who)) out.push({ x: t.x, y: t.y, key: 'F', item: 'glove' });
  for (const item of ['sword', 'net', 'bow']) if (inv[item] > 0) for (const t of toolTargets(s, item, who)) out.push({ x: t.x, y: t.y, key: ITEM_INFO[item].key.toUpperCase(), item });
  if (inv.grapple > 0) for (const t of grappleTargets(s, who).grab) out.push({ x: t.x, y: t.y, key: 'G', item: 'grapple' });
  return out;
}

// Every straight line the bow can shoot along, up to bowReach: the squares it flies over, ending at the first thing it hits.
export function bowLanes(s, who = s.active) {
  const me = s.players[who].pos;
  const hits = toolTargets(s, 'bow', who);
  const lanes = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const squares = [];
    let hit = null;
    for (let n = 1; n <= RULES.critters.bowReach; n++) {
      const x = me.x + dx * n, y = me.y + dy * n;
      if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) break;
      if (terrainAt(s, x, y) === 'rock') break;
      squares.push({ x, y });
      const t = hits.find((g) => g.x === x && g.y === y);
      if (t) { hit = t; break; }
    }
    if (squares.length) lanes.push({ dx, dy, squares, hit });
  }
  return lanes;
}

// Keyboard aim for the hook: an arrow key means "that way". Grab the key holder if they are in
// that line and in range, else pull as far as possible (up to the hook's reach).
export function grappleDirection(s, dx, dy, who = s.active) {
  const me = s.players[who].pos;
  const t = grappleTargets(s, who);
  const sx = Math.sign(dx), sy = Math.sign(dy);
  const inDir = (q) => Math.sign(q.x - me.x) === sx && Math.sign(q.y - me.y) === sy && (q.x === me.x || q.y === me.y);
  const grab = t.grab.find(inDir);
  if (grab) return { x: grab.x, y: grab.y, mode: 'grab' };
  const pulls = t.pulls.filter(inDir).sort((a, b) => b.cost - a.cost);
  // Farthest free square in this direction (the path may cross players, so just take the farthest).
  return pulls.length ? { x: pulls[0].x, y: pulls[0].y, mode: 'pull' } : null;
}

// Squares to light up for each kind of help, for the renderer.
// With `bootsPreview` on, the squares only the boots can reach are included (flagged `boots`).
export function guides(s, bootsPreview = false) {
  return {
    reach: reachable(s, s.active, { boots: bootsPreview }),
    digs: digSquares(s),
    steals: stealSpots(s),
    hook: grappleTargets(s),
  };
}
