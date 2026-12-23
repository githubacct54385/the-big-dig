// Drawing for the "How to play" pages and the first-time power-up tip. Reads only; nothing here
// moves, so calm mode needs no special case. Hit rectangles come from helpButtons().
import { BIOMES } from './biomes.js';
import { RULES, HOT, WARM } from './logic.js';
import { ITEM_INFO } from './ui.js';
import { PAGES, TIPS } from './help.js';
import { W, H, drawIcon, rr, text, fit, drawTerrain, drawMarker, drawBackground, drawButton, PLAYER_COLORS } from './render.js';

const PANEL = { x: 40, y: 24, w: 1200, h: 672 };
const DIAG = { x: 720, y: 124, w: 490, h: 450 };
const B = BIOMES.dirt;
const GOLD = '#ffe14a';

export function helpButtons(h) {
  if (h.kind === 'tip') {
    return [
      { id: 'more', x: W / 2 - 290, y: 540, w: 270, h: 58, label: 'MORE HELP', fill: '#e8e8f8' },
      { id: 'close', x: W / 2 + 20, y: 540, w: 270, h: 58, label: 'GOT IT!', fill: '#5be37d' },
    ];
  }
  const last = h.page === PAGES.length - 1;
  const list = [
    { id: 'close', x: 1100, y: 40, w: 124, h: 46, label: 'CLOSE', fill: '#ff8a7a' },
    { id: 'prev', x: 70, y: 616, w: 200, h: 56, label: 'BACK', fill: '#e8e8f8', disabled: h.page === 0 },
    { id: 'next', x: 1010, y: 616, w: 200, h: 56, label: last ? 'GOT IT!' : 'NEXT', fill: '#5be37d' },
  ];
  PAGES.forEach((_, i) => list.push({ id: 'page', page: i, x: W / 2 - (PAGES.length * 40) / 2 + i * 40, y: 626, w: 36, h: 36 }));
  return list;
}

// ----- small drawing helpers -----
const tileColors = (kind) => (kind === 'dug' ? { f: B.dug, e: '#2a1a0e' } : kind === 'boots' ? { f: '#d9822b', e: '#ffd08a' } : { f: B.tile, e: B.tileEdge });
function tile(ctx, x, y, s, kind = 'dirt', lit = false) {
  const c = tileColors(kind);
  rr(ctx, x + 3, y + 3, s - 6, s - 6, 12); ctx.fillStyle = c.f; ctx.fill();
  ctx.lineWidth = lit ? 5 : 3; ctx.strokeStyle = lit ? GOLD : c.e; ctx.stroke();
}
const mark = (ctx, i, x, y, s, shape = ['circle', 'square', 'triangle', 'diamond'][i]) => drawMarker(ctx, shape, x + s / 2, y + s / 2, s * 0.24, PLAYER_COLORS[i]);
function arrow(ctx, x1, y1, x2, y2, { color = '#fff', lw = 6, curve = 0, dash = false } = {}) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash([2, 10]);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - curve;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  const a = Math.atan2(y2 - my, x2 - mx), L = 16;
  ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - L * Math.cos(a - 0.5), y2 - L * Math.sin(a - 0.5)); ctx.lineTo(x2 - L * Math.cos(a + 0.5), y2 - L * Math.sin(a + 0.5)); ctx.closePath(); ctx.fill();
  ctx.restore();
}
const label = (ctx, str, x, y, o = {}) => text(ctx, str, x, y, { size: 22, weight: 800, color: '#fff', align: 'center', stroke: 'rgba(0,0,0,0.7)', ...o });
const stepNum = (ctx, n, x, y, s) => text(ctx, String(n), x + s / 2, y + s / 2, { size: s * 0.4, weight: 900, color: GOLD, align: 'center', stroke: '#000' });

