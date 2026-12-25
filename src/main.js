// Browser glue: menu, keyboard, animation loop, sound. All game rules live in logic.js.
import { createGame, step, moveTo, dig, steal, pass, grapple, push, pushArg, swing, shoot, throwNet, gloveTargets, useItem, advance, MIN_PLAYERS, MAX_PLAYERS } from './logic.js';
import { toolTargets } from './critters.js';
import { itemOrder, itemUsable, grappleDirection, HELD_WHY } from './ui.js';
import { MIN_LEVELS, MAX_LEVELS } from './biomes.js';
import { computeAwards } from './awards.js';
import { drawGame, drawAward, drawDescent, W, H, tileRect, tileAt, BTN, hitBtn, itemRect } from './render.js';
import { PAGES, PAGE_INDEX, TIPS } from './help.js';
import { helpButtons, drawHelpOverlay, drawHelpBackdrop } from './helpdraw.js';
import { digOutcome, digTiming, foundMessage, stepCounter, descentTiming } from './fx.js';
import { AVATARS, drawAvatar } from './avatars.js';
import { createAudio } from './audio.js';

const menu = document.getElementById('menu');
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = createAudio();

const params = new URLSearchParams(location.search);
const settings = {
  count: 2, levels: 10, stealCost: 0, music: true, sound: true, monsters: true, friendly: true,
  reduceMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  names: ['', '', '', ''], avatars: [0, 1, 2, 3],
  seed: params.get('seed') ?? '',
};

let screen = 'menu';
let game = null;
let awards = null;
let ui = null;
// The how-to-play pages or a first-time tip. While it is open the game is paused: nothing moves.
let help = null;
const seenTips = new Set();

// ---------- menu ----------
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e[k] = v;
  }
  for (const kid of kids) if (kid) e.append(kid);
  return e;
}

function choice(name, value, label, checked, onChange) {
  const input = el('input', { type: 'radio', name, value: String(value), checked, onchange: onChange });
  return el('label', { class: 'choice' }, input, el('span', { text: label }));
}

function avatarCanvas(id, size = 56) {
  const c = el('canvas', { width: size * 2, height: size * 2 });
  const g = c.getContext('2d');
  drawAvatar(g, id, size, size + 4, size * 0.62);
  c.setAttribute('aria-label', AVATARS[id].name);
  return c;
}

function buildMenu() {
  menu.replaceChildren();
  menu.append(el('h1', { text: 'THE BIG DIG' }), el('p', { class: 'tag', text: 'Take turns digging for treasure. Share the key. Go deeper!' }),
    el('button', { class: 'howto', type: 'button', text: '? HOW TO PLAY (power-ups, key, hazards)', onclick: () => openHelp('menu') }));

  const fsPlayers = el('fieldset', {}, el('legend', { text: 'How many players?' }));
  const r1 = el('div', { class: 'row' });
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) r1.append(choice('count', n, String(n), settings.count === n, () => { settings.count = n; buildMenu(); }));
  fsPlayers.append(r1);
  menu.append(fsPlayers);

  const fsWho = el('fieldset', {}, el('legend', { text: 'Who is playing?' }));
  for (let i = 0; i < settings.count; i++) {
    const nameInput = el('input', { type: 'text', maxLength: 12, value: settings.names[i], placeholder: `Player ${i + 1}`, ariaLabel: `Player ${i + 1} name`, oninput: (e) => { settings.names[i] = e.target.value; } });
    const picker = el('div', { class: 'avatars', role: 'radiogroup', ariaLabel: `Player ${i + 1} avatar` });
    AVATARS.forEach((a, id) => {
      const taken = settings.avatars.slice(0, settings.count).some((v, j) => j !== i && v === id);
      const input = el('input', { type: 'radio', name: `av${i}`, value: String(id), checked: settings.avatars[i] === id, disabled: taken, ariaLabel: a.name, onchange: () => { settings.avatars[i] = id; buildMenu(); } });
      picker.append(el('label', { class: 'av', title: a.name }, input, avatarCanvas(id)));
    });
    fsWho.append(el('div', { class: 'player' }, avatarCanvas(settings.avatars[i], 28), nameInput, picker));
  }
  menu.append(fsWho);

  const fsLevels = el('fieldset', {}, el('legend', { text: 'How many levels?' }));
  const sel = el('select', { ariaLabel: 'Number of levels', onchange: (e) => { settings.levels = Number(e.target.value); } });
  for (let n = MIN_LEVELS; n <= MAX_LEVELS; n++) sel.append(el('option', { value: String(n), text: `${n} levels`, selected: n === settings.levels }));
  fsLevels.append(el('div', { class: 'row' }, sel), el('p', { class: 'note', text: 'Every game starts on grass and digs down. The last level is a surprise finale.' }));
  menu.append(fsLevels);

  const fsSteal = el('fieldset', {}, el('legend', { text: 'Stealing the key costs...' }));
  fsSteal.append(el('div', { class: 'row' }, choice('steal', 0, 'Nothing (free)', settings.stealCost === 0, () => { settings.stealCost = 0; }), choice('steal', 2, '2 coins', settings.stealCost === 2, () => { settings.stealCost = 2; })));
  menu.append(fsSteal);

  const fsCritters = el('fieldset', {}, el('legend', { text: 'Critters and monsters' }));
  fsCritters.append(el('div', { class: 'row' },
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.friendly, onchange: (e) => { settings.friendly = e.target.checked; } }), 'Friendly critters (butterflies, worms... just for show)'),
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.monsters, onchange: (e) => { settings.monsters = e.target.checked; } }), 'Monsters (snapping plants, a key thief, roaming monsters, a chest guardian)')));
  menu.append(fsCritters);

  const fsSound = el('fieldset', {}, el('legend', { text: 'Sound' }));
  fsSound.append(el('div', { class: 'row' },
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.music, onchange: (e) => { settings.music = e.target.checked; audio.setMusicOn(settings.music); } }), 'Music'),
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.sound, onchange: (e) => { settings.sound = e.target.checked; audio.setSfxOn(settings.sound); } }), 'Sound effects'),
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.reduceMotion, onchange: (e) => { settings.reduceMotion = e.target.checked; } }), 'Calm mode (less movement)'),
    el('label', { class: 'inline' }, 'Map seed (optional):', el('input', { type: 'number', min: 0, max: 4294967295, value: settings.seed, ariaLabel: 'Map seed', oninput: (e) => { settings.seed = e.target.value; } }))));
  menu.append(fsSound);

  menu.append(el('button', { class: 'start', type: 'button', text: 'DIG IN!', onclick: startGame }));
}

