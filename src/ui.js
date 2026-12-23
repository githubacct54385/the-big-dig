// Pure helpers that decide what the screen should tell the active player (prompts, which
// actions are possible, where a hook can go). No DOM, canvas or clock, so they can be tested.
import { canDigHere, canStealFrom, stealSpots, reachable, digSquares, grappleTargets, canUseBoots, gloveTargets } from './logic.js';
import { toolTargets, guardianActive } from './critters.js';

// Order matters: this is the order of the power-up slots on a player card.
export const ITEM_ORDER = ['detector', 'bomb', 'boots', 'grapple', 'glove', 'sword', 'net', 'bow', 'armor'];
// The slots on a card: the sword, net, bow and armor only show when monsters are on.
export const itemOrder = (s) => (s.cfg.critters ? ITEM_ORDER : ITEM_ORDER.slice(0, 5));
export const ITEM_INFO = {
  detector: { label: 'Detect', key: 'd', prompt: 'Press D to use the Metal Detector!' },
  bomb: { label: 'Bomb', key: 'b', prompt: 'Press B to blow up your row!' },
  boots: { label: 'Boots', key: 's', prompt: 'Press S to see how far the boots take you!' },
  grapple: { label: 'Hook', key: 'g', prompt: 'Press G to throw the Grappling Hook!' },
  glove: { label: 'Glove', key: 'f', prompt: 'Press F to PUNCH what is next to you: rivals, critters, plants!' },
  sword: { label: 'Sword', key: 'w', prompt: 'Press W to swing your Sword!' },
  net: { label: 'Net', key: 'e', prompt: 'Press E to throw your Net!' },
  bow: { label: 'Bow', key: 'a', prompt: 'Press A to shoot your Bow: 3 squares in a line!' },
  armor: { label: 'Armor', key: '', prompt: 'Your armor blocks the next hit.' },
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
  if (item === 'armor') return false;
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

// Two short lines that say what to do next. Written for a 6-year-old reader.
export function turnPrompt(s) {
  const a = actionState(s);
  const left = s.steps;
  const steps = left > 0 ? `${plural(left, 'step')} left` : 'No steps left';
  if (a.steal.enabled && s.thief && s.thief.carrying) return { title: 'Take the key back from the thief!', sub: 'Press T or click Steal. It is free.' };
  if (a.steal.enabled && a.dig.enabled) return { title: 'Dig here, or steal the key!', sub: `${steps}. Space digs. T steals.` };
  if (a.steal.enabled) return { title: 'You can STEAL the key!', sub: 'Press T or click Steal.' };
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
  return { item: k, text: ITEM_INFO[k].prompt, count: items.length };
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