// ----- diagrams (each draws inside DIAG) -----
const DIAGRAMS = {
  turn(ctx, o) {
    const s = 84, x0 = o.x + 35;
    label(ctx, '1  MOVE', o.x + 70, o.y + 22, { color: GOLD, size: 28 });
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, o.y + 48, s, i === 0 ? 'dug' : 'dirt', i === 1 || i === 2);
    stepNum(ctx, 1, x0 + s, o.y + 48, s); stepNum(ctx, 2, x0 + 2 * s, o.y + 48, s);
    mark(ctx, 0, x0, o.y + 48, s);
    arrow(ctx, x0 + s / 2 + 10, o.y + 52, x0 + 2.5 * s, o.y + 52, { curve: 36, color: GOLD });
    label(ctx, '2  DIG', o.x + 100, o.y + 190, { color: GOLD, size: 28 });
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, o.y + 218, s, i === 0 ? 'dug' : i === 2 ? 'dug' : 'dirt');
    mark(ctx, 0, x0 + 2 * s, o.y + 218, s);
    drawIcon(ctx, 'shovel', x0 + 2.5 * s + 14, o.y + 218 + 18, 46, { angle: 0.6 });
    drawIcon(ctx, 'coin', x0 + 2.5 * s, o.y + 218 - 22, 44);
    label(ctx, '+1', x0 + 2.5 * s + 38, o.y + 218 - 22, { color: '#ffd23f', size: 26 });
    label(ctx, 'Walk 2 squares, then dig!', o.x + o.w / 2, o.y + 380, { size: 26 });
  },
  treasure(ctx, o) {
    const s = 128, x0 = o.x + 30;
    [['coin', '+' + RULES.coinValue, '#ffd23f'], ['gem', '+' + RULES.gemValue, '#42e8ff'], ['sand', 'nothing', '#d9c08a']].forEach(([k, t, col], i) => {
      const x = x0 + i * (s + 12), y = o.y + 80;
      tile(ctx, x, y, s, 'dug');
      if (k === 'sand') { ctx.fillStyle = '#d9c08a'; ctx.beginPath(); ctx.ellipse(x + s / 2, y + s * 0.62, s * 0.3, s * 0.14, 0, Math.PI, 0); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#1a1a1a'; ctx.stroke(); } else drawIcon(ctx, k, x + s / 2, y + s / 2, s * 0.6);
      label(ctx, t, x + s / 2, y + s + 28, { color: col, size: 30 });
    });
    label(ctx, 'Dig a square to find out!', o.x + o.w / 2, o.y + 340, { size: 26 });
  },
  chests(ctx, o) {
    const s = 128, x0 = o.x + 25, y = o.y + 40;
    [['key', '1. Dig up', 'the key'], ['lockedChest', '2. Walk onto', 'the chest'], ['chest', '3. Next turn:', 'DIG it open!']].forEach(([k, a, b], i) => {
      const x = x0 + i * (s + 18);
      tile(ctx, x, y, s, i === 2 ? 'dug' : 'dirt');
      drawIcon(ctx, k, x + s / 2, y + s / 2 - 6, s * 0.62);
      if (i >= 1) drawMarker(ctx, 'circle', x + 24, y + 24, 13, PLAYER_COLORS[0]);
      if (i === 2) drawIcon(ctx, 'shovel', x + s - 28, y + 30, 46, { angle: 0.6 });
      label(ctx, a, x + s / 2, y + s + 28, { size: 20 }); label(ctx, b, x + s / 2, y + s + 52, { size: 20 });
      if (i < 2) arrow(ctx, x + s + 2, y + s / 2, x + s + 16, y + s / 2, { lw: 4 });
    });
    label(ctx, 'Opening a chest ends the level,', o.x + o.w / 2, o.y + 300, { size: 24 });
    label(ctx, 'and the next level starts!', o.x + o.w / 2, o.y + 332, { size: 24 });
  },
  steal(ctx, o) {
    const s = 100, x0 = o.x + 45, y = o.y + 30;
    for (let i = 0; i < 4; i++) tile(ctx, x0 + i * s, y, s, 'dug');
    mark(ctx, 1, x0 + s, y, s); drawIcon(ctx, 'key', x0 + 1.5 * s, y + 6, 40);
    mark(ctx, 0, x0 + 2 * s, y, s);
    arrow(ctx, x0 + 1.75 * s, y - 6, x0 + 2.3 * s, y - 6, { color: GOLD, curve: 26 });
    label(ctx, 'Right next to the holder', o.x + o.w / 2, y + s + 28, { size: 22 });
    drawButton(ctx, { x: o.x + 135, y: y + s + 52, w: 220, h: 54, label: 'STEAL KEY!' }, { hover: null, t: 0 }, { fill: '#ff8a7a', size: 22, sub: 'T' });
    // corners count
    const y2 = o.y + 250, x2 = o.x + 70, c = 86;
    for (let i = 0; i < 4; i++) tile(ctx, x2 + (i % 2) * c, y2 + Math.floor(i / 2) * c, c, 'dug');
    mark(ctx, 1, x2, y2, c); drawIcon(ctx, 'key', x2 + c / 2, y2 + 10, 34);
    mark(ctx, 2, x2 + c, y2 + c, c);
    label(ctx, 'Corners count!', x2 + 2 * c + 100, y2 + c - 14, { size: 26, color: GOLD });
    label(ctx, 'Too far away? Use', x2 + 2 * c + 100, y2 + c + 22, { size: 20 });
    label(ctx, 'the hook!', x2 + 2 * c + 100, y2 + c + 46, { size: 20 });
  },
  detector(ctx, o) {
    [['HOT', '#ff4d3a', `${HOT} squares or less`], ['WARM', '#ff9f1c', `${WARM} squares or less`], ['COLD', '#4db8ff', 'far away']].forEach(([w, col, d], i) => {
      const y = o.y + 8 + i * 58;
      rr(ctx, o.x + 20, y, 150, 48, 24); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#111'; ctx.stroke();
      text(ctx, w, o.x + 95, y + 25, { size: 28, weight: 900, color: '#111', align: 'center' });
      text(ctx, d, o.x + 190, y + 25, { size: 24, weight: 700, color: '#fff' });
    });
    label(ctx, 'from a key or chest', o.x + o.w / 2, o.y + 192, { size: 22 });
    const s = 84, x0 = o.x + 35, y = o.y + 285;
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, y, s, 'dirt');
    ctx.fillStyle = 'rgba(255,150,40,0.55)'; rr(ctx, x0 - 6, y + 4, 5 * s + 12, s - 8, 14); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe14a'; ctx.stroke();
    drawIcon(ctx, 'coin', x0 + s / 2, y + s / 2, s * 0.6); drawIcon(ctx, 'key', x0 + 1.5 * s, y + s / 2, s * 0.6);
    mark(ctx, 0, x0 + 2 * s, y, s); drawIcon(ctx, 'bomb', x0 + 2.5 * s, y - 18, 44);
    drawIcon(ctx, 'gem', x0 + 3.5 * s, y + s / 2, s * 0.6); drawIcon(ctx, 'boots', x0 + 4.5 * s, y + s / 2, s * 0.6);
    label(ctx, 'BOOM! The whole row!', o.x + o.w / 2, y + s + 36, { size: 26, color: GOLD });
  },
  boots(ctx, o) {
    const s = 66, x0 = o.x + 14, y = o.y + 90;
    for (let i = 0; i < 7; i++) tile(ctx, x0 + i * s, y, s, i === 0 ? 'dug' : i >= 3 && i <= 4 ? 'boots' : 'dirt', i > 0 && i < 5);
    for (let i = 1; i <= 4; i++) stepNum(ctx, i, x0 + i * s, y, s);
    mark(ctx, 0, x0, y, s);
    const brace = (a, b, yy, col, txt) => { ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x0 + a * s + 6, yy); ctx.lineTo(x0 + (b + 1) * s - 6, yy); ctx.stroke(); label(ctx, txt, x0 + ((a + b + 1) / 2) * s, yy + 28, { size: 22, color: col }); };
    brace(1, 2, y + s + 16, '#fff', 'Normal: 2 steps');
    brace(1, 4, y + s + 80, '#ff9f1c', 'With boots: 4 steps');
    label(ctx, 'Orange = boots only', o.x + o.w / 2, y - 30, { size: 26, color: '#ff9f1c' });
    drawIcon(ctx, 'boots', o.x + o.w / 2, o.y + 400, 56);
  },
  hook(ctx, o) {
    const s = 70, x0 = o.x + 35;
    label(ctx, 'ZIP!', o.x + 60, o.y + 22, { size: 30, color: GOLD });
    let y = o.y + 70;
    for (let i = 0; i < 6; i++) tile(ctx, x0 + i * s, y, s, i === 0 ? 'dug' : 'dirt', i === 5);
    mark(ctx, 0, x0, y, s); drawIcon(ctx, 'grapple', x0 + 0.9 * s, y + 10, 38);
    arrow(ctx, x0 + s * 0.7, y + 4, x0 + 5.5 * s, y + 4, { color: '#c8a05a', curve: 50, dash: true });
    label(ctx, `Up to ${RULES.grappleSelf} squares away, in a straight line`, o.x + o.w / 2, y + s + 28, { size: 21 });
    label(ctx, 'GRAB!', o.x + 66, o.y + 238, { size: 30, color: GOLD });
    y = o.y + 286;
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, y, s, i === 0 || i === 3 ? 'dug' : 'dirt');
    mark(ctx, 0, x0, y, s); mark(ctx, 1, x0 + 3 * s, y, s); drawIcon(ctx, 'key', x0 + 3.5 * s, y + 8, 36);
    arrow(ctx, x0 + 0.8 * s, y + s / 2, x0 + 2.8 * s, y + s / 2, { color: '#c8a05a', dash: true });
    arrow(ctx, x0 + 3.1 * s, y - 8, x0 + 0.7 * s, y - 8, { color: GOLD, curve: 34 });
    label(ctx, `Holder up to ${RULES.grappleGrab} squares away: take the key!`, o.x + o.w / 2, y + s + 28, { size: 21 });
  },
  swordnet(ctx, o) {
    const s = 100, x0 = o.x + 45;
    label(ctx, 'SWORD', o.x + o.w / 2, o.y + 24, { size: 28, color: GOLD });
    let y = o.y + 56;
    for (let i = 0; i < 3; i++) tile(ctx, x0 + i * s, y, s, i === 1 ? 'dug' : 'dirt');
    mark(ctx, 0, x0 + s, y, s); drawIcon(ctx, 'sword', x0 + 1.9 * s, y + 18, 52);
    drawIcon(ctx, 'grub', x0 + 2.5 * s, y + s / 2, s * 0.7); drawIcon(ctx, 'guardian', x0 + 0.5 * s, y + s / 2, s * 0.6);
    label(ctx, 'Hit it! It gets scared.', o.x + o.w / 2, y + s + 28, { size: 22 });
    label(ctx, 'NET', o.x + o.w / 2, o.y + 250, { size: 28, color: GOLD });
    y = o.y + 286;
    for (let i = 0; i < 4; i++) tile(ctx, x0 + i * 90, y, 90, i === 0 ? 'dug' : 'dirt');
    mark(ctx, 0, x0, y, 90); drawIcon(ctx, 'net', x0 + 1.3 * 90, y + 28, 50); arrow(ctx, x0 + 1.55 * 90, y + 36, x0 + 3.1 * 90, y + 36, { color: GOLD, dash: true, curve: 30 });
    drawIcon(ctx, 'thief', x0 + 3.5 * 90, y + 45, 60);
    label(ctx, 'Slow: it moves every other round', o.x + o.w / 2, y + 90 + 28, { size: 21 });
  },
  extras(ctx, o) {
    const s = 84, x0 = o.x + 35;
    label(ctx, 'ZAP!', o.x + o.w / 2, o.y + 24, { size: 30, color: GOLD });
    let y = o.y + 56;
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, y, s, i === 0 ? 'dug' : 'dirt');
    drawTerrain(ctx, 'pad', { x: x0 + s, y, w: s, h: s }); drawTerrain(ctx, 'pad', { x: x0 + 4 * s, y, w: s, h: s });
    mark(ctx, 0, x0, y, s);
    arrow(ctx, x0 + s * 0.7, y + 6, x0 + 1.3 * s, y + 6, { color: GOLD, lw: 5 });
    arrow(ctx, x0 + 1.5 * s, y + s + 2, x0 + 4.5 * s, y + s + 2, { color: '#7fe0ff', curve: 40, dash: true, lw: 5 });
    label(ctx, 'Step on one, pop out of the other', o.x + o.w / 2, y + s + 34, { size: 21 });
    label(ctx, 'TRAP', o.x + o.w / 2, o.y + 230, { size: 28, color: GOLD });
    y = o.y + 262;
    for (let i = 0; i < 4; i++) tile(ctx, x0 + i * s, y, s, i === 0 ? 'dug' : 'dirt');
    drawTerrain(ctx, 'trap', { x: x0 + 2 * s, y, w: s, h: s });
    mark(ctx, 0, x0, y, s); arrow(ctx, x0 + s * 0.7, y + 8, x0 + 2.4 * s, y + 8, { color: '#fff', curve: 26, lw: 5 });
    label(ctx, 'Walk over: fine. END your turn on it:', o.x + o.w / 2, y + s + 26, { size: 20 });
    label(ctx, 'you skip your next turn.', o.x + o.w / 2, y + s + 52, { size: 20 });
    drawIcon(ctx, 'shield', o.x + o.w - 60, o.y + 238, 60);
  },
  plants(ctx, o) {
    const s = 84, x0 = o.x + 35;
    label(ctx, 'SNAP!', o.x + o.w / 2, o.y + 24, { size: 30, color: GOLD });
    let y = o.y + 56;
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, y, s, i === 0 ? 'dug' : 'dirt', i === 1 || i === 2);
    mark(ctx, 0, x0, y, s); drawTerrain(ctx, 'plant', { x: x0 + 2 * s, y, w: s, h: s });
    arrow(ctx, x0 + s * 0.6, y + 8, x0 + 2.4 * s, y + 8, { color: GOLD, curve: 26, lw: 5 });
    label(ctx, 'You stop on it. Turn over!', o.x + o.w / 2, y + s + 28, { size: 22 });
    label(ctx, 'Clear it', o.x + o.w / 2, o.y + 240, { size: 28, color: GOLD });
    y = o.y + 280;
    tile(ctx, x0, y, s, 'dirt'); drawTerrain(ctx, 'plant', { x: x0, y, w: s, h: s });
    drawIcon(ctx, 'bomb', x0 + 1.7 * s, y + s / 2, 46); drawIcon(ctx, 'glove', x0 + 2.7 * s, y + s / 2, 46);
    arrow(ctx, x0 + 3.3 * s, y + s / 2, x0 + 4.2 * s, y + s / 2, { lw: 5 });
    tile(ctx, x0 + 4.1 * s, y, s, 'dug');
    label(ctx, 'A bomb or the glove', o.x + o.w / 2, y + s + 28, { size: 22 });
  },
  thief(ctx, o) {
    const s = 80, x0 = o.x + 25;
    label(ctx, 'It shows where it goes next', o.x + o.w / 2, o.y + 24, { size: 24, color: GOLD });
    let y = o.y + 56;
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, y, s, 'dirt', i === 2);
    drawIcon(ctx, 'thief', x0 + 4.5 * s, y + s / 2, s * 0.75); mark(ctx, 1, x0, y, s); drawIcon(ctx, 'key', x0 + 0.5 * s, y + 14, 30);
    arrow(ctx, x0 + 4.1 * s, y + s / 2, x0 + 2.6 * s, y + s / 2, { color: '#ff4d3a', dash: true, lw: 5 });
    label(ctx, 'Move out of reach, or stay safe!', o.x + o.w / 2, y + s + 26, { size: 21 });
    label(ctx, 'Got the key? Chase it!', o.x + o.w / 2, o.y + 230, { size: 24, color: GOLD });
    y = o.y + 266;
    for (let i = 0; i < 4; i++) tile(ctx, x0 + i * s, y, s, 'dirt');
    mark(ctx, 0, x0 + s, y, s); drawIcon(ctx, 'thief', x0 + 2.5 * s, y + s / 2, s * 0.7); drawIcon(ctx, 'key', x0 + 2.9 * s, y + 14, 30);
    text(ctx, 'STEAL!', x0 + 1.55 * s, y - 8, { size: 22, weight: 900, color: GOLD, align: 'center', stroke: '#000' });
    label(ctx, 'Next to it: press T. Free!', o.x + o.w / 2, y + s + 26, { size: 21 });
  },
  monsters(ctx, o) {
    const s = 84, x0 = o.x + 35;
    label(ctx, 'Arrows show the next step', o.x + o.w / 2, o.y + 24, { size: 24, color: GOLD });
    let y = o.y + 56;
    for (let i = 0; i < 5; i++) tile(ctx, x0 + i * s, y, s, 'dirt');
    drawIcon(ctx, 'grub', x0 + 0.5 * s, y + s / 2, s * 0.7); drawIcon(ctx, 'swiper', x0 + 4.5 * s, y + s / 2, s * 0.7); mark(ctx, 2, x0 + 2 * s, y, s);
    arrow(ctx, x0 + 0.95 * s, y + s / 2, x0 + 1.6 * s, y + s / 2, { color: '#c58bff', dash: true, lw: 5 });
    arrow(ctx, x0 + 4.05 * s, y + s / 2, x0 + 3.4 * s, y + s / 2, { color: '#c58bff', dash: true, lw: 5 });
    label(ctx, 'They never take coins!', o.x + o.w / 2, y + s + 26, { size: 21 });
    label(ctx, 'The guardian', o.x + o.w / 2, o.y + 230, { size: 24, color: GOLD });
    y = o.y + 266;
    tile(ctx, x0 + s, y, s, 'dirt'); drawIcon(ctx, 'lockedChest', x0 + 1.5 * s, y + s / 2, s * 0.6); drawIcon(ctx, 'guardian', x0 + 1.5 * s, y + s / 2 - 4, s * 0.7);
    drawIcon(ctx, 'sword', x0 + 3 * s, y + s / 2, 54); text(ctx, 'x2', x0 + 3.7 * s, y + s / 2, { size: 30, weight: 900, color: GOLD, stroke: '#000' });
    label(ctx, 'Two hits, then open the chest', o.x + o.w / 2, y + s + 26, { size: 21 });
  },
  hazards(ctx, o) {
    const s = 100, x0 = o.x + 45;
    label(ctx, 'Walking over hazards', o.x + o.w / 2, o.y + 20, { size: 24 });
    let y = o.y + 56;
    for (let i = 0; i < 4; i++) tile(ctx, x0 + i * s, y, s, i === 0 ? 'dug' : 'dirt');
    drawTerrain(ctx, 'mud', { x: x0 + s, y, w: s, h: s }); drawTerrain(ctx, 'hole', { x: x0 + 2 * s, y, w: s, h: s });
    mark(ctx, 0, x0, y, s);
    arrow(ctx, x0 + s * 0.6, y + 6, x0 + 1.5 * s, y + 6, { color: GOLD, curve: 20, lw: 5 });
    arrow(ctx, x0 + 1.5 * s, y + 6, x0 + 3.5 * s, y + 6, { color: GOLD, curve: 40, lw: 5 });
    label(ctx, 'Mud costs 2. Hop over the hole!', o.x + o.w / 2, y + s + 28, { size: 22 });
    label(ctx, 'Boulders', o.x + o.w / 2, o.y + 250, { size: 24 });
    y = o.y + 286;
    tile(ctx, x0 + 10, y, s, 'dirt'); drawTerrain(ctx, 'rock', { x: x0 + 10, y, w: s, h: s });
    drawIcon(ctx, 'bomb', x0 + 1.9 * s, y + s / 2, 50); arrow(ctx, x0 + 2.35 * s, y + s / 2, x0 + 2.95 * s, y + s / 2, { lw: 5 });
    tile(ctx, x0 + 3 * s - 10, y, s, 'dirt');
    ctx.fillStyle = '#8d93a0'; for (const [dx, dy, r] of [[28, 66, 9], [52, 72, 7], [70, 64, 8], [44, 58, 5]]) { ctx.beginPath(); ctx.arc(x0 + 3 * s - 10 + dx, y + dy, r, 0, 7); ctx.fill(); }
    label(ctx, 'A bomb smashes a boulder', o.x + o.w / 2, y + s + 28, { size: 22 });
  },
};