// ---------- help ----------
function openHelp(from, page = 0) {
  help = { kind: 'help', from, page, hover: null, t: 0 };
  if (from === 'menu') { menu.hidden = true; canvas.hidden = false; }
  canvas.classList.remove('pointer');
}
function closeHelp() {
  const from = help.from;
  help = null;
  canvas.classList.remove('pointer');
  if (from === 'menu') { canvas.hidden = true; menu.hidden = false; }
}
function helpAction(b) {
  if (b.id === 'close') closeHelp();
  else if (b.id === 'more') { const pg = PAGE_INDEX[TIPS[help.item].page]; help = { ...help, kind: 'help', page: pg }; }
  else if (b.id === 'page') help.page = b.page;
  else if (b.id === 'prev') help.page = Math.max(0, help.page - 1);
  else if (b.id === 'next') { if (help.page >= PAGES.length - 1) closeHelp(); else help.page += 1; }
}
function helpKey(k) {
  if (help.kind === 'tip') { if (help.t < 0.6) return; if (k === 'Enter' || k === ' ' || k === 'Escape') closeHelp(); else if (k === 'h' || k === '?') helpAction({ id: 'more' }); return; }
  if (k === 'Escape' || k === 'h' || k === '?') closeHelp();
  else if (k === 'ArrowRight' || k === 'Enter' || k === ' ') helpAction({ id: 'next' });
  else if (k === 'ArrowLeft') helpAction({ id: 'prev' });
}
// The first time someone digs up a power-up, a card explains it once.
function powerupTip(item) {
  if (seenTips.has(item) || !TIPS[item]) return;
  seenTips.add(item);
  help = { kind: 'tip', from: 'game', item, page: 0, hover: null, t: 0 };
}

// ---------- game flow ----------
function startGame() {
  audio.unlock();
  audio.setMusicOn(settings.music); audio.setSfxOn(settings.sound);
  const seed = settings.seed !== '' && Number.isInteger(Number(settings.seed)) ? Number(settings.seed) >>> 0 : (Math.random() * 4294967296) >>> 0;
  const players = [];
  for (let i = 0; i < settings.count; i++) players.push({ name: settings.names[i].trim() || `Player ${i + 1}`, avatar: settings.avatars[i] });
  game = createGame({ seed, players, levels: settings.levels, stealCost: settings.stealCost, critters: settings.monsters, friendly: settings.friendly });
  awards = null;
  ui = { t: 0, banner: null, toast: null, particles: [], confirmQuit: false, anim: null, descent: null, found: null, fx: [], shake: null, hover: null, hoverTile: null, aim: null, boots: false, walk: null, lastMoveClick: -1, lastTurnPlayer: game.active, money: game.players.map((p) => p.money), moneyPop: {}, lastTick: 0 };
  screen = 'game';
  menu.hidden = true; canvas.hidden = false;
  audio.playMusic(game.ladder[0]);
  onEvents([{ type: 'turn', player: game.active }]);
  hazardTip();
  levelTips();
}

// The first time a kind of critter shows up in this page load, a card explains it once.
function levelTips() {
  if (!game.cfg.critters) return;
  if (game.terrain && game.terrain.includes('plant')) powerupTip('plant');
  if (game.monsters.length) powerupTip('monster');
  if (game.guardian) powerupTip('guardian');
}

// One short reminder of the board hazards when a level starts.
function hazardTip() {
  if (game.terrain && game.terrain.some(Boolean)) toast('Hazards: ROCKS block the way (bombs smash them), MUD costs 2 steps, HOLES can be crossed but not stopped on.', 5);
}

