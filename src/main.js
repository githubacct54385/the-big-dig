// Browser glue: menu, keyboard, animation loop, sound. All game rules live in logic.js.
import { createGame, move, dig, useItem, advance, setCursor, MIN_PLAYERS, MAX_PLAYERS } from './logic.js';
import { MIN_LEVELS, MAX_LEVELS } from './biomes.js';
import { computeAwards } from './awards.js';
import { drawGame, drawAward, W, H, tileRect } from './render.js';
import { AVATARS, drawAvatar } from './avatars.js';
import { createAudio } from './audio.js';

const menu = document.getElementById('menu');
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = createAudio();

const params = new URLSearchParams(location.search);
const settings = {
  count: 2, levels: 10, stealCost: 0, music: true, sound: true,
  names: ['', '', '', ''], avatars: [0, 1, 2, 3],
  seed: params.get('seed') ?? '',
};

let screen = 'menu';
let game = null;
let awards = null;
let ui = null;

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
  menu.append(el('h1', { text: 'THE BIG DIG' }), el('p', { class: 'tag', text: 'Take turns digging for treasure. Share the key. Go deeper!' }));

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

  const fsSound = el('fieldset', {}, el('legend', { text: 'Sound' }));
  fsSound.append(el('div', { class: 'row' },
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.music, onchange: (e) => { settings.music = e.target.checked; audio.setMusicOn(settings.music); } }), 'Music'),
    el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: settings.sound, onchange: (e) => { settings.sound = e.target.checked; audio.setSfxOn(settings.sound); } }), 'Sound effects'),
    el('label', { class: 'inline' }, 'Map seed (optional):', el('input', { type: 'number', min: 0, max: 4294967295, value: settings.seed, ariaLabel: 'Map seed', oninput: (e) => { settings.seed = e.target.value; } }))));
  menu.append(fsSound);

  menu.append(el('button', { class: 'start', type: 'button', text: 'DIG IN!', onclick: startGame }));
}

// ---------- game flow ----------
function startGame() {
  audio.unlock();
  audio.setMusicOn(settings.music); audio.setSfxOn(settings.sound);
  const seed = settings.seed !== '' && Number.isInteger(Number(settings.seed)) ? Number(settings.seed) >>> 0 : (Math.random() * 4294967296) >>> 0;
  const players = [];
  for (let i = 0; i < settings.count; i++) players.push({ name: settings.names[i].trim() || `Player ${i + 1}`, avatar: settings.avatars[i] });
  game = createGame({ seed, players, levels: settings.levels, stealCost: settings.stealCost });
  awards = null;
  ui = { t: 0, banner: null, toast: null, particles: [], confirmQuit: false };
  screen = 'game';
  menu.hidden = true; canvas.hidden = false;
  audio.playMusic(game.ladder[0]);
  onEvents([{ type: 'turn', player: game.active }]);
}

function toMenu() {
  screen = 'menu'; game = null; audio.stopMusic();
  canvas.hidden = true; menu.hidden = false;
  settings.seed = params.get('seed') ?? '';
  buildMenu();
}

const COLORS = { coin: '#ffd23f', gem: '#42e8ff', key: '#ffd23f', sand: '#d9c08a' };

function burst(x, y, color, n = 10) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, sp = 90 + (i % 3) * 50;
    ui.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.8, color, size: 4 + (i % 3) });
  }
}

function floatText(x, y, label, color) {
  ui.particles.push({ x, y, vx: 0, vy: -50, life: 1.2, color, label, size: 0 });
}

function toast(text, secs = 3) { ui.toast = { text, until: ui.t + secs }; }