function drawRow(ctx, r, x, y) {
  rr(ctx, x, y, 76, 76, 16); ctx.fillStyle = '#2b2b4a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#6a6a8a'; ctx.stroke();
  const cx = x + 38, cy = y + 38;
  if (r.badge) { ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2); ctx.fillStyle = GOLD; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke(); text(ctx, r.badge, cx, cy + 1, { size: r.badge.length > 1 ? 24 : 34, weight: 900, color: '#111', align: 'center' }); }
  else if (r.terrain) { rr(ctx, x + 8, y + 8, 60, 60, 10); ctx.fillStyle = B.tile; ctx.fill(); drawTerrain(ctx, r.terrain, { x: x + 8, y: y + 8, w: 60, h: 60 }); }
  else if (r.icon === 'sand') { ctx.fillStyle = '#d9c08a'; ctx.beginPath(); ctx.ellipse(cx, cy + 14, 28, 18, 0, Math.PI, 0); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#1a1a1a'; ctx.stroke(); }
  else drawIcon(ctx, r.icon, cx, cy, 58);
  text(ctx, r.head, x + 98, y + 14, { size: 30, weight: 900, color: GOLD });
  r.lines.forEach((l, i) => text(ctx, l, x + 98, y + 46 + i * 28, { size: 24, weight: 600, color: '#fff' }));
  return Math.max(76, 36 + r.lines.length * 28) + 20;
}