function toMenu() {
  screen = 'menu'; game = null; audio.stopMusic();
  canvas.hidden = true; menu.hidden = false;
  settings.seed = params.get('seed') ?? '';
  help = null;
  buildMenu();
}

const BLOCKED = {
  protected: 'The key is protected for now!', 'too-poor': 'Stealing costs 2 coins.', locked: 'That chest needs the key.',
  'already-dug': 'Already dug! Move to a fresh square.', 'no-item': 'No power-up like that.', 'too-far': 'Too far! Pick a bright square.',
  occupied: 'Somebody is standing there.', 'off-board': 'That is the edge of the board.', 'too-far-to-steal': 'Get right next to the key holder first.',
  'no-key-holder': 'Nobody has the key yet.', 'own-key': 'You already have the key!', 'boots-active': 'Your boots are already on!',
  'not-straight': 'The hook needs a straight line.', 'too-far-to-grab': 'Too far to grab! (3 squares at most)',
  'too-far-to-push': 'The glove only reaches things right next to you.',
  plant: 'A snapping plant! Walk around it, or clear it with a bomb, an arrow (A) or a glove punch (F).', guarded: 'A guardian sleeps on the chest! Hit it with swords (W) or a bomb.',
  'guardian-dizzy': 'The guardian is still dizzy. Hit it again on another turn!', 'nothing-to-hit': 'Nothing next to you to hit.', 'nothing-to-net': 'Nothing close enough to net.', 'nothing-to-shoot': 'Nothing in a straight line within 3 squares.',
  'chest-needs-rest': 'You moved this turn. Dig the chest next turn!',
  pad: 'That is a teleport pad. Just walk onto it!', trap: 'Nothing to dig on a trap. Move on!',
  rock: 'A boulder is in the way! A bomb can break it.', hole: 'You cannot stop on a sinkhole. Walk across it!',
};
const BIG_NAME = { dragon: 'DRAGON', beast: 'BIG BEAST', golem: 'CRYSTAL GOLEM' };
const COLORS = { coin: '#ffd23f', gem: '#42e8ff', key: '#ffd23f', sand: '#d9c08a' };
const motion = () => (settings.reduceMotion ? 0 : 1);

function burst(x, y, color, n = 10) {
  if (!motion()) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, sp = 90 + (i % 3) * 50;
    ui.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.8, color, size: 4 + (i % 3) });
  }
}

function floatText(x, y, label, color) {
  ui.particles.push({ x, y, vx: 0, vy: -50, life: 1.2, color, label, size: 0 });
}

function toast(text, secs = 3) { ui.toast = { text, until: ui.t + secs }; }

function tileCenter(x, y) { const r = tileRect(game, x, y); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }

function showFound(e) {
  const msg = foundMessage(e, game.players[e.player].name);
  if (msg) ui.found = { msg, x: e.x, y: e.y, t0: ui.t, until: ui.t + (motion() ? 2.1 : 1.6) };
}

