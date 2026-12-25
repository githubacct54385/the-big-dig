// Pure helpers for animations: timing, messages and easing. No DOM, canvas, audio or clock here,
// so the rules for "what do we tell the players?" can be tested like the game rules.

const OUTCOMES = ['coin', 'gem', 'powerup', 'key', 'sand', 'locked', 'chestDig', 'chest'];

// How long the shovel digs before the reveal (seconds). Bigger finds build more suspense.
const SUSPENSE = { sand: 0.7, coin: 0.95, gem: 1.15, powerup: 1.15, locked: 1.5, chestDig: 1.3, key: 1.9, chest: 2.1 };
const JABS = { sand: 2, coin: 2, gem: 3, powerup: 3, locked: 3, chestDig: 3, key: 4, chest: 4 };

// If these events came from a dig, return its outcome event (with x and y). Otherwise null.
export function digOutcome(events) {
  if (!events || events.length === 0) return null;
  const first = events[0].type;
  if (first !== 'dig' && first !== 'locked' && first !== 'chest') return null;
  const e = events.find((ev) => OUTCOMES.includes(ev.type));
  return e && e.x !== undefined ? e : null;
}

// Timing for a dig. `motion` is 1 for full animation, 0 for reduced motion (short and calm).
export function digTiming(kind, motion = 1) {
  const full = SUSPENSE[kind] ?? 1;
  const suspense = motion ? full : 0.25;
  return { suspense, jabs: motion ? (JABS[kind] ?? 2) : 1, reveal: motion ? 1.9 : 1.4, big: kind === 'key' || kind === 'chest' || kind === 'locked' };
}

const POWERUP_MESSAGES = {
  bomb: { icon: 'bomb', tone: 'orange', title: 'You found a bomb!', sub: 'Press B to blow up the row you stand in' },
  detector: { icon: 'detector', tone: 'orange', title: 'You found a metal detector!', sub: 'Press D to hear how close treasure is' },
  boots: { icon: 'boots', tone: 'orange', title: 'You found speed boots!', sub: 'Press S for 2 extra steps this turn' },
  grapple: { icon: 'grapple', tone: 'orange', title: 'You found a grappling hook!', sub: 'Press G to zip across or grab the key' },
  glove: { icon: 'glove', tone: 'orange', title: 'You found a push glove!', sub: 'Press F to shove what is next to you' },
  sword: { icon: 'sword', tone: 'orange', title: 'You found a sword!', sub: 'Press W next to a monster or guardian' },
  bow: { icon: 'bow', tone: 'orange', title: 'You found a bow!', sub: 'Press A, aim along a lit line, shoot!' },
  armor: { icon: 'armor', tone: 'orange', title: 'You found armor!', sub: 'It blocks one hit by itself, then breaks' },
  shield: { icon: 'shield', tone: 'orange', title: 'You found a shield!', sub: 'Holds the key thief off once' },
  net: { icon: 'net', tone: 'orange', title: 'You found a net!', sub: 'Press E to slow a thief or monster' },
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What the pop-up says. `name` is the player's name. Short words for a 6-year-old reader.
export function foundMessage(e, name) {
  switch (e.type) {
    case 'coin': return { icon: 'coin', tone: 'gold', title: e.amount === 1 ? 'You found a coin!' : `You found ${plural(e.amount, 'coin')}!`, sub: `${name} gets +${e.amount}` };
    case 'gem': return { icon: 'gem', tone: 'cyan', title: 'You found a gem!', sub: `Wow! ${name} gets +${e.amount} coins` };
    case 'key': return { icon: 'key', tone: 'gold', title: 'You found the KEY!', sub: `${name} can open the locked chest` };
    case 'sand': return { icon: 'sand', tone: 'plain', title: 'Just sand!', sub: 'Better luck next time' };
    case 'powerup': return POWERUP_MESSAGES[e.item] ?? null;
    case 'locked': return e.holder
      ? { icon: 'lockedChest', tone: 'purple', title: 'Your chest!', sub: 'Stay put. Dig here next turn to open it' }
      : { icon: 'lockedChest', tone: 'purple', title: 'A locked chest!', sub: 'Somebody needs the key' };
    case 'chestDig': return { icon: 'chest', tone: 'purple', title: 'A buried chest!', sub: `${plural(e.left, 'more dig')} to get it out` };
    case 'chest': return { icon: 'chest', tone: 'gold', title: `TREASURE! ${plural(e.value, 'coin')}!`, sub: `${name} opened the chest` };
    default: return null;
  }
}

// Number shown on a score card ticks toward the real number.
export function stepCounter(shown, target, dt, perSecond = 14) {
  if (shown === target) return target;
  const step = Math.max(1, Math.ceil(perSecond * dt));
  return shown < target ? Math.min(target, shown + step) : Math.max(target, shown - step);
}

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const easeInOut = (p) => { const t = clamp01(p); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
export const easeOutBack = (p) => { const t = clamp01(p); const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

// Descent to the next level: seconds, and a depth label. Level n sits n * 10 meters down.
export function descentTiming(motion = 1) { return motion ? 2.8 : 0.8; }
export const depthMeters = (levelIndex) => levelIndex * 10;
export function descentText(levelIndex, total, biomeName) {
  return { title: levelIndex + 1 >= total ? 'THE FINAL LEVEL!' : `Level ${levelIndex + 1}`, sub: biomeName, depth: `${depthMeters(levelIndex)} meters down` };
}