function panel(ctx, p, border = GOLD) {
  ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(0, 0, W, H);
  rr(ctx, p.x, p.y, p.w, p.h, 28); ctx.fillStyle = '#1b1b2e'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = border; ctx.stroke();
}

export function drawHelpOverlay(ctx, h, t) {
  const ui = { hover: h.hover, t };
  if (h.kind === 'tip') return drawTip(ctx, h, ui);
  const page = PAGES[h.page];
  panel(ctx, PANEL);
  text(ctx, fit(ctx, page.title, 780, 46, 900), 76, 62, { size: 46, weight: 900, color: GOLD });
  text(ctx, `Page ${h.page + 1} of ${PAGES.length}`, 1080, 62, { size: 22, weight: 700, color: '#cde', align: 'right' });
  let y = 124;
  for (const r of page.rows) y += drawRow(ctx, r, 76, y);
  rr(ctx, DIAG.x, DIAG.y, DIAG.w, DIAG.h, 20); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#4a4a6a'; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(DIAG.x, DIAG.y, DIAG.w, DIAG.h); ctx.clip();
  DIAGRAMS[page.diagram](ctx, DIAG);
  ctx.restore();
  text(ctx, 'Arrow keys turn the page. Esc closes. Your game waits for you!', W / 2, 594, { size: 20, weight: 600, color: '#cde', align: 'center' });
  for (const b of helpButtons(h)) {
    if (b.id === 'page') {
      const on = b.page === h.page, c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      ctx.beginPath(); ctx.arc(c.x, c.y, on ? 12 : 9, 0, Math.PI * 2); ctx.fillStyle = on ? GOLD : (h.hover && h.hover.id === 'page' && h.hover.page === b.page ? '#fff' : '#6a6a8a'); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke();
    } else drawButton(ctx, b, { hover: h.hover && h.hover.id === b.id ? b : null, t }, { fill: b.fill, size: b.id === 'close' ? 22 : 28, disabled: !!b.disabled });
  }
}