function onEvents(events) {
  for (const e of events) {
    const p = e.player !== undefined && game.players[e.player] ? game.players[e.player].name : '';
    const pt = (e.x !== undefined && e.y !== undefined && game.tiles) ? tileRect(game, e.x, e.y) : null;
    const cx = pt ? pt.x + pt.w / 2 : 0, cy = pt ? pt.y + pt.h / 2 : 0;
    switch (e.type) {
      case 'turn': audio.sfx('chime'); ui.banner = { player: e.player, until: ui.t + 2 }; break;
      case 'dig': audio.sfx('dig'); burst(cx, cy, '#c9a06a', 8); break;
      case 'coin': audio.sfx('coin'); burst(cx, cy, COLORS.coin); floatText(cx, cy - 10, `+${e.amount}`, COLORS.coin); toast(`${p} found a coin!`); break;
      case 'gem': audio.sfx('gem'); burst(cx, cy, COLORS.gem, 16); floatText(cx, cy - 10, `+${e.amount}`, COLORS.gem); toast(`${p} found a gem!`); break;
      case 'key': audio.sfx('key'); burst(cx, cy, COLORS.key, 16); toast(`${p} found the KEY!`); break;
      case 'sand': toast(`${p} found only sand.`); break;
      case 'powerup': audio.sfx('powerup'); toast(`${p} found a ${e.item === 'bomb' ? 'bomb' : 'metal detector'}!`); break;
      case 'locked': audio.sfx('locked'); toast(`${p} found a locked chest! Someone needs the key.`); break;
      case 'steal': audio.sfx('steal'); toast(`${game.players[e.to].name} stole the key from ${game.players[e.from].name}!${e.cost ? ` (-${e.cost} coins)` : ''}`, 4); break;
      case 'bomb': audio.sfx('bomb'); toast(`${p} bombed a whole row!`); break;
      case 'detector': audio.sfx('detector', e.level); toast(`Metal detector says: ${e.level.toUpperCase()}!`, 4); break;
      case 'chest': audio.sfx('chest'); burst(cx, cy, '#ffd23f', 30); break;
      case 'level': ui.particles = []; ui.toast = null; audio.sfx('level'); audio.playMusic(e.biome); break;
      case 'skip': toast('No digs left for a player: skipping the turn.'); break;
      case 'blocked': audio.sfx('blocked'); toast({ protected: 'The key is protected for now!', 'too-poor': 'Stealing costs 2 coins.', locked: 'That chest needs the key.', 'already-dug': 'Already dug!', 'no-item': 'No power-up like that.' }[e.reason] ?? 'Not allowed.'); break;
      default: break;
    }
  }
}

function apply(next) {
  const prev = game;
  game = next;
  void prev;
  if (game.events.length) onEvents(game.events);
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
  if (screen === 'menu') return;
  if (HANDLED.has(e.key)) e.preventDefault();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'm') { settings.music = !settings.music; audio.setMusicOn(settings.music); if (ui) toast(settings.music ? 'Music on' : 'Music off', 1.5); return; }
  if (k === 'n') { settings.sound = !settings.sound; audio.setSfxOn(settings.sound); if (ui) toast(settings.sound ? 'Sounds on' : 'Sounds off', 1.5); return; }
  if (screen === 'award') { if (k === 'Enter' && !e.repeat) toMenu(); return; }
  if (ui.confirmQuit) { if (k === 'Escape') toMenu(); else ui.confirmQuit = false; return; }
  if (k === 'Escape') { ui.confirmQuit = true; return; }
  if (game.phase === 'levelEnd') { if ((k === ' ' || k === 'Enter') && !e.repeat) finishLevel(); return; }
  const flip = game.mod === 'flip' ? -1 : 1;
  if (k === 'ArrowLeft') apply(move(game, -1 * flip, 0));
  else if (k === 'ArrowRight') apply(move(game, 1 * flip, 0));
  else if (k === 'ArrowUp') apply(move(game, 0, -1));
  else if (k === 'ArrowDown') apply(move(game, 0, 1));
  else if ((k === ' ' || k === 'Enter') && !e.repeat) apply(dig(game));
  else if (k === 'd' && !e.repeat) apply(useItem(game, 'detector'));
  else if (k === 'b' && !e.repeat) apply(useItem(game, 'bomb'));
});

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (screen !== 'menu' && ui) {
    ui.t += dt;
    for (const p of ui.particles) { p.x += p.vx * dt; p.y += p.vy * dt; if (!p.label) p.vy += 300 * dt; p.life -= dt; }
    ui.particles = ui.particles.filter((p) => p.life > 0);
    ctx.clearRect(0, 0, W, H);
    if (screen === 'game') drawGame(ctx, game, ui); else drawAward(ctx, game, awards, ui);
  }
  requestAnimationFrame(frame);
}

// Read-only hooks that let an automated browser test look at the game.
window.__bigDig = { state: () => game, screen: () => screen, setCursor: (x, y) => { game = setCursor(game, x, y); } };

buildMenu();
requestAnimationFrame(frame);