function onEvents(events) {
  for (const e of events) {
    const p = e.player !== undefined && game.players[e.player] ? game.players[e.player].name : '';
    const pt = (e.x !== undefined && e.y !== undefined && game.tiles) ? tileRect(game, e.x, e.y) : null;
    const cx = pt ? pt.x + pt.w / 2 : 0, cy = pt ? pt.y + pt.h / 2 : 0;
    switch (e.type) {
      case 'turn': if (e.held) toast(`${HELD_WHY[e.held] ?? 'Dizzy.'} ${e.held === 'worm' ? 'Only 1 step.' : e.held === 'trap' ? '' : 'No walking this turn, but you can still dig.'}`, 5); audio.sfx('chime'); ui.banner = { player: e.player, prev: ui.lastTurnPlayer, t0: ui.t, until: ui.t + 2.6 }; ui.lastTurnPlayer = e.player; ui.aim = null; ui.boots = false; ui.walk = null; break;
      case 'dig': break;
      case 'move': {
        audio.sfx('step');
        if (e.boots) { audio.sfx('boots'); ui.boots = false; toast(`${p} put on the speed boots!`, 2.5); }
        ui.walk = { player: e.player, points: [e.from, ...e.path], t0: ui.t, dur: motion() ? 0.17 * e.cost + 0.05 : 0.02 };
        break;
      }
      case 'boots': audio.sfx('boots'); toast(`${p} has speed boots! ${e.steps} steps this turn`, 3); break;
      case 'grapple': {
        audio.sfx('hook');
        const a = tileCenter(e.from.x, e.from.y), b = tileCenter(e.to.x, e.to.y);
        if (motion()) ui.fx.push({ type: 'hook', from: a, to: b, t0: ui.t, dur: 0.7 });
        if (e.mode === 'pull') { ui.walk = { player: e.player, points: [e.from, e.to], t0: ui.t, dur: motion() ? 0.3 : 0.02 }; toast(`${p} zipped across with the hook!`); }
        break;
      }
      case 'pass': toast(e.auto ? `${p}: nothing to dig here, turn over.` : `${p} skipped the dig.`, 2.5); break;
      case 'coin': audio.sfx('coin'); burst(cx, cy, COLORS.coin); floatText(cx, cy - 10, `+${e.amount}`, COLORS.coin); ui.moneyPop[e.player] = ui.t; showFound(e); break;
      case 'gem': audio.sfx('gem'); burst(cx, cy, COLORS.gem, 16); floatText(cx, cy - 10, `+${e.amount}`, COLORS.gem); ui.moneyPop[e.player] = ui.t; showFound(e); break;
      case 'key': audio.sfx('key'); burst(cx, cy, COLORS.key, 16); showFound(e); break;
      case 'sand': audio.sfx('sand'); showFound(e); break;
      case 'powerup': audio.sfx('powerup'); burst(cx, cy, '#ff9f1c', 12); showFound(e); if (e.item === 'armor' || e.item === 'shield') toast(e.item === 'armor' ? 'ARMOR: blocks the next grab, bite or push, then breaks. Nothing to press!' : 'SHIELD: stops the key thief once if you hold the key. Nothing to press!', 5); powerupTip(e.item); break;
      case 'locked': audio.sfx('locked'); showFound(e); break;
      case 'chestDig': audio.sfx('thud'); burst(cx, cy, '#d9c08a', 10); showFound(e); break;
      case 'steal': {
        audio.sfx('steal');
        ui.aim = null;
        if (e.from === 'thief') { toast(`${game.players[e.to].name} took the key back from the thief!`, 4); audio.sfx('key'); break; }
        const a = game.players[e.from].pos, b = game.players[e.to].pos;
        if (a && b && motion()) ui.fx.push({ type: 'fly', from: tileCenter(a.x, a.y), to: tileCenter(b.x, b.y), t0: ui.t, dur: 0.9 });
        if (motion()) ui.shake = { until: ui.t + 0.4, dur: 0.4, amp: 6 };
        ui.moneyPop[e.to] = ui.t;
        toast(`${game.players[e.to].name} stole the key from ${game.players[e.from].name}!${e.cost ? ` (-${e.cost} coins)` : ''}`, 4); break;
      }
      case 'bomb':
        audio.sfx('bomb');
        if (motion()) { ui.fx.push({ type: 'row', y: e.y, t0: ui.t, dur: 0.8 }); ui.shake = { until: ui.t + 0.5, dur: 0.5, amp: 10 }; }
        if (motion() && game.players[e.player].pos) { const c = game.players[e.player].pos; ui.fx.push({ type: 'ring', x: c.x, y: c.y, color: '#ff9f1c', t0: ui.t, dur: 0.8 }); }
        toast(e.rocks ? `${p} bombed a row and smashed ${e.rocks === 1 ? 'a boulder' : e.rocks + ' boulders'}!` : `${p} bombed a whole row!`); break;
      case 'blast':
        toast(`BOOM! ${game.players[e.target].name} was blown back and is dizzy.${e.dropped ? ' The KEY fell out! Walk onto it!' : ''}`, 4.5); break;
      case 'push': {
        audio.sfx('steal');
        if (motion()) ui.shake = { until: ui.t + 0.4, dur: 0.4, amp: 7 };
        ui.aim = null;
        if (typeof e.target === 'string') { toast(`${p} knocked the ${e.target} back!${e.dropped ? ' The KEY fell out! Grab it!' : ''}`, 4); break; }
        toast(`${p} pushed ${game.players[e.target].name}!${e.dropped ? ' The KEY fell out! Walk onto it!' : ''} ${game.players[e.target].name} is dizzy next turn.`, 4.5); break;
      }
      case 'swing': audio.sfx('steal'); if (motion()) ui.shake = { until: ui.t + 0.3, dur: 0.3, amp: 6 }; ui.aim = null; break;
      case 'shoot': {
        audio.sfx('hook'); ui.aim = null;
        const a = tileCenter(e.from.x, e.from.y), b = tileCenter(e.x, e.y);
        if (motion()) ui.fx.push({ type: 'arrow', from: a, to: b, t0: ui.t, dur: 0.6 });
        burst(b.x, b.y, e.target === 'plant' ? '#4caf50' : '#ffe14a', 12);
        toast(e.target === 'plant' ? `${p}'s arrow hit the plant. It is gone!` : `${p}'s arrow hit the ${e.target === 'thief' ? 'key thief' : 'monster'}! It is scared off.`, 3.5);
        break;
      }
      case 'teleport': {
        audio.sfx('boots');
        const a = tileCenter(e.from.x, e.from.y), b = tileCenter(e.to.x, e.to.y);
        burst(a.x, a.y, '#7fe0ff', 12); burst(b.x, b.y, '#7fe0ff', 12);
        if (motion()) { ui.fx.push({ type: 'ring', x: e.from.x, y: e.from.y, color: '#7fe0ff', t0: ui.t, dur: 0.7 }); ui.fx.push({ type: 'ring', x: e.to.x, y: e.to.y, color: '#7fe0ff', t0: ui.t + 0.15, dur: 0.7 }); }
        toast(`ZAP! ${p} teleported across the board!`, 3);
        break;
      }
      case 'trapped': audio.sfx('blocked'); burst(cx, cy, '#ffd23f', 10); toast(`${p} stopped on a TRAP! They skip their next turn.`, 4.5); break;
      case 'shieldBlock': audio.sfx('thud'); burst(cx, cy, '#6aa7ff', 16); if (motion()) ui.shake = { until: ui.t + 0.3, dur: 0.3, amp: 6 }; toast(`${p}'s SHIELD stopped the key thief! The shield broke and the thief ran off.`, 4.5); break;
      case 'armorBreak': audio.sfx('bomb'); burst(cx, cy, '#9fb6d6', 14); toast(`${game.players[e.player].name}'s ARMOR took the hit and broke!`, 4); break;
      case 'net': audio.sfx('hook'); ui.aim = null; toast(`${p} threw a net! It will move slowly for a while.`, 3.5); break;
      case 'snap': audio.sfx('blocked'); burst(cx, cy, '#4caf50', 10); toast(`SNAP! ${p} walked into a plant, so the turn is over. Punch plants with the glove (F), shoot them (A) or bomb them.`, 4.5); break;
      case 'monsterTangle': audio.sfx('blocked'); toast(`A WORM tangled ${p}! Just one step next walk.`, 4); break;
      case 'monsterDazzle': audio.sfx('blocked'); toast(`A BUTTERFLY dazzled ${p} and blew them 2 squares away!`, 4); break;
      case 'plantBite': audio.sfx('blocked'); burst(cx, cy, '#e53935', 12); if (motion()) ui.shake = { until: ui.t + 0.3, dur: 0.3, amp: 6 }; toast(`CHOMP! A plant bit ${game.players[e.player].name}! No walking next turn, but a plant can't bite twice in a row.`, 4.5); break;
      case 'plantHit': audio.sfx('steal'); burst(cx, cy, '#4caf50', 8); if (motion()) ui.shake = { until: ui.t + 0.3, dur: 0.3, amp: 5 }; toast(`${p} punched the plant! It shakes. Punch it ${e.left} more time${e.left === 1 ? '' : 's'}!`, 4); break;
      case 'plantGone': audio.sfx('bomb'); burst(cx, cy, '#4caf50', 12); toast('A snapping plant is pulled out!', 2.5); break;
      case 'thiefAppears': audio.sfx('locked'); toast('A KEY THIEF sneaks in! Watch the red arrow.', 4.5); powerupTip('thief'); break;
      case 'thiefSteal': audio.sfx('steal'); if (motion()) ui.shake = { until: ui.t + 0.4, dur: 0.4, amp: 6 }; toast(e.from !== null && e.from !== undefined ? `The thief grabbed the key from ${game.players[e.from].name}! Chase it!` : 'The thief grabbed the loose key! Chase it!', 4.5); break;
      case 'thiefLeaves': toast('The thief got bored and dropped the key!', 3.5); break;
      case 'thiefHit': audio.sfx('thud'); toast(e.dropped ? 'The thief dropped the key! Grab it!' : 'The thief is dizzy!', 3.5); break;
      case 'monsterHit': audio.sfx('thud'); toast('The monster is dizzy for a while.', 3); break;
      case 'monsterGrab': audio.sfx('blocked'); toast(BIG_NAME[e.kind] ? `The ${BIG_NAME[e.kind]} grabbed ${p}! They cannot walk next turn.` : `A grub grabbed ${p}! They cannot walk next turn.`, 4); break;
      case 'monsterSwipe': audio.sfx('blocked'); toast(BIG_NAME[e.kind] ? `The ${BIG_NAME[e.kind]} swiped ${p}'s ${e.item} AND grabbed them! No walking next turn.` : `A swiper swiped ${p}'s ${e.item}!`, 4); break;
      case 'guardianHit': audio.sfx('thud'); if (motion()) ui.shake = { until: ui.t + 0.4, dur: 0.4, amp: 8 }; toast('OUCH! The guardian needs one more hit on another turn.', 4); break;
      case 'guardianDown': audio.sfx('chest'); burst(cx, cy, '#ffd23f', 24); toast('The guardian is beaten! The chest can be opened.', 4); break;
      case 'guardianLeaves': toast('The guardian got bored and wandered off. The chest is free!', 4); break;
      case 'keyPickup': audio.sfx('key'); burst(cx, cy, COLORS.key, 16); toast(`${p} picked up the key!`, 3); break;
      case 'rock-break': burst(cx, cy, '#8d93a0', 12); break;
      case 'detector': {
        audio.sfx('detector', e.level);
        const c = game.hint ?? game.players[e.player].pos, col = e.level === 'hot' ? '#ff4d3a' : e.level === 'warm' ? '#ff9f1c' : '#4db8ff';
        if (motion()) ui.fx.push({ type: 'ring', x: c.x, y: c.y, color: col, t0: ui.t, dur: e.level === 'hot' ? 0.9 : 1.2 });
        toast(`Metal detector says: ${e.level.toUpperCase()}!`, 4); break;
      }
      case 'chest': audio.sfx('chest'); burst(cx, cy, '#ffd23f', 30); if (motion()) ui.shake = { until: ui.t + 0.5, dur: 0.5, amp: 8 }; ui.moneyPop[e.player] = ui.t; showFound(e); break;
      case 'level': ui.particles = []; ui.toast = null; ui.found = null; ui.fx = []; audio.sfx('thud'); audio.playMusic(e.biome); hazardTip(); levelTips(); break;
      case 'skip': toast(e.why === 'trap' ? `${p} is stuck in a trap: turn skipped.` : 'No digs left for a player: skipping the turn.'); break;
      case 'blocked': audio.sfx('blocked'); toast(BLOCKED[e.reason] ?? 'Not allowed.'); break;
      default: break;
    }
  }
}