function drawTip(ctx, h, ui) {
  const tip = TIPS[h.item];
  const p = { x: W / 2 - 340, y: 110, w: 680, h: 500 };
  panel(ctx, p, '#ff9f1c');
  rr(ctx, W / 2 - 60, p.y + 24, 120, 120, 24); ctx.fillStyle = '#2b2b4a'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#ff9f1c'; ctx.stroke();
  drawIcon(ctx, tip.icon ?? h.item, W / 2, p.y + 84, 96);
  text(ctx, tip.title ?? `You found the ${ITEM_INFO[h.item].label}!`, W / 2, p.y + 186, { size: tip.title ? 38 : 44, weight: 900, color: GOLD, align: 'center' });
  tip.lines.forEach((l, i) => text(ctx, l, W / 2, p.y + 244 + i * 38, { size: 28, weight: 600, color: '#fff', align: 'center' }));
  text(ctx, 'Press H any time to see all the help.', W / 2, p.y + 404, { size: 20, weight: 600, color: '#cde', align: 'center' });
  for (const b of helpButtons(h)) drawButton(ctx, b, { hover: h.hover && h.hover.id === b.id ? b : null, t: ui.t }, { fill: b.fill, size: 30 });
}

// A calm backdrop for the help opened from the menu.
export function drawHelpBackdrop(ctx, t) { drawBackground(ctx, 'dirt', t); }