// The game state changes at once (so bots and tests are unaffected). What the players SEE is
// staged: a dig first plays a suspense animation on the old picture, then reveals the result.
function apply(next) {
  const prev = game;
  game = next;
  if (!game.events.length) return;
  const out = screen === 'game' && ui ? digOutcome(game.events) : null;
  if (out) { startDig(prev, out); return; }
  if (game.events[0].type === 'level' && ui) { startDescent(prev); return; }
  onEvents(game.events);
}

function startDig(prev, out) {
  const tm = digTiming(out.type, motion());
  ui.walk = null; ui.aim = null;
  ui.anim = { x: out.x, y: out.y, t0: ui.t, suspense: tm.suspense, jabs: tm.jabs, big: tm.big, view: prev, events: game.events, jabDone: 0 };
  ui.found = null;
  audio.sfx('scrape');
  if (tm.big) audio.sfx('drumroll');
}

function finishDig() {
  const a = ui.anim;
  if (!a) return;
  ui.anim = null;
  onEvents(a.events);
}

function startDescent(prev) {
  ui.descent = { from: prev, t0: ui.t, dur: descentTiming(motion()), events: game.events, musicDone: false };
  ui.found = null; ui.toast = null; ui.particles = [];
  audio.sfx('whoosh');
}

function finishDescent() {
  const d = ui.descent;
  if (!d) return;
  ui.descent = null;
  onEvents(d.events);
}

// Any key press skips the animation that is playing, so nobody has to wait.
function skipAnimation() {
  if (ui.anim) finishDig();
  if (ui.descent) finishDescent();
}

function finishLevel() {
  const next = advance(game);
  if (next.phase === 'gameOver') {
    game = next; awards = computeAwards(game); screen = 'award'; audio.stopMusic(); audio.sfx('win');
  } else apply(next);
}

// ---------- input ----------
const HANDLED = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter', 'Escape']);

window.addEventListener('keydown', (e) => {
  if (screen === 'menu' && !help) return;
  if (HANDLED.has(e.key) || (help && e.key.startsWith('Arrow'))) e.preventDefault();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (help && k !== 'm' && k !== 'n' && k !== 'r') { if (!e.repeat) helpKey(k); return; }
  if (k === 'm') { settings.music = !settings.music; audio.setMusicOn(settings.music); if (ui) toast(settings.music ? 'Music on' : 'Music off', 1.5); return; }
  if (k === 'n') { settings.sound = !settings.sound; audio.setSfxOn(settings.sound); if (ui) toast(settings.sound ? 'Sounds on' : 'Sounds off', 1.5); return; }
  if (k === 'r' && ui) { settings.reduceMotion = !settings.reduceMotion; toast(settings.reduceMotion ? 'Calm mode on' : 'Calm mode off', 1.5); return; }
  if (screen === 'menu') return;
  if (screen === 'award') { if (k === 'Enter' && !e.repeat) toMenu(); return; }
  if ((k === 'h' || k === '?') && !e.repeat && !ui.confirmQuit) { openHelp('game'); return; }
  if (ui.confirmQuit) { if (k === 'Escape') toMenu(); else ui.confirmQuit = false; return; }
  if (k === 'Escape') { if (ui.aim) ui.aim = null; else ui.confirmQuit = true; return; }
  if (ui.anim || ui.descent) { skipAnimation(); if (k === ' ' || k === 'Enter') return; }
  if (game.phase === 'levelEnd') { if ((k === ' ' || k === 'Enter') && !e.repeat) finishLevel(); return; }
  const flip = game.mod === 'flip' ? -1 : 1;
  const dirs = { ArrowLeft: [-1 * flip, 0], ArrowRight: [1 * flip, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (dirs[k]) {
    const [dx, dy] = dirs[k];
    if (ui.aim === 'glove' || ui.aim === 'sword' || ui.aim === 'net' || ui.aim === 'bow') {
      const me = game.players[game.active].pos;
      const t = aimTargets(ui.aim).find((g) => Math.sign(g.x - me.x) === dx && Math.sign(g.y - me.y) === dy);
      if (t) fire(t); else toast('Nothing is that way.');
    } else if (ui.aim === 'grapple') {
      const tg = grappleDirection(game, dx, dy);
      if (tg) { ui.aim = null; apply(grapple(game, tg.x, tg.y)); } else toast('The hook cannot go that way.');
    } else apply(step(game, dx, dy, { boots: ui.boots }));
  } else if ((k === ' ' || k === 'Enter') && !e.repeat) apply(dig(game));
  else if (k === 't' && !e.repeat) apply(steal(game));
  else if (k === 'p' && !e.repeat) apply(pass(game));
  else if (k === 'd' && !e.repeat) apply(useItem(game, 'detector'));
  else if (k === 'b' && !e.repeat) apply(useItem(game, 'bomb'));
  else if (k === 's' && !e.repeat) toggleBoots();
  else if (k === 'g' && !e.repeat) toggleAim();
  else if (k === 'f' && !e.repeat) toggleGlove();
  else if (k === 'w' && !e.repeat) toggleTool('sword');
  else if (k === 'e' && !e.repeat) toggleTool('net');
  else if (k === 'a' && !e.repeat) toggleTool('bow');
});

// Boots: press S (or click the boots) to light up the squares they add; press again to turn
// the preview off. The boots are only used up when you actually walk to one of those squares.
function toggleBoots() {
  if (game.players[game.active].inv.boots < 1) { apply(useItem(game, 'boots')); return; }
  if (game.boosted) { toast('Your boots are already on!'); return; }
  ui.boots = !ui.boots;
  toast(ui.boots ? 'Boots preview: orange squares are only for boots. Press S to cancel.' : 'Boots saved for later.', 3);
}

// Glove (F), sword (W) and net (E): press the key (or click the power-up). One target in reach is
// used at once; with two or more, pick one by clicking it or pressing an arrow key toward it.
const aimTargets = (kind) => (kind === 'glove' ? gloveTargets(game) : toolTargets(game, kind));
function fire(t) {
  const kind = ui.aim;
  ui.aim = null;
  if (kind === 'glove') apply(push(game, pushArg(t)));
  else if (kind === 'sword') apply(swing(game, t));
  else if (kind === 'bow') apply(shoot(game, t));
  else apply(throwNet(game, t));
}
function toggleGlove() { toggleTool('glove'); }
function toggleTool(kind) {
  if (ui.aim === kind) { ui.aim = null; return; }
  const own = game.players[game.active].inv[kind];
  const fireNow = (t) => { ui.aim = kind; fire(t); };
  if (own < 1) { apply(kind === 'glove' ? push(game, -1) : kind === 'sword' ? swing(game) : kind === 'bow' ? shoot(game) : throwNet(game)); return; }
  const t = aimTargets(kind);
  if (!t.length) { toast(kind === 'glove' ? 'Nothing next to you to push.' : kind === 'sword' ? 'Nothing next to you to hit.' : kind === 'bow' ? 'Nothing in a straight line within 3 squares.' : 'Nothing close enough to net.'); return; }
  if (t.length === 1 && kind !== 'bow') { fireNow(t[0]); return; }
  ui.aim = kind;
  toast(kind === 'bow' ? 'Aim: click a red target, or press an arrow.' : 'Pick one: click it or press an arrow toward it.', 4);
}

// Hook aiming: press G (or click the Hook) once to aim, then pick a lit square or an arrow key.
function toggleAim() {
  if (ui.aim) { ui.aim = null; return; }
  if (game.players[game.active].inv.grapple < 1) { apply(grapple(game, -1, -1)); return; }
  if (!itemUsable(game, 'grapple')) { toast('The hook has nowhere to go from here.'); return; }
  ui.aim = 'grapple';
}

// ---------- loop ----------
function stepAnimations(dt) {
  const a = ui.anim;
  if (a) {
    const p = (ui.t - a.t0) / a.suspense;
    // A thump and a puff of sand each time the shovel hits the ground.
    while (a.jabDone < a.jabs && p >= (a.jabDone + 0.5) / a.jabs) {
      a.jabDone += 1;
      const c = tileCenter(a.x, a.y);
      audio.sfx('dig');
      burst(c.x, c.y + 10, '#d9c08a', 7);
      if (motion()) ui.shake = { until: ui.t + 0.15, dur: 0.15, amp: a.big ? 3 : 2 };
    }
    if (p >= 1) finishDig();
  }
  const d = ui.descent;
  if (d) {
    const p = (ui.t - d.t0) / d.dur;
    if (!d.musicDone && p > 0.45) { d.musicDone = true; audio.playMusic(game.ladder[game.levelIndex]); }
    if (p >= 1) finishDescent();
  }
  // Score numbers tick up one by one (only once the result has been revealed).
  if (!ui.anim && !ui.descent && game) {
    game.players.forEach((pl, i) => {
      const before = ui.money[i] ?? pl.money;
      const after = motion() ? stepCounter(before, pl.money, dt) : pl.money;
      ui.money[i] = after;
      if (after !== before && ui.t - ui.lastTick > 0.06) { ui.lastTick = ui.t; audio.sfx('tick'); }
    });
  }
}

// ---------- mouse: the MENU button ----------
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}
function buttonsNow() {
  if (screen === 'award') return [BTN.awardMenu];
  if (!ui) return [];
  if (ui.confirmQuit) return [BTN.quitYes, BTN.quitNo];
  const list = [BTN.menu, BTN.help];
  if (game && game.phase === 'playing') {
    list.push(BTN.dig, BTN.steal, BTN.skip);
    itemOrder(game).forEach((item, j, all) => list.push({ ...itemRect(game.active, j, all.length), item, player: game.active }));
  }
  return list;
}
const busy = () => !!(ui && (ui.anim || ui.descent));
canvas.addEventListener('mousemove', (e) => {
  if (help) {
    const pt = canvasPoint(e);
    help.hover = helpButtons(help).find((b) => hitBtn(b, pt.x, pt.y)) ?? null;
    canvas.classList.toggle('pointer', help.hover !== null);
    return;
  }
  if (!ui) return;
  const pt = canvasPoint(e);
  ui.hover = buttonsNow().find((b) => hitBtn(b, pt.x, pt.y)) ?? null;
  ui.hoverTile = screen === 'game' && !ui.hover && !ui.confirmQuit && game.phase === 'playing' ? tileAt(game, pt.x, pt.y) : null;
  canvas.classList.toggle('pointer', ui.hover !== null || ui.hoverTile !== null);
});
canvas.addEventListener('mouseleave', () => { if (ui) { ui.hover = null; ui.hoverTile = null; } });
canvas.addEventListener('click', (e) => {
  if (help) {
    const pt = canvasPoint(e);
    if (help.kind === 'tip' && help.t < 0.6) return; // so a fast double click cannot skip the tip
    const hb = helpButtons(help).find((b) => !b.disabled && hitBtn(b, pt.x, pt.y));
    if (hb) helpAction(hb);
    return;
  }
  if (!ui) return;
  const pt = canvasPoint(e);
  if (screen === 'game' && busy() && !ui.confirmQuit) { skipAnimation(); return; }
  const b = buttonsNow().find((x) => hitBtn(x, pt.x, pt.y));
  if (b) {
    if (b === BTN.awardMenu || b === BTN.quitYes) toMenu();
    else if (b === BTN.quitNo) ui.confirmQuit = false;
    else if (b === BTN.menu) ui.confirmQuit = true;
    else if (b === BTN.help) openHelp('game');
    else if (b === BTN.dig) apply(dig(game));
    else if (b === BTN.steal) apply(steal(game));
    else if (b === BTN.skip) apply(pass(game));
    else if (b.item === 'grapple') toggleAim();
    else if (b.item === 'glove' || b.item === 'sword' || b.item === 'net' || b.item === 'bow') toggleTool(b.item);
    else if (b.item === 'boots') toggleBoots();
    else if (b.item) apply(useItem(game, b.item));
    return;
  }
  if (screen !== 'game' || ui.confirmQuit) return;
  if (game.phase === 'levelEnd') { finishLevel(); return; }
  const tile = tileAt(game, pt.x, pt.y);
  if (!tile) { if (ui.aim) ui.aim = null; return; }
  if (ui.aim === 'glove' || ui.aim === 'sword' || ui.aim === 'net' || ui.aim === 'bow') {
    const t = aimTargets(ui.aim).find((g) => g.x === tile.x && g.y === tile.y);
    if (t) fire(t); else toast('Click one of the highlighted squares.');
    return;
  }
  if (ui.aim === 'grapple') {
    const r = grapple(game, tile.x, tile.y);
    if (r.lastBlocked === null) ui.aim = null;
    apply(r);
    return;
  }
  const me = game.players[game.active].pos;
  if (tile.x === me.x && tile.y === me.y) {
    // Clicking your own square digs, but never right after a click that moved you (double-click guard).
    if (ui.t - ui.lastMoveClick > 0.5) apply(dig(game)); else toast('Click DIG HERE! when you are ready.');
    return;
  }
  ui.lastMoveClick = ui.t;
  apply(moveTo(game, tile.x, tile.y, { boots: ui.boots }));
});
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (help) {
    help.t += dt;
    ctx.clearRect(0, 0, W, H);
    if (help.from === 'game' && ui && screen === 'game') drawGame(ctx, ui.anim ? ui.anim.view : game, ui);
    else drawHelpBackdrop(ctx, help.t);
    drawHelpOverlay(ctx, help, help.t);
  } else if (screen !== 'menu' && ui) {
    ui.t += dt;
    ui.calm = !motion();
    stepAnimations(dt);
    for (const p of ui.particles) { p.x += p.vx * dt; p.y += p.vy * dt; if (!p.label) p.vy += 300 * dt; p.life -= dt; }
    ui.particles = ui.particles.filter((p) => p.life > 0);
    ctx.clearRect(0, 0, W, H);
    if (screen === 'game' && ui.descent) drawDescent(ctx, ui.descent.from, game, ui, Math.min(1, (ui.t - ui.descent.t0) / ui.descent.dur), !motion());
    else if (screen === 'game') drawGame(ctx, ui.anim ? ui.anim.view : game, ui);
    else drawAward(ctx, game, awards, ui);
  }
  requestAnimationFrame(frame);
}

// Read-only hooks that let an automated browser test look at the game.
window.__bigDig = { state: () => game, screen: () => screen, help: () => (help ? help.kind : null) };

buildMenu();
requestAnimationFrame(frame);
