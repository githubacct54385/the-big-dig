// Drawing only. Reads a game state and shows it; never changes it.
import { BIOMES } from './biomes.js';
import { standings, placeOf, visibleKind, focus, routePath, gloveTargets, terrainAt, RULES } from './logic.js';
import { actionState, turnPrompt, itemPrompt, itemUsable, guides, itemOrder, ITEM_INFO, toolBadges, bowLanes } from './ui.js';
import { ambientCritters, ambientPos, guardianActive, toolTargets, isNapping } from './critters.js';
import { AVATARS, drawAvatar } from './avatars.js';
import { clamp01, easeInOut, easeOutBack, descentText } from './fx.js';

export const W = 1280;
export const H = 720;
const TILE_MAX = 104;
const BOARD = { x: 450, y: 122 };
const FONT = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const PLAYER_COLORS = ['#ff5a5a', '#3da5ff', '#ffd23f', '#5be37d'];
export const PLAYER_SHAPES = ['circle', 'square', 'triangle', 'diamond'];

// Clickable buttons (canvas coordinates). main.js uses the same rectangles for mouse clicks.
export const BTN = {
  menu: { x: 12, y: 664, w: 100, h: 44, label: 'MENU' },
  help: { x: 118, y: 664, w: 108, h: 44, label: '? HELP' },
  quitYes: { x: 340, y: 430, w: 280, h: 70, label: 'Back to menu' },
  quitNo: { x: 660, y: 430, w: 280, h: 70, label: 'Keep playing' },
  awardMenu: { x: 490, y: 650, w: 300, h: 56, label: 'Back to menu' },
  dig: { x: 756, y: 653, w: 172, h: 52, label: 'DIG HERE!', sub: 'Space' },
  steal: { x: 936, y: 653, w: 172, h: 52, label: 'STEAL KEY!', sub: 'T' },
  skip: { x: 1116, y: 653, w: 136, h: 52, label: 'SKIP', sub: 'P' },
};
// The five power-up slots on a player card (clickable on the active player's card).
// With monsters on there are ten slots (sword, net, bow, armor, shield too), so they wrap onto a second row.
export const itemRect = (i, j, n = 5) => {
  if (n <= 5) return { x: 24 + j * 58, y: 12 + i * 154 + 96, w: 56, h: 46 };
  // More than five slots wrap onto a second row (five to a row), so nothing is squeezed or cut off.
  const col = j % 5, row = Math.floor(j / 5);
  return { x: 24 + col * 58, y: 12 + i * 154 + 88 + row * 29, w: 56, h: 27 };
};
export const hitBtn = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

function drawButton(ctx, b, ui, { fill = '#ffd23f', ink = '#111', size = 24, sub = null, disabled = false, pulse = false } = {}) {
  const hot = ui.hover === b && !disabled;
  ctx.save();
  if (disabled) { fill = '#4a4e63'; ink = '#aab'; ctx.globalAlpha = 0.85; }
  if (pulse && !disabled) { ctx.shadowColor = '#fff6a8'; ctx.shadowBlur = 10 + 10 * Math.sin(ui.t * 6); }
  rr(ctx, b.x, b.y + 4, b.w, b.h, 16); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  rr(ctx, b.x, b.y, b.w, b.h, 16); ctx.fillStyle = hot ? '#fff' : fill; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = hot ? '#ffd23f' : '#111'; ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + (sub ? -6 : 1), { size, weight: 900, color: ink, align: 'center' });
  if (sub) text(ctx, sub, b.x + b.w / 2, b.y + b.h / 2 + 16, { size: 13, weight: 600, color: ink, align: 'center' });
  ctx.restore();
}

export const ordinal = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);

// Squares shrink on bigger boards so the whole board still fits.
export const tileSize = (s) => Math.min(TILE_MAX, Math.floor(920 / s.cols), Math.floor(516 / s.rows));
const boardTop = (s) => BOARD.y + (516 - s.rows * tileSize(s)) / 2;

export function tileRect(s, x, y) {
  const T = tileSize(s);
  const ox = 340 + (W - 340 - 20 - s.cols * T) / 2;
  const col = s.mod === 'flip' ? s.cols - 1 - x : x;
  return { x: ox + col * T, y: boardTop(s) + y * T, w: T, h: T };
}

// Which square is under this canvas point? (null if none)
export function tileAt(s, px, py) {
  const T = tileSize(s);
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    const r = tileRect(s, x, y);
    if (px >= r.x && px < r.x + T && py >= r.y && py < r.y + T) return { x, y };
  }
  return null;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 20, weight = 700, color = '#fff', align = 'left', base = 'middle', stroke = null } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (stroke) { ctx.lineWidth = 4; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function fit(ctx, str, maxW, size, weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  if (ctx.measureText(str).width <= maxW) return str;
  let s = str;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

// ---------- icons ----------
export function drawIcon(ctx, kind, cx, cy, size, opts = {}) {
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.strokeStyle = '#1a1a1a';
  switch (kind) {
    case 'coin':
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.strokeStyle = '#c99a00'; ctx.stroke();
      text(ctx, '1', 0, 1, { size: r * 0.9, color: '#8a6500', align: 'center' });
      break;
    case 'gem':
      ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.2); ctx.lineTo(-r * 0.4, -r * 0.7); ctx.lineTo(r * 0.4, -r * 0.7); ctx.lineTo(r * 0.7, -r * 0.2); ctx.lineTo(0, r * 0.8); ctx.closePath();
      ctx.fillStyle = '#42e8ff'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.2); ctx.lineTo(r * 0.7, -r * 0.2); ctx.moveTo(-r * 0.2, -r * 0.2); ctx.lineTo(0, r * 0.8); ctx.lineTo(r * 0.2, -r * 0.2); ctx.stroke();
      break;
    case 'key':
      ctx.beginPath(); ctx.arc(-r * 0.4, 0, r * 0.38, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.4, 0, r * 0.14, 0, Math.PI * 2); ctx.fillStyle = '#333'; ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(-r * 0.05, -r * 0.1, r * 0.95, r * 0.2); ctx.strokeRect(-r * 0.05, -r * 0.1, r * 0.95, r * 0.2);
      ctx.fillRect(r * 0.5, r * 0.1, r * 0.15, r * 0.3); ctx.strokeRect(r * 0.5, r * 0.1, r * 0.15, r * 0.3);
      ctx.fillRect(r * 0.75, r * 0.1, r * 0.15, r * 0.22); ctx.strokeRect(r * 0.75, r * 0.1, r * 0.15, r * 0.22);
      break;
    case 'chest': case 'lockedChest': {
      const locked = kind === 'lockedChest';
      rr(ctx, -r * 0.85, -r * 0.2, r * 1.7, r * 0.95, r * 0.12); ctx.fillStyle = locked ? '#8a4b1f' : '#c5832b'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.85, -r * 0.2); ctx.quadraticCurveTo(0, -r * 1.1, r * 0.85, -r * 0.2); ctx.closePath(); ctx.fillStyle = locked ? '#a05a28' : '#e0a040'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(-r * 0.12, -r * 0.3, r * 0.24, r * 0.5); ctx.strokeRect(-r * 0.12, -r * 0.3, r * 0.24, r * 0.5);
      if (locked) { // padlock: shape tells "needs key" without color
        ctx.beginPath(); ctx.arc(0, -r * 0.05, r * 0.2, Math.PI, 0); ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = size * 0.08; ctx.stroke();
        ctx.fillStyle = '#ddd'; rr(ctx, -r * 0.25, -r * 0.05, r * 0.5, r * 0.4, r * 0.06); ctx.fill(); ctx.lineWidth = size * 0.04; ctx.stroke();
      } else { ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.08, 0, Math.PI * 2); ctx.fillStyle = '#333'; ctx.fill(); }
      break;
    }
    case 'detector':
      ctx.beginPath(); ctx.moveTo(r * 0.5, -r * 0.7); ctx.lineTo(-r * 0.2, r * 0.3); ctx.lineWidth = size * 0.1; ctx.strokeStyle = '#555'; ctx.stroke();
      ctx.lineWidth = Math.max(2, size * 0.06); ctx.strokeStyle = '#1a1a1a';
      ctx.beginPath(); ctx.ellipse(-r * 0.3, r * 0.45, r * 0.5, r * 0.28, -0.3, 0, Math.PI * 2); ctx.fillStyle = '#b8c4d0'; ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = size * 0.06;
      for (let k = 1; k <= 2; k++) { ctx.beginPath(); ctx.arc(r * 0.5, -r * 0.7, r * 0.25 * k, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke(); }
      break;
    case 'bomb':
      ctx.beginPath(); ctx.arc(0, r * 0.15, r * 0.6, 0, Math.PI * 2); ctx.fillStyle = '#2b2b2b'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.05, r * 0.15, 0, Math.PI * 2); ctx.fillStyle = '#777'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(r * 0.25, -r * 0.35); ctx.quadraticCurveTo(r * 0.5, -r * 0.7, r * 0.7, -r * 0.55); ctx.strokeStyle = '#c8a05a'; ctx.lineWidth = size * 0.08; ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.72, -r * 0.55, r * 0.14, 0, Math.PI * 2); ctx.fillStyle = '#ff6a1a'; ctx.fill();
      break;
    case 'boots':
      ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.8); ctx.lineTo(r * 0.15, -r * 0.8); ctx.lineTo(r * 0.15, r * 0.1); ctx.lineTo(r * 0.8, r * 0.3);
      ctx.quadraticCurveTo(r * 0.95, r * 0.75, r * 0.5, r * 0.75); ctx.lineTo(-r * 0.5, r * 0.75); ctx.lineTo(-r * 0.5, -r * 0.1); ctx.closePath();
      ctx.fillStyle = '#3da5ff'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1a1a1a'; ctx.fillRect(-r * 0.5, r * 0.55, r * 1.3, r * 0.22);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = size * 0.07;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-r * 0.95, -r * 0.2 + k * r * 0.3); ctx.lineTo(-r * 0.62, -r * 0.2 + k * r * 0.3); ctx.stroke(); }
      break;
    case 'grapple':
      ctx.strokeStyle = '#c8a05a'; ctx.lineWidth = size * 0.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-r * 0.85, -r * 0.85); ctx.quadraticCurveTo(-r * 0.2, -r * 0.7, r * 0.05, -r * 0.3); ctx.stroke();
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = size * 0.2;
      ctx.beginPath(); ctx.arc(r * 0.1, r * 0.2, r * 0.5, -Math.PI * 0.55, Math.PI * 0.95); ctx.stroke();
      ctx.strokeStyle = '#c0c8d0'; ctx.lineWidth = size * 0.11;
      ctx.beginPath(); ctx.arc(r * 0.1, r * 0.2, r * 0.5, -Math.PI * 0.55, Math.PI * 0.95); ctx.stroke();
      ctx.fillStyle = '#c0c8d0'; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.beginPath(); ctx.moveTo(-r * 0.46, r * 0.35); ctx.lineTo(-r * 0.62, r * 0.05); ctx.lineTo(-r * 0.28, r * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    case 'glove': // boxing glove: a round fist on a cuff
      ctx.beginPath(); ctx.moveTo(-r * 0.75, r * 0.2); ctx.quadraticCurveTo(-r * 0.85, -r * 0.7, -r * 0.1, -r * 0.8);
      ctx.quadraticCurveTo(r * 0.8, -r * 0.9, r * 0.8, -r * 0.1); ctx.quadraticCurveTo(r * 0.8, r * 0.45, r * 0.15, r * 0.45); ctx.lineTo(-r * 0.4, r * 0.45); ctx.closePath();
      ctx.fillStyle = '#ff4d3a'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.2, r * 0.22, 0, Math.PI * 2); ctx.fillStyle = '#ff8a7a'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(-r * 0.75, r * 0.45, r * 0.9, r * 0.35); ctx.strokeRect(-r * 0.75, r * 0.45, r * 0.9, r * 0.35);
      break;
    case 'shovel':
      ctx.rotate(opts.angle ?? 0.5);
      ctx.fillStyle = '#8b5a2b'; ctx.fillRect(-r * 0.08, -r * 0.95, r * 0.16, r * 1.1); ctx.strokeRect(-r * 0.08, -r * 0.95, r * 0.16, r * 1.1);
      ctx.fillRect(-r * 0.25, -r * 0.95, r * 0.5, r * 0.14); ctx.strokeRect(-r * 0.25, -r * 0.95, r * 0.5, r * 0.14);
      ctx.beginPath(); ctx.moveTo(-r * 0.35, r * 0.1); ctx.lineTo(r * 0.35, r * 0.1); ctx.lineTo(r * 0.3, r * 0.7); ctx.lineTo(0, r * 0.95); ctx.lineTo(-r * 0.3, r * 0.7); ctx.closePath();
      ctx.fillStyle = '#c0c8d0'; ctx.fill(); ctx.stroke();
      break;
    case 'shield':
      ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(r * 0.7, -r * 0.5); ctx.lineTo(r * 0.6, r * 0.2); ctx.quadraticCurveTo(0, r * 0.95, 0, r * 0.95); ctx.quadraticCurveTo(0, r * 0.95, -r * 0.6, r * 0.2); ctx.lineTo(-r * 0.7, -r * 0.5); ctx.closePath();
      ctx.fillStyle = '#6aa7ff'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.12, -r * 0.1, r * 0.2, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(r * 0.04, -r * 0.16, r * 0.4, r * 0.12); ctx.strokeRect(r * 0.04, -r * 0.16, r * 0.4, r * 0.12);
      break;
    case 'trophy':
      ctx.beginPath(); ctx.moveTo(-r * 0.55, -r * 0.7); ctx.lineTo(r * 0.55, -r * 0.7); ctx.quadraticCurveTo(r * 0.5, r * 0.2, 0, r * 0.25); ctx.quadraticCurveTo(-r * 0.5, r * 0.2, -r * 0.55, -r * 0.7); ctx.closePath();
      ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.6, -r * 0.35, r * 0.25, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 0.6, -r * 0.35, r * 0.25, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
      ctx.fillStyle = '#c99a00'; ctx.fillRect(-r * 0.1, r * 0.2, r * 0.2, r * 0.35); ctx.fillRect(-r * 0.4, r * 0.55, r * 0.8, r * 0.2); ctx.strokeRect(-r * 0.4, r * 0.55, r * 0.8, r * 0.2);
      break;
    case 'bow': {
      ctx.lineWidth = Math.max(3, r * 0.14); ctx.strokeStyle = '#8b5a2b';
      ctx.beginPath(); ctx.arc(-r * 0.2, 0, r * 0.85, -1.15, 1.15); ctx.stroke();
      ctx.lineWidth = Math.max(1.5, r * 0.06); ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(-r * 0.2 + Math.cos(-1.15) * r * 0.85, Math.sin(-1.15) * r * 0.85); ctx.lineTo(-r * 0.2 + Math.cos(1.15) * r * 0.85, Math.sin(1.15) * r * 0.85); ctx.stroke();
      ctx.lineWidth = Math.max(2, r * 0.09); ctx.strokeStyle = '#1a1a1a';
      ctx.beginPath(); ctx.moveTo(-r * 0.5, 0); ctx.lineTo(r * 0.9, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 1.05, 0); ctx.lineTo(r * 0.7, -r * 0.2); ctx.lineTo(r * 0.7, r * 0.2); ctx.closePath(); ctx.fillStyle = '#d6dde6'; ctx.fill(); ctx.stroke();
      break;
    }
    case 'armor': { // a little steel chest plate
      ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.6); ctx.lineTo(-r * 0.3, -r * 0.8); ctx.lineTo(r * 0.3, -r * 0.8); ctx.lineTo(r * 0.7, -r * 0.6); ctx.lineTo(r * 0.55, r * 0.15); ctx.quadraticCurveTo(r * 0.45, r * 0.8, 0, r * 0.95); ctx.quadraticCurveTo(-r * 0.45, r * 0.8, -r * 0.55, r * 0.15); ctx.closePath();
      ctx.fillStyle = '#9fb6d6'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -r * 0.75); ctx.lineTo(0, r * 0.85); ctx.moveTo(-r * 0.45, -r * 0.15); ctx.lineTo(r * 0.45, -r * 0.15); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.strokeStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.14, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      break;
    }
    case 'sword':
      ctx.rotate(-0.7);
      ctx.beginPath(); ctx.moveTo(0, -r * 1.0); ctx.lineTo(r * 0.16, -r * 0.7); ctx.lineTo(r * 0.16, r * 0.3); ctx.lineTo(-r * 0.16, r * 0.3); ctx.lineTo(-r * 0.16, -r * 0.7); ctx.closePath();
      ctx.fillStyle = '#d6dde6'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(0, r * 0.25); ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.strokeStyle = '#1a1a1a';
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(-r * 0.42, r * 0.3, r * 0.84, r * 0.14); ctx.strokeRect(-r * 0.42, r * 0.3, r * 0.84, r * 0.14);
      ctx.fillStyle = '#8b5a2b'; ctx.fillRect(-r * 0.08, r * 0.44, r * 0.16, r * 0.36); ctx.strokeRect(-r * 0.08, r * 0.44, r * 0.16, r * 0.36);
      ctx.beginPath(); ctx.arc(0, r * 0.86, r * 0.12, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      break;
    case 'net':
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = size * 0.12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(r * 0.3, r * 0.3); ctx.lineTo(r * 0.85, r * 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.2, r * 0.62, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.05); ctx.strokeStyle = '#1a1a1a'; ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.2, r * 0.62, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = '#333'; ctx.lineWidth = Math.max(1.5, size * 0.03);
      for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(-r * 0.15 + k * r * 0.22 - r * 0.7, -r * 0.9); ctx.lineTo(-r * 0.15 + k * r * 0.22 + r * 0.7, r * 0.5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-r * 0.15 + k * r * 0.22 + r * 0.7, -r * 0.9); ctx.lineTo(-r * 0.15 + k * r * 0.22 - r * 0.7, r * 0.5); ctx.stroke(); }
      ctx.restore();
      break;
    case 'plant': { // a snapping plant: green stalk, big friendly-looking mouth with teeth
      ctx.strokeStyle = '#2f7d32'; ctx.lineWidth = size * 0.14; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, r * 0.95); ctx.quadraticCurveTo(r * 0.2, r * 0.5, 0, r * 0.15); ctx.stroke();
      ctx.lineWidth = Math.max(2, size * 0.05); ctx.strokeStyle = '#1a1a1a';
      ctx.beginPath(); ctx.ellipse(-r * 0.4, r * 0.65, r * 0.32, r * 0.16, -0.5, 0, Math.PI * 2); ctx.fillStyle = '#4caf50'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.7, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#e53935'; ctx.fill(); ctx.stroke(); // top jaw
      ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.7, 0, Math.PI); ctx.closePath(); ctx.fillStyle = '#8e0000'; ctx.fill(); ctx.stroke(); // inside of the mouth
      ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.7, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#ff6f60'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.55, r * 0.14, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#3b0000'; ctx.lineWidth = Math.max(3, size * 0.07);
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.42, r * 0.1, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.beginPath(); ctx.moveTo(sx * r * 0.5, -r * 0.7); ctx.lineTo(sx * r * 0.08, -r * 0.5); ctx.stroke(); }
      ctx.lineWidth = Math.max(2, size * 0.05); ctx.strokeStyle = '#1a1a1a'; ctx.fillStyle = '#fff';
      for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * r * 0.26 - r * 0.11, -r * 0.15); ctx.lineTo(k * r * 0.26 + r * 0.11, -r * 0.15); ctx.lineTo(k * r * 0.26, r * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      break;
    }
    case 'thief': { // a raccoon: ears, a dark mask, ringed tail
      const bob = Math.sin((opts.t ?? 0) * 7) * r * 0.04;
      ctx.translate(0, bob);
      ctx.beginPath(); ctx.ellipse(-r * 0.75, r * 0.35, r * 0.28, r * 0.5, 0.5, 0, Math.PI * 2); ctx.fillStyle = '#9aa0a6'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#333'; for (const k of [0.1, 0.4]) { ctx.beginPath(); ctx.ellipse(-r * (0.85 - k * 0.2), r * (0.15 + k), r * 0.17, r * 0.06, 0.5, 0, Math.PI * 2); ctx.fill(); }
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * r * 0.45, -r * 0.55, r * 0.22, 0, Math.PI * 2); ctx.fillStyle = '#9aa0a6'; ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2); ctx.fillStyle = '#b8bec4'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, -r * 0.1, r * 0.62, r * 0.24, 0, 0, Math.PI * 2); ctx.fillStyle = '#2b2b33'; ctx.fill();
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.1, r * 0.13, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.beginPath(); ctx.arc(sx * r * 0.28 + sx * 0.02 * r, -r * 0.08, r * 0.06, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.1, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, r * 0.3, r * 0.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.lineWidth = size * 0.04; ctx.stroke();
      break;
    }
    case 'grub': { // a slow purple grub: squishy body, big eyes, smile
      const sq = Math.sin((opts.t ?? 0) * 3) * r * 0.05;
      ctx.beginPath(); ctx.ellipse(0, r * 0.2, r * 0.85, r * 0.55 + sq, 0, 0, Math.PI * 2); ctx.fillStyle = '#9b6bd6'; ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#7a4fb5'; for (const k of [-0.4, 0, 0.4]) { ctx.beginPath(); ctx.arc(r * k, r * 0.2, r * 0.45, 0.25 * Math.PI, 0.75 * Math.PI); ctx.stroke(); }
      ctx.strokeStyle = '#1a1a1a';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.1, r * 0.2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.3, -r * 0.08, r * 0.09, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.3, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * r * 0.2, -r * 0.3); ctx.lineTo(sx * r * 0.35, -r * 0.7); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.35, -r * 0.72, r * 0.08, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke(); }
      break;
    }
    case 'dragon': { // the big red dragon of the Dragon's Hoard: horns, wings, fiery smile
      const fl = Math.sin((opts.t ?? 0) * 4) * r * 0.1;
      ctx.fillStyle = '#b3261e';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * r * 0.4, -r * 0.1); ctx.lineTo(sx * r * 1.15, -r * 0.7 + fl); ctx.lineTo(sx * r * 0.95, r * 0.25); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(0, r * 0.1, r * 0.72, r * 0.7, 0, 0, Math.PI * 2); ctx.fillStyle = '#e0453a'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, r * 0.3, r * 0.4, r * 0.3, 0, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(sx * r * 0.3, -r * 0.55); ctx.lineTo(sx * r * 0.5, -r * 1.0); ctx.lineTo(sx * r * 0.1, -r * 0.62); ctx.closePath(); ctx.fillStyle = '#fff3cf'; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.1, r * 0.17, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.08, r * 0.08, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.3, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      break;
    }
    case 'beast': { // the big wobbly rainbow beast of the Impossible Level
      const w = Math.sin((opts.t ?? 0) * 3) * r * 0.06;
      const cols = ['#ff6ad5', '#fff25a', '#6af0ff'];
      for (let k = 2; k >= 0; k--) { ctx.beginPath(); ctx.ellipse(0, r * 0.15, r * (0.95 - k * 0.2) + w, r * (0.8 - k * 0.17) - w, 0, 0, Math.PI * 2); ctx.fillStyle = cols[k]; ctx.fill(); ctx.stroke(); }
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.1, r * 0.2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.3 + w, -r * 0.08, r * 0.09, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(sx * r * 0.45, -r * 0.5); ctx.lineTo(sx * r * 0.7, -r * 0.95); ctx.lineTo(sx * r * 0.2, -r * 0.6); ctx.closePath(); ctx.fillStyle = '#3a0a5a'; ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, r * 0.25, r * 0.35, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      break;
    }
    case 'golem': { // the crystal golem of the Crystal Mine: a big chunky body of ice-blue crystals
      const gl = Math.sin((opts.t ?? 0) * 3) * r * 0.05;
      ctx.fillStyle = '#7fe0ff';
      for (const [cx2, cy2, hh] of [[-0.62, -0.1, 0.7], [0.62, -0.1, 0.7], [-0.3, -0.5, 0.8], [0.3, -0.5, 0.8]]) { ctx.beginPath(); ctx.moveTo(r * cx2, r * (cy2 - hh) + gl); ctx.lineTo(r * (cx2 + 0.22), r * cy2); ctx.lineTo(r * cx2, r * (cy2 + 0.3)); ctx.lineTo(r * (cx2 - 0.22), r * cy2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-r * 0.7, r * 0.8); ctx.lineTo(-r * 0.85, -r * 0.05); ctx.lineTo(-r * 0.4, -r * 0.55); ctx.lineTo(r * 0.4, -r * 0.55); ctx.lineTo(r * 0.85, -r * 0.05); ctx.lineTo(r * 0.7, r * 0.8); ctx.closePath();
      ctx.fillStyle = '#4ab4e8'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.55); ctx.lineTo(0, r * 0.2); ctx.lineTo(r * 0.4, -r * 0.55); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); ctx.strokeStyle = '#1a1a1a';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.05, r * 0.17, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.28, -r * 0.03, r * 0.08, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.3, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      break;
    }
    case 'worm': { // a fat pink worm with a wriggle
      const w = Math.sin((opts.t ?? 0) * 6) * r * 0.12;
      for (let k = 3; k >= 0; k--) { ctx.beginPath(); ctx.arc(-r * 0.6 + k * r * 0.4, r * 0.35 + (k % 2 ? w : -w), r * 0.3, 0, Math.PI * 2); ctx.fillStyle = k === 3 ? '#ff8fb3' : '#f0658f'; ctx.fill(); ctx.stroke(); }
      for (const sx of [0.18, 0.5]) { ctx.beginPath(); ctx.arc(r * 0.6 + sx * r * 0.2 - r * 0.15, r * 0.3 - w, r * 0.09, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(r * 0.6, r * 0.45 - w, r * 0.12, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      break;
    }
    case 'butterfly': { // a big orange butterfly with spots
      const f = 0.7 + 0.3 * Math.abs(Math.sin((opts.t ?? 0) * 8));
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(sx * r * 0.5, -r * 0.2, r * 0.5 * f, r * 0.55, sx * 0.4, 0, Math.PI * 2); ctx.fillStyle = '#ff9a2e'; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(sx * r * 0.4, r * 0.4, r * 0.35 * f, r * 0.4, -sx * 0.4, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx * r * 0.55, -r * 0.25, r * 0.14, 0, Math.PI * 2); ctx.fillStyle = '#6a2fb5'; ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(0, r * 0.1, r * 0.13, r * 0.55, 0, 0, Math.PI * 2); ctx.fillStyle = '#3a2a1a'; ctx.fill(); ctx.stroke();
      break;
    }
    case 'swiper': { // a teal imp with big grabby hands
      const w = Math.sin((opts.t ?? 0) * 5) * r * 0.08;
      ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.6, 0, Math.PI * 2); ctx.fillStyle = '#26b8a8'; ctx.fill(); ctx.stroke();
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.arc(sx * r * 0.2, -r * 0.55, r * 0.15, 0, Math.PI * 2); ctx.fillStyle = '#26b8a8'; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx * r * 0.78, r * 0.1 + w, r * 0.24, 0, Math.PI * 2); ctx.fillStyle = '#7fe8dc'; ctx.fill(); ctx.stroke();
        for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(sx * r * 0.78 + k * r * 0.1, r * 0.2 + w); ctx.lineTo(sx * r * 0.78 + k * r * 0.1, r * 0.42 + w); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(sx * r * 0.24, -r * 0.05, r * 0.15, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.26, -r * 0.03, r * 0.07, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.25, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
      break;
    }
    case 'guardian': { // a sleepy stone guardian, eyes shut (or half open when it has been hit)
      const hurt = opts.hits ?? 0;
      rr(ctx, -r * 0.8, -r * 0.7, r * 1.6, r * 1.5, r * 0.45); ctx.fillStyle = '#9aa0ad'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5fae4a'; ctx.beginPath(); ctx.arc(-r * 0.5, -r * 0.65, r * 0.2, 0, Math.PI * 2); ctx.arc(-r * 0.2, -r * 0.72, r * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = Math.max(2, size * 0.06);
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        if (hurt) { ctx.arc(sx * r * 0.32, -r * 0.1, r * 0.17, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(sx * r * 0.32, -r * 0.05, r * 0.07, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill(); }
        else { ctx.arc(sx * r * 0.32, -r * 0.1, r * 0.17, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke(); }
      }
      ctx.beginPath(); ctx.arc(0, r * 0.35, r * 0.22, hurt ? 1.1 * Math.PI : 0.15 * Math.PI, hurt ? 1.9 * Math.PI : 0.85 * Math.PI); ctx.stroke();
      break;
    }
    default: break;
  }
  ctx.restore();
}

// Players also have a shape so color is never the only clue.
function drawMarker(ctx, shape, cx, cy, r, color) {
  ctx.save();
  ctx.fillStyle = color; ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(cx, cy, r, 0, Math.PI * 2);
  else if (shape === 'square') ctx.rect(cx - r, cy - r, r * 2, r * 2);
  else if (shape === 'triangle') { ctx.moveTo(cx, cy - r * 1.1); ctx.lineTo(cx + r * 1.1, cy + r * 0.9); ctx.lineTo(cx - r * 1.1, cy + r * 0.9); ctx.closePath(); }
  else { ctx.moveTo(cx, cy - r * 1.2); ctx.lineTo(cx + r * 1.2, cy); ctx.lineTo(cx, cy + r * 1.2); ctx.lineTo(cx - r * 1.2, cy); ctx.closePath(); }
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

// ---------- background ----------
function drawBackground(ctx, biome, t) {
  const b = BIOMES[biome];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, b.bg[0]); g.addColorStop(1, b.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Soft wavy layers of rock and soil, so each biome feels like a place.
  ctx.save();
  ctx.globalAlpha = 0.1; ctx.fillStyle = b.tileEdge;
  for (let k = 0; k < 5; k++) {
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 150 + k * 140 + Math.sin(x * 0.01 + k * 2 + t * 0.15) * 22);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // Gentle floating motes for atmosphere.
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = b.tileEdge;
  for (let i = 0; i < 24; i++) {
    const x = (i * 197 + t * (6 + (i % 5) * 3)) % W;
    const y = (i * 131 + Math.sin(t * 0.5 + i) * 30 + 400) % H;
    ctx.beginPath();
    if (biome === 'lava') ctx.arc(x, H - ((y + t * 20) % H), 3 + (i % 3), 0, Math.PI * 2);
    else if (biome === 'frozen') { ctx.moveTo(x, y - 5); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 4, y); ctx.closePath(); }
    else if (biome === 'crystal' || biome === 'dragon') { ctx.moveTo(x, y - 6); ctx.lineTo(x + 3, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 3, y); ctx.closePath(); }
    else ctx.arc(x, y, 2 + (i % 4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------- board ----------
// Little marks on each undug tile, different in every biome. Same every frame.
function texture(ctx, biome, r, x, y) {
  const hx = (i, m) => ((x * 31 + y * 17 + i * 23 + i * i * 7) % m);
  const hy = (i, m) => ((x * 13 + y * 29 + i * 37 + i * i * 5) % m);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const px = r.x + 18 + hx(i, 64), py = r.y + 18 + hy(i, 64);
    switch (biome) {
      case 'grass': ctx.strokeStyle = i % 2 ? '#8fdc6a' : '#2f7a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, py + 7); ctx.lineTo(px - 2, py - 5); ctx.moveTo(px + 4, py + 7); ctx.lineTo(px + 6, py - 3); ctx.stroke(); break;
      case 'dirt': ctx.fillStyle = i % 2 ? 'rgba(255,225,180,0.35)' : 'rgba(60,30,10,0.35)'; ctx.beginPath(); ctx.ellipse(px, py, 5 + (i % 3), 3 + (i % 2), 0.4, 0, Math.PI * 2); ctx.fill(); break;
      case 'stone': ctx.strokeStyle = 'rgba(30,35,40,0.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 9, py + 5); ctx.lineTo(px + 7, py + 14); ctx.stroke(); break;
      case 'lava': ctx.strokeStyle = 'rgba(255,140,40,0.7)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 8, py + 6); ctx.lineTo(px + 4, py + 15); ctx.stroke(); break;
      case 'mushroom': ctx.fillStyle = i % 2 ? 'rgba(255,200,255,0.45)' : 'rgba(40,10,70,0.35)'; ctx.beginPath(); ctx.arc(px, py, 3 + (i % 3) * 2, 0, Math.PI * 2); ctx.fill(); break;
      case 'lake': ctx.strokeStyle = 'rgba(220,250,255,0.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 7, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); break;
      case 'frozen': ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 9, py - 9); ctx.stroke(); break;
      case 'swamp': ctx.strokeStyle = 'rgba(210,240,120,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, 3 + (i % 3) * 2, 0, Math.PI * 2); ctx.stroke(); break;
      case 'underworld': ctx.fillStyle = 'rgba(255,184,74,0.55)'; ctx.fillRect(px, py, 4, 4); break;
      case 'dragon': ctx.fillStyle = 'rgba(255,210,63,0.5)'; ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill(); break;
      case 'crystal': ctx.fillStyle = 'rgba(200,245,255,0.55)'; ctx.beginPath(); ctx.moveTo(px, py - 6); ctx.lineTo(px + 4, py); ctx.lineTo(px, py + 6); ctx.lineTo(px - 4, py); ctx.closePath(); ctx.fill(); break;
      case 'impossible': ctx.fillStyle = ['#fff25a', '#ff6ad5', '#6af0ff'][i % 3]; ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill(); break;
      default: ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.beginPath(); ctx.arc(px, py, 3 + (i % 2) * 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// The dig in progress: the tile shakes, a hole grows, the shovel jabs, and "?" pulses.
function drawDigAnim(ctx, a, ui, b, r) {
  const p = clamp01((ui.t - a.t0) / a.suspense);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const hole = 12 + p * 34;
  ctx.save();
  ctx.fillStyle = b.dug; ctx.beginPath(); ctx.ellipse(cx, cy + 6, hole, hole * 0.72, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(cx, cy + 10, hole * 0.7, hole * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  if (a.big) { // golden glow leaking out of the hole
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 20 + p * 60);
    g.addColorStop(0, `rgba(255,236,120,${0.25 + 0.5 * p})`); g.addColorStop(1, 'rgba(255,236,120,0)');
    ctx.fillStyle = g; ctx.fillRect(r.x - 20, r.y - 20, r.w + 40, r.h + 40);
  }
  const jab = Math.abs(Math.sin(p * Math.PI * a.jabs));
  drawIcon(ctx, 'shovel', cx + 4, cy - 36 + jab * 30, 62, { angle: 0.35 - jab * 0.35 });
  if (p > 0.45) text(ctx, '?', cx, cy + 8 + Math.sin(ui.t * 14) * 3, { size: 24 + 18 * p, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
  ctx.restore();
}

function drawTile(ctx, s, x, y, ui) {
  const b = BIOMES[s.ladder[s.levelIndex]];
  const r = tileRect(s, x, y);
  const t = s.tiles[y * s.cols + x];
  const pad = 4;
  const k = visibleKind(t);
  const glowMode = s.mod === 'glow';
  ctx.save();
  const anim = ui.anim && ui.anim.x === x && ui.anim.y === y && ui.t < ui.anim.t0 + ui.anim.suspense ? ui.anim : null;
  if (anim) {
    const amp = anim.big ? 3.5 : 2;
    ctx.translate(Math.sin(ui.t * 60) * amp * (0.4 + 0.6 * clamp01((ui.t - anim.t0) / anim.suspense)), Math.cos(ui.t * 47) * amp * 0.6);
  }
  if (t.dug) {
    rr(ctx, r.x + pad, r.y + pad, r.w - pad * 2, r.h - pad * 2, 14);
    ctx.fillStyle = b.dug; ctx.fill();
    // Inner shadow, so a dug square looks like a hole.
    const ig = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    ig.addColorStop(0, 'rgba(0,0,0,0.45)'); ig.addColorStop(0.5, 'rgba(0,0,0,0.05)'); ig.addColorStop(1, 'rgba(255,255,255,0.08)');
    ctx.fillStyle = ig; ctx.fill();
    ctx.globalAlpha = 0.5;
    if (['coin', 'gem', 'detector', 'bomb', 'boots', 'grapple', 'glove', 'sword', 'net', 'bow', 'armor', 'shield', 'key', 'chest'].includes(t.kind)) drawIcon(ctx, t.kind === 'chest' ? 'chest' : t.kind, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.5);
    else { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 6, 0, Math.PI * 2); ctx.fill(); }
  } else {
    rr(ctx, r.x + pad, r.y + pad, r.w - pad * 2, r.h - pad * 2, 14);
    if (glowMode) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill();
      // Faint twinkle so little ones can still find the squares.
      const tw = 0.15 + 0.1 * Math.sin(ui.t * 2 + x * 1.7 + y * 2.3);
      ctx.fillStyle = `rgba(255,242,90,${tw})`;
      ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 7, 0, Math.PI * 2); ctx.fill();
    } else {
      const tg = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
      tg.addColorStop(0, b.tile); tg.addColorStop(1, b.tile);
      ctx.fillStyle = tg; ctx.fill();
      // Light from the top left: bright top edge, dark bottom edge.
      const sh = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
      sh.addColorStop(0, 'rgba(255,255,255,0.22)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = sh; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = b.tileEdge; ctx.stroke();
      texture(ctx, s.ladder[s.levelIndex], r, x, y);
      if (s.ladder[s.levelIndex] === 'ores') {
        const fl = b.fleck;
        for (let i = 0; i < 3; i++) { ctx.fillStyle = fl[(x + y + i) % 3]; ctx.fillRect(r.x + 22 + ((x * 7 + i * 29) % 56), r.y + 22 + ((y * 11 + i * 19) % 56), 7, 7); }
      }
    }
    if (k === 'key' || k === 'chest' || k === 'lockedChest') {
      ctx.save();
      ctx.shadowColor = '#fff6a8'; ctx.shadowBlur = 18 + 6 * Math.sin(ui.t * 4);
      drawIcon(ctx, k, r.x + r.w / 2, r.y + r.h / 2 - 4, r.w * 0.62);
      ctx.restore();
      text(ctx, k === 'key' ? 'KEY' : k === 'lockedChest' ? 'LOCKED' : `${t.digsLeft ?? 1} DIG${t.digsLeft > 1 ? 'S' : ''}`, r.x + r.w / 2, r.y + r.h - 14, { size: 13, color: '#fff', align: 'center', stroke: '#000' });
    }
    if (anim) drawDigAnim(ctx, anim, ui, b, r);
  }
  drawTerrain(ctx, s.terrain ? s.terrain[y * s.cols + x] : null, r, ((s.plantHits || {})[y * s.cols + x]) || 0, ui.t);
  ctx.restore();
}

// Hazards. Every one has its own SHAPE and a word, so it never depends on color alone, and none
// of them move (nothing here flickers, so calm mode needs no special case).
function drawTerrain(ctx, kind, r, plantHit = 0, clock = 0) {
  if (!kind) return;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, u = r.w / 100;
  ctx.save();
  if (kind === 'rock') {
    // A boulder: lumpy grey polygon with a light face and a dark underside.
    const pts = [[-34, 10], [-26, -18], [-6, -32], [18, -28], [34, -6], [30, 22], [6, 32], [-20, 28]];
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(cx + px * u, cy + py * u - 4 * u) : ctx.moveTo(cx + px * u, cy + py * u - 4 * u)));
    ctx.closePath();
    ctx.fillStyle = '#8d93a0'; ctx.fill();
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2b2f3a'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 20 * u, cy - 14 * u); ctx.lineTo(cx - 2 * u, cy - 24 * u); ctx.lineTo(cx + 14 * u, cy - 18 * u); ctx.lineTo(cx - 4 * u, cy - 6 * u); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 4 * u, cy + 4 * u); ctx.lineTo(cx + 14 * u, cy + 20 * u); ctx.lineTo(cx - 6 * u, cy + 24 * u); ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill();
    text(ctx, 'ROCK', cx, r.y + r.h - 12 * u, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
  } else if (kind === 'mud') {
    // A brown puddle with bubbles, along the bottom of the square (contents stay visible above).
    ctx.beginPath(); ctx.ellipse(cx, cy + 20 * u, 40 * u, 20 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(96,60,28,0.85)'; ctx.fill();
    ctx.lineWidth = 3; ctx.setLineDash([2, 5]); ctx.strokeStyle = '#2d1a0b'; ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(190,140,90,0.8)';
    for (const [bx, by, br] of [[-18, 20, 5], [4, 14, 4], [20, 24, 6], [-2, 28, 3]]) { ctx.beginPath(); ctx.arc(cx + bx * u, cy + by * u, br * u, 0, Math.PI * 2); ctx.fill(); }
    text(ctx, 'MUD 2', r.x + 8 * u, r.y + 14 * u, { size: 12, weight: 900, color: '#fff', stroke: '#2d1a0b' });
  } else if (kind === 'plant') {
    // A snapping plant: stands still, mouth open. Step on it and it snaps (you lose the rest of your turn).
    const hit = plantHit;
    const wob = hit ? Math.sin((clock ?? 0) * 14) * 3 * u : 0;
    drawIcon(ctx, 'plant', cx + wob, cy - 6 * u, r.w * 0.72);
    text(ctx, hit ? 'PUNCH 1 MORE!' : 'SNAP!', cx, r.y + r.h - 11 * u, { size: hit ? 11 : 13, weight: 900, color: hit ? '#ffe14a' : '#fff', align: 'center', stroke: '#1b4d1e' });
  } else if (kind === 'trap') {
    // A trap tile: a plank with a hidden-spike look, red and yellow stripes. End your turn on it and you skip your next one.
    rr(ctx, r.x + 12 * u, r.y + 24 * u, r.w - 24 * u, r.h - 48 * u, 8 * u); ctx.fillStyle = '#7a4b1e'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#2b1606'; ctx.stroke();
    ctx.save(); rr(ctx, r.x + 12 * u, r.y + 24 * u, r.w - 24 * u, r.h - 48 * u, 8 * u); ctx.clip();
    for (let k = -4; k < 8; k++) { ctx.beginPath(); ctx.moveTo(r.x + (k * 16) * u, r.y + 24 * u); ctx.lineTo(r.x + (k * 16 + 8) * u, r.y + 24 * u); ctx.lineTo(r.x + (k * 16 + 8 - 28) * u, r.y + r.h - 24 * u); ctx.lineTo(r.x + (k * 16 - 28) * u, r.y + r.h - 24 * u); ctx.closePath(); ctx.fillStyle = '#ffd23f'; ctx.fill(); }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(cx, cy - 20 * u); ctx.lineTo(cx + 9 * u, cy - 2 * u); ctx.lineTo(cx - 9 * u, cy - 2 * u); ctx.closePath(); ctx.fillStyle = '#e53935'; ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '!', cx, cy - 8 * u, { size: 13 * u * 1.1, weight: 900, color: '#fff', align: 'center' });
    text(ctx, 'TRAP', cx, r.y + r.h - 11 * u, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#2b1606' });
  } else if (kind === 'pad') {
    // A teleport pad: glowing cyan rings with a spiral. Its partner is joined to it by a dotted line.
    const spin = (clock ?? 0) * 2;
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(cx, cy + 4 * u, (36 - k * 10) * u, (22 - k * 6) * u, 0, 0, Math.PI * 2); ctx.fillStyle = ['rgba(60,40,140,0.9)', 'rgba(70,200,255,0.9)', 'rgba(220,250,255,0.95)'][k]; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#102a55'; ctx.stroke(); }
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) { const a = spin + (k * Math.PI * 2) / 3; ctx.beginPath(); ctx.ellipse(cx, cy + 4 * u, 24 * u, 14 * u, 0, a, a + 1.1); ctx.stroke(); }
    text(ctx, 'ZAP PAD', cx, r.y + r.h - 11 * u, { size: 12, weight: 900, color: '#fff', align: 'center', stroke: '#102a55' });
  } else if (kind === 'hole') {
    // A sinkhole: dark pit with rings and a no-stopping cross.
    for (let k = 3; k >= 0; k--) {
      ctx.beginPath(); ctx.ellipse(cx, cy, (34 - k * 7) * u, (26 - k * 5.5) * u, 0, 0, Math.PI * 2);
      ctx.fillStyle = ['#7a5a3a', '#4b3622', '#2a1d12', '#0d0907'][3 - k]; ctx.fill();
    }
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffd23f'; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.ellipse(cx, cy, 36 * u, 28 * u, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    text(ctx, 'HOLE', cx, r.y + r.h - 12 * u, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
  }
  ctx.restore();
}

// A dotted line between the two teleport pads, so it is plain which pad leads where.
function drawPadLink(ctx, s, ui) {
  if (!s.terrain) return;
  const pads = [];
  s.terrain.forEach((t, i) => { if (t === 'pad') pads.push({ x: i % s.cols, y: Math.floor(i / s.cols) }); });
  if (pads.length !== 2) return;
  const a = centerOf(s, pads[0].x, pads[0].y), b = centerOf(s, pads[1].x, pads[1].y);
  ctx.save(); ctx.setLineDash([3, 12]); ctx.lineCap = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(120,225,255,0.75)';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
}

// "F" / "A" / "W" / "E" / "G" chips on the things your power-ups can reach right now: use this on that.
function drawToolBadges(ctx, s, ui) {
  const seen = new Set();
  for (const b of toolBadges(s)) {
    const r = tileRect(s, b.x, b.y);
    const k = `${b.x},${b.y}`;
    const n = [...seen].filter((q) => q.startsWith(k)).length;
    seen.add(`${k},${b.key}`);
    const cx = r.x + r.w - 16 - n * 26, cy = r.y + 16;
    const pulse = 1 + 0.08 * Math.sin(ui.t * 7);
    ctx.save();
    ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(cx, cy, 14 * pulse, 0, Math.PI * 2); ctx.fillStyle = '#ffe14a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke();
    ctx.restore();
    text(ctx, b.key, cx, cy + 1, { size: 16, weight: 900, color: '#111', align: 'center' });
  }
}

const centerOf = (s, x, y) => { const r = tileRect(s, x, y); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };

// Where a player's marker is drawn (pixels). While they walk, it slides along the path.
function markerPoint(s, i, ui) {
  const p = s.players[i].pos;
  const w = ui.walk;
  if (w && w.player === i) {
    const q = (ui.t - w.t0) / w.dur;
    if (q < 1) {
      const pts = w.points.map((pt) => centerOf(s, pt.x, pt.y));
      const n = pts.length - 1, f = clamp01(q) * n, k = Math.min(n - 1, Math.floor(f)), u = f - k;
      return { x: pts[k].x + (pts[k + 1].x - pts[k].x) * u, y: pts[k].y + (pts[k + 1].y - pts[k].y) * u - Math.abs(Math.sin(f * Math.PI)) * 10 };
    }
  }
  return centerOf(s, p.x, p.y);
}

function arrowAt(ctx, cx, cy, dx, dy, size, fill) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(Math.atan2(dy, dx));
  ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(-size * 0.7, -size * 0.85); ctx.lineTo(-size * 0.25, 0); ctx.lineTo(-size * 0.7, size * 0.85); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#111'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}

// Teaching overlays, like a chess board that shows where a piece may go: lit squares you can
// reach (with their step cost), dimmed squares you cannot, the key holder's steal zone, and a
// footstep path when the mouse is over a lit square.
function drawGuides(ctx, s, ui) {
  const T = tileSize(s);
  const me = s.active;
  const col = PLAYER_COLORS[me];
  const here = s.players[me].pos;
  const g = guides(s, !!ui.boots);
  const aim = ui.aim === 'grapple' && s.players[me].inv.grapple > 0;

  // The key holder's steal zone (everyone sees it, so the holder knows when to run).
  if (s.holder !== null) {
    const h = s.players[s.holder].pos;
    const safe = s.protect > 0;
    for (let y = Math.max(0, h.y - RULES.stealRange); y <= Math.min(s.rows - 1, h.y + RULES.stealRange); y++) {
      for (let x = Math.max(0, h.x - RULES.stealRange); x <= Math.min(s.cols - 1, h.x + RULES.stealRange); x++) {
        const r = tileRect(s, x, y);
        rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14);
        ctx.fillStyle = safe ? 'rgba(80,160,255,0.2)' : 'rgba(255,50,50,0.22)'; ctx.fill();
        ctx.save(); ctx.setLineDash([6, 6]); ctx.lineWidth = 3; ctx.strokeStyle = safe ? '#7fc0ff' : '#ff6a5a'; ctx.stroke(); ctx.restore();
      }
    }
  }

  if (aim) {
    const pull = new Set(g.hook.pulls.map((q) => q.y * s.cols + q.x));
    const grab = new Set(g.hook.grab.map((q) => q.y * s.cols + q.x));
    for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
      const i = y * s.cols + x, r = tileRect(s, x, y);
      rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14);
      if (grab.has(i)) {
        ctx.fillStyle = 'rgba(255,60,60,0.45)'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#ff3b30'; ctx.stroke();
        text(ctx, 'GRAB KEY!', r.x + r.w / 2, r.y + r.h - 12, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
      } else if (pull.has(i)) {
        ctx.fillStyle = 'rgba(255,159,28,0.35)'; ctx.fill();
        ctx.save(); ctx.setLineDash([8, 6]); ctx.lineWidth = 4; ctx.strokeStyle = '#ff9f1c'; ctx.stroke(); ctx.restore();
      } else if (!(x === here.x && y === here.y)) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill(); }
    }
    const hv = ui.hoverTile;
    if (hv && (pull.has(hv.y * s.cols + hv.x) || grab.has(hv.y * s.cols + hv.x))) {
      const a = centerOf(s, here.x, here.y), b = centerOf(s, hv.x, hv.y);
      ctx.save(); ctx.strokeStyle = '#c8a05a'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
      drawIcon(ctx, 'grapple', b.x, b.y, T * 0.6);
    }
    return;
  }

  // A snapping plant is not lit up (you can still step on it, but the board does not invite you to).
  const lit = g.reach.filter((q) => !s.terrain || s.terrain[q.y * s.cols + q.x] !== 'plant');
  const reach = new Map(lit.map((q) => [q.y * s.cols + q.x, q.cost]));
  const bootsOnly = new Set(g.reach.filter((q) => q.boots).map((q) => q.y * s.cols + q.x));
  const stealSet = new Set(g.steals.map((q) => q.y * s.cols + q.x));
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    const i = y * s.cols + x, r = tileRect(s, x, y);
    const cost = reach.get(i);
    rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14);
    if (cost === undefined) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill(); continue; }
    if (cost === 0) continue;
    const bo = bootsOnly.has(i);
    ctx.fillStyle = bo ? 'rgba(255,159,28,0.38)' : 'rgba(255,255,255,0.2)'; ctx.fill();
    ctx.save(); ctx.setLineDash(bo ? [3, 5] : [8, 6]); ctx.lineWidth = 3; ctx.strokeStyle = bo ? '#ff9f1c' : col; ctx.stroke(); ctx.restore();
    // Step cost badge (shape and number, not just color).
    ctx.beginPath(); ctx.arc(r.x + 17, r.y + 17, 12, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke();
    text(ctx, String(cost), r.x + 17, r.y + 18, { size: 15, weight: 900, color: '#111', align: 'center' });
    if (stealSet.has(i)) {
      rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14); ctx.lineWidth = 5; ctx.strokeStyle = '#ff3b30'; ctx.stroke();
      text(ctx, 'STEAL!', r.x + r.w / 2, r.y + r.h - 14, { size: 14, weight: 900, color: '#fff', align: 'center', stroke: '#b00' });
    }
  }
  if (stealSet.has(here.y * s.cols + here.x) || g.steals.some((q) => q.x === here.x && q.y === here.y)) {
    const r = tileRect(s, here.x, here.y);
    text(ctx, 'STEAL!', r.x + r.w / 2, r.y + r.h - 14, { size: 14, weight: 900, color: '#fff', align: 'center', stroke: '#b00' });
  }

  // Path preview: arrows from you to the square under the mouse.
  const hv = ui.hoverTile;
  if (hv && reach.get(hv.y * s.cols + hv.x) > 0) {
    const path = routePath(s, here, hv.x, hv.y, s.steps + (ui.boots ? RULES.bootsBonus : 0));
    let prev = here;
    path.forEach((q, k) => {
      const c = centerOf(s, q.x, q.y);
      const last = k === path.length - 1;
      arrowAt(ctx, c.x, c.y, q.x - prev.x, q.y - prev.y, last ? T * 0.2 : T * 0.15, last ? '#ffe14a' : '#fff');
      prev = q;
    });
    const r = tileRect(s, hv.x, hv.y), n = reach.get(hv.y * s.cols + hv.x);
    text(ctx, `${n} step${n === 1 ? '' : 's'}`, r.x + r.w / 2, r.y + r.h - 12, { size: 13, weight: 800, color: '#fff', align: 'center', stroke: '#000' });
  }
}

// The key thief, roaming monsters and the chest guardian. Everything they will do next round is drawn as an
// arrow, so nothing is a surprise.
function drawCritters(ctx, s, ui) {
  if (!s.cfg.critters) return;
  const T = tileSize(s);
  const tag = (r, str, color = '#fff') => {
    ctx.font = `900 12px ${FONT}`;
    const w = ctx.measureText(str).width + 12;
    rr(ctx, r.x + r.w / 2 - w / 2, r.y + r.h - 22, w, 17, 8); ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fill();
    text(ctx, str, r.x + r.w / 2, r.y + r.h - 13, { size: 12, weight: 900, color, align: 'center' });
  };
  const telegraph = (from, to, color, str) => {
    const a = centerOf(s, from.x, from.y), b = centerOf(s, to.x, to.y);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    ctx.save();
    ctx.setLineDash([10, 8]); ctx.lineWidth = 5; ctx.strokeStyle = color; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x + (dx / len) * T * 0.3, a.y + (dy / len) * T * 0.3); ctx.lineTo(b.x - (dx / len) * T * 0.3, b.y - (dy / len) * T * 0.3); ctx.stroke();
    ctx.setLineDash([]);
    arrowAt(ctx, b.x - (dx / len) * T * 0.22, b.y - (dy / len) * T * 0.22, dx, dy, T * 0.16, color);
    const r = tileRect(s, to.x, to.y);
    ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(ui.t * 6);
    rr(ctx, r.x + 5, r.y + 5, r.w - 10, r.h - 10, 14); ctx.stroke();
    ctx.restore();
    void str;
  };
  if (s.guardian && guardianActive(s)) {
    const r = tileRect(s, s.guardian.x, s.guardian.y);
    drawIcon(ctx, 'guardian', r.x + r.w / 2, r.y + r.h / 2 - 6, T * 0.58, { hits: s.guardian.hits });
    tag(r, s.guardian.hits ? 'OUCH! 1 more' : 'GUARDIAN zZ', '#ffe14a');
  }
  for (const b of s.biteSpots || []) { // where a plant will bite when the round ends
    if (terrainAt(s, b.plant.x, b.plant.y) !== 'plant') continue;
    const r = tileRect(s, b.x, b.y);
    const pulse = 0.5 + 0.5 * Math.sin((ui.t ?? 0) * 6);
    rr(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 12); ctx.fillStyle = `rgba(229,57,53,${0.22 + 0.18 * pulse})`; ctx.fill(); ctx.lineWidth = 4; ctx.setLineDash([8, 6]); ctx.strokeStyle = '#e53935'; ctx.stroke(); ctx.setLineDash([]);
    text(ctx, 'BITE!', r.x + r.w / 2, r.y + 16, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#7a0000' });
  }
  for (const m of s.monsters) {
    const r = tileRect(s, m.x, m.y);
    if (m.plan) telegraph(m, m.plan, '#c58bff', 'NEXT');
    drawIcon(ctx, m.kind, r.x + r.w / 2, r.y + r.h / 2 - 6, T * 0.62, { t: ui.t });
    tag(r, isNapping(s) ? 'zZ NAPPING' : m.stun > 0 ? 'zZ DIZZY' : m.slow > 0 ? 'NETTED' : m.kind === 'grub' ? 'GRUB' : m.kind === 'worm' ? 'WORM' : m.kind === 'butterfly' ? 'BUTTERFLY' : m.kind === 'dragon' ? 'DRAGON' : m.kind === 'beast' ? 'BIG BEAST' : m.kind === 'golem' ? 'CRYSTAL GOLEM' : 'SWIPER', '#e3c8ff');
  }
  const th = s.thief;
  if (th) {
    const r = tileRect(s, th.x, th.y);
    if (th.plan) telegraph(th, th.plan, '#ff4d3a', 'NEXT');
    drawIcon(ctx, 'thief', r.x + r.w / 2, r.y + r.h / 2 - 6, T * 0.62, { t: ui.t });
    if (th.carrying) { drawIcon(ctx, 'key', r.x + r.w - 22, r.y + 24, 30); }
    tag(r, th.stun > 0 ? 'zZ DIZZY' : th.carrying ? 'GOT THE KEY!' : th.slow > 0 ? 'NETTED' : 'KEY THIEF', '#ff9a8a');
  }
  // While aiming the sword, ring everything it can hit.
  if (ui.aim === 'bow') {
    // Like the hook: every line the arrow can fly along is lit up, and the thing it would hit is ringed.
    for (const lane of bowLanes(s)) {
      lane.squares.forEach((q) => {
        const r = tileRect(s, q.x, q.y);
        rr(ctx, r.x + 8, r.y + 8, r.w - 16, r.h - 16, 12); ctx.fillStyle = lane.hit ? 'rgba(255,225,74,0.28)' : 'rgba(255,255,255,0.12)'; ctx.fill();
        ctx.save(); ctx.setLineDash([6, 6]); ctx.lineWidth = 3; ctx.strokeStyle = lane.hit ? '#ffe14a' : 'rgba(255,255,255,0.55)'; ctx.stroke(); ctx.restore();
      });
    }
    const hv = ui.hoverTile;
    const here = s.players[s.active].pos;
    for (const g of toolTargets(s, 'bow')) {
      const r = tileRect(s, g.x, g.y);
      rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14); ctx.fillStyle = 'rgba(255,60,60,0.3)'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#ff3b30'; ctx.stroke();
      text(ctx, 'SHOOT!', r.x + r.w / 2, r.y + 14, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
      if (hv && hv.x === g.x && hv.y === g.y) {
        const a = centerOf(s, here.x, here.y), b = centerOf(s, g.x, g.y);
        ctx.save(); ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
        drawIcon(ctx, 'bow', a.x, a.y, T * 0.6);
      }
    }
  } else if (ui.aim === 'sword' || ui.aim === 'net') {
    for (const g of toolTargets(s, ui.aim)) {
      const r = tileRect(s, g.x, g.y);
      rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14); ctx.fillStyle = 'rgba(255,60,60,0.3)'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#ff3b30'; ctx.stroke();
    }
  }
}

// Friendly critters (butterflies, worms, bats...) wander round the edge of the board. They are only for show.
const AMBIENT_HUES = { butterfly: ['#ff8fd1', '#ffd23f', '#7fd0ff', '#fff'], worm: ['#e8a0a0', '#c9b27a', '#a0d890', '#d9a0e8'], beetle: ['#5a8f3a', '#2a6fa8', '#8f3a3a', '#6a5acd'],
  bat: ['#6b4c8a', '#4c6b8a', '#8a4c6b', '#4c8a6b'], firefly: ['#fff6a8', '#a8ffd0', '#ffb8f0', '#a8d8ff'], fish: ['#ff9f5a', '#5ad0ff', '#ffe14a', '#a0ff8a'] };
function drawAmbientCritter(ctx, c, p, size) {
  const col = AMBIENT_HUES[c.kind][c.hue];
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(p.angle);
  ctx.lineWidth = Math.max(1.5, size * 0.07); ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.fillStyle = col; ctx.lineJoin = 'round';
  const u = size / 2;
  if (c.kind === 'butterfly' || c.kind === 'bat') {
    const flap = 0.35 + 0.65 * Math.abs(p.flap);
    for (const sy of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-u * 0.1, sy * u * 0.7 * flap, u * 0.55, u * 0.8 * flap, sy * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(0, 0, u * 0.7, u * 0.18, 0, 0, Math.PI * 2); ctx.fillStyle = c.kind === 'bat' ? '#3a2a4a' : '#4a2a1a'; ctx.fill(); ctx.stroke();
  } else if (c.kind === 'worm') {
    for (let k = 4; k >= 0; k--) { ctx.beginPath(); ctx.arc(-k * u * 0.5, Math.sin(p.flap * 2 + k) * u * 0.18, u * (k === 0 ? 0.36 : 0.3), 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(u * 0.1, -u * 0.1, u * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (c.kind === 'beetle') {
    ctx.beginPath(); ctx.ellipse(0, 0, u * 0.7, u * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-u * 0.7, 0); ctx.lineTo(u * 0.7, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(u * 0.75, 0, u * 0.25, 0, Math.PI * 2); ctx.fillStyle = '#222'; ctx.fill();
    for (const k of [-0.4, 0, 0.4]) { ctx.beginPath(); ctx.moveTo(k * u, -u * 0.45); ctx.lineTo(k * u + u * 0.15 * p.flap, -u * 0.8); ctx.moveTo(k * u, u * 0.45); ctx.lineTo(k * u - u * 0.15 * p.flap, u * 0.8); ctx.stroke(); }
  } else if (c.kind === 'firefly') {
    ctx.shadowColor = col; ctx.shadowBlur = 14 + 8 * p.flap;
    ctx.beginPath(); ctx.arc(0, 0, u * 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(0, 0, u * 0.35, 0, Math.PI * 2); ctx.stroke();
  } else if (c.kind === 'fish') {
    ctx.beginPath(); ctx.ellipse(0, 0, u * 0.7, u * 0.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-u * 0.6, 0); ctx.lineTo(-u * 1.1, -u * 0.4 * (1 + 0.4 * p.flap)); ctx.lineTo(-u * 1.1, u * 0.4 * (1 + 0.4 * p.flap)); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(u * 0.4, -u * 0.1, u * 0.07, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawAmbient(ctx, s, ui) {
  if (!s.cfg.friendly) return;
  const T = tileSize(s);
  const a = tileRect(s, 0, 0), b = tileRect(s, s.cols - 1, s.rows - 1);
  const box = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x) + T, y1: Math.max(a.y, b.y) + T };
  const t = ui.calm ? 0 : ui.t;
  for (const c of ambientCritters(s.seed, s.levelIndex, s.ladder[s.levelIndex])) if (!(s.cfg.critters && (c.kind === 'worm' || c.kind === 'butterfly'))) drawAmbientCritter(ctx, c, ambientPos(c, t, box), 30);
}

function drawBoard(ctx, s, ui) {
  const T = tileSize(s);
  const top = boardTop(s);
  const first = tileRect(s, 0, 0), last = tileRect(s, s.cols - 1, s.rows - 1);
  const x0 = Math.min(first.x, last.x), x1 = Math.max(first.x, last.x) + T;
  rr(ctx, x0 - 10, top - 10, x1 - x0 + 20, s.rows * T + 20, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; rr(ctx, x0 - 14, top - 14, x1 - x0 + 28, s.rows * T + 28, 26); ctx.stroke();
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) drawTile(ctx, s, x, y, ui);

  drawPadLink(ctx, s, ui);
  if (s.phase === 'playing' && !ui.anim) drawGuides(ctx, s, ui);
  drawCritters(ctx, s, ui);
  if (s.phase === 'playing' && !ui.anim && !ui.aim) drawToolBadges(ctx, s, ui);

  // Player markers: avatar plus a shape (so color is never the only clue).
  s.players.forEach((p, i) => {
    const m = markerPoint(s, i, ui);
    const rad = T * 0.17;
    drawAvatar(ctx, p.avatar, m.x - 2, m.y - 6, rad);
    drawMarker(ctx, PLAYER_SHAPES[i], m.x + rad * 0.95, m.y + rad * 0.9, rad * 0.42, PLAYER_COLORS[i]);
    if (s.holder === i) {
      const r = tileRect(s, p.pos.x, p.pos.y);
      drawIcon(ctx, 'key', r.x + 20, r.y + 20, 28);
      if (s.protect > 0) drawIcon(ctx, 'shield', r.x + r.w - 20, r.y + 20, 26);
    }
    // Armor and a shield show on the board too, so everybody can see who is protected.
    if (s.cfg.critters && p.pos) {
      const r = tileRect(s, p.pos.x, p.pos.y);
      const worn = ['armor', 'shield'].filter((k) => p.inv[k] > 0);
      worn.forEach((k, n) => { drawIcon(ctx, k, r.x + 18 + n * 24, r.y + r.h - 18, 24); });
    }
  });

  // A key that a push knocked loose: it bobs on its square until somebody walks onto it.
  if (s.looseKey) {
    const r = tileRect(s, s.looseKey.x, s.looseKey.y);
    ctx.save(); ctx.shadowColor = '#fff6a8'; ctx.shadowBlur = 18 + 8 * Math.sin(ui.t * 6);
    drawIcon(ctx, 'key', r.x + r.w / 2, r.y + r.h / 2 - 4 + Math.sin(ui.t * 5) * 4, T * 0.55);
    ctx.restore();
    text(ctx, 'LOOSE KEY!', r.x + r.w / 2, r.y + r.h - 12, { size: 13, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
  }
  // Dizzy players (pushed or bombed) cannot walk on their next turn: stars circle over their head.
  s.players.forEach((p, i) => {
    if ((!p.stunned && !p.skip) || !p.pos) return;
    const r = tileRect(s, p.pos.x, p.pos.y);
    const m = markerPoint(s, i, ui);
    const hx = m.x - 2, hy = m.y - 6 - T * 0.17 - 8; // just above the avatar's head
    ctx.save();
    for (let k = 0; k < 3; k++) {
      const a = ui.t * 4 + (k * Math.PI * 2) / 3;
      const sx = hx + Math.cos(a) * T * 0.2, sy = hy + Math.sin(a) * T * 0.06;
      text(ctx, '\u2605', sx, sy, { size: 18, weight: 900, color: '#ffe14a', align: 'center', stroke: '#000' });
    }
    const bob = Math.sin(ui.t * 5) * 3;
    text(ctx, 'zZ', hx + T * 0.28, hy - 14 + bob, { size: 17, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
    ctx.restore();
    text(ctx, p.skip ? 'SKIPS A TURN' : 'NO WALKING', r.x + r.w / 2, r.y + r.h - 12, { size: 13, weight: 900, color: '#ffe14a', align: 'center', stroke: '#000' });
  });
  // Aiming the glove: ring every player in reach.
  if (ui.aim === 'glove' && s.phase === 'playing') {
    for (const g of gloveTargets(s)) {
      const r = tileRect(s, g.x, g.y);
      rr(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14); ctx.fillStyle = 'rgba(255,60,60,0.35)'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#ff3b30'; ctx.stroke();
      text(ctx, g.kind === 'plant' ? 'PUNCH PLANT!' : 'PUSH!', r.x + r.w / 2, r.y + r.h - 12, { size: 14, weight: 900, color: '#fff', align: 'center', stroke: '#000' });
    }
  }

  // Dim level: only a circle around the active player is lit.
  const f = focus(s);
  if (s.mod === 'dim') {
    const c = tileRect(s, f.x, f.y);
    const cx = c.x + T / 2, cy = c.y + T / 2;
    ctx.save();
    rr(ctx, x0 - 10, top - 10, x1 - x0 + 20, s.rows * T + 20, 22); ctx.clip();
    const g = ctx.createRadialGradient(cx, cy, T * 0.6, cx, cy, T * 2.6);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.88)');
    ctx.fillStyle = g; ctx.fillRect(x0 - 10, top - 10, x1 - x0 + 20, s.rows * T + 20);
    ctx.restore();
  }
  if (s.mod === 'glow') {
    const c = tileRect(s, f.x, f.y);
    const g = ctx.createRadialGradient(c.x + T / 2, c.y + T / 2, 10, c.x + T / 2, c.y + T / 2, T * 1.6);
    g.addColorStop(0, 'rgba(255,242,90,0.35)'); g.addColorStop(1, 'rgba(255,242,90,0)');
    ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, s.rows * T);
  }

  // Whose turn: a bright border on the active player's square, with a bobbing shovel.
  if (s.phase === 'playing') {
    const m = markerPoint(s, s.active, ui);
    const c = { x: m.x - T / 2, y: m.y - T / 2 };
    const bob = Math.sin(ui.t * 6) * 3;
    const standing = tileRect(s, s.players[s.active].pos.x, s.players[s.active].pos.y);
    ctx.save();
    ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; rr(ctx, standing.x + 2, standing.y + 2, standing.w - 4, standing.h - 4, 16); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = PLAYER_COLORS[s.active]; rr(ctx, standing.x + 2, standing.y + 2, standing.w - 4, standing.h - 4, 16); ctx.stroke();
    drawIcon(ctx, 'shovel', standing.x + standing.w - 22, standing.y + 26 + bob, T * 0.42, { angle: 0.6 });
    ctx.restore();
    void c;
    if (s.hint) {
      const hc = tileRect(s, s.hint.x, s.hint.y);
      const col = s.hint.level === 'hot' ? '#ff4d3a' : s.hint.level === 'warm' ? '#ff9f1c' : '#4db8ff';
      rr(ctx, hc.x + 14, hc.y + hc.h - 36, hc.w - 28, 26, 13); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke();
      text(ctx, s.hint.level.toUpperCase() + (s.hint.level === 'hot' ? '!' : ''), hc.x + hc.w / 2, hc.y + hc.h - 23, { size: 17, color: '#111', align: 'center' });
    }
  }
}

// ---------- panels ----------
function drawCard(ctx, s, i, x, y, w, h, ui) {
  const p = s.players[i];
  const active = s.phase === 'playing' && s.active === i;
  ctx.save();
  if (active) { ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 14 + 6 * Math.sin(ui.t * 5); }
  rr(ctx, x, y, w, h, 18);
  const cg = ctx.createLinearGradient(x, y, x, y + h);
  cg.addColorStop(0, 'rgba(34,34,58,0.92)'); cg.addColorStop(1, 'rgba(12,12,22,0.92)');
  ctx.fillStyle = cg; ctx.fill();
  ctx.restore();
  ctx.save(); rr(ctx, x, y, w, h, 18); ctx.clip();
  ctx.fillStyle = PLAYER_COLORS[i]; ctx.fillRect(x, y, 8, h); // player color stripe
  ctx.restore();
  rr(ctx, x, y, w, h, 18);
  ctx.lineWidth = active ? 7 : 3; ctx.strokeStyle = active ? '#ffe14a' : 'rgba(255,255,255,0.5)'; ctx.stroke();
  drawAvatar(ctx, p.avatar, x + 46, y + 52, 32);
  drawMarker(ctx, PLAYER_SHAPES[i], x + 82, y + 82, 8, PLAYER_COLORS[i]);
  text(ctx, fit(ctx, p.name, 140, 24), x + 92, y + 28, { size: 24, color: '#fff' });
  const place = placeOf(s, i);
  const tied = s.players.filter((q, j) => j !== i && placeOf(s, j) === place).length > 0;
  text(ctx, ordinal(place) + (tied ? ' (tie)' : ''), x + w - 14, y + 28, { size: 26, color: place === 1 ? '#ffd23f' : '#fff', align: 'right' });
  drawIcon(ctx, 'coin', x + 112, y + 62, 34);
  const shown = ui.money ? ui.money[i] ?? p.money : p.money;
  const pop = ui.moneyPop && ui.moneyPop[i] !== undefined ? clamp01(1 - (ui.t - ui.moneyPop[i]) / 0.5) : 0;
  text(ctx, String(shown), x + 136, y + 62, { size: 30 + 8 * pop, color: pop > 0 ? '#fff6b0' : '#ffd23f' });
  ctx.font = `700 30px ${FONT}`;
  const numW = ctx.measureText(String(shown)).width;
  text(ctx, 'coins', x + 142 + numW, y + 66, { size: 16, weight: 600, color: '#ddd' });
  if (active) text(ctx, 'YOUR TURN', x + 100, y + 82, { size: 15, color: '#ffe14a' });
  // Power-up slots: icon, count, name and the key to press. They glow when you can use them.
  const order = itemOrder(s);
  order.forEach((kind, j) => {
    const sr = itemRect(i, j, order.length);
    const slim = order.length > 5;
    const own = p.inv[kind] > 0;
    const usable = active && itemUsable(s, kind);
    ctx.save();
    if (usable) { ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 8 + 8 * Math.sin(ui.t * 6); }
    rr(ctx, sr.x, sr.y, sr.w, sr.h, 10);
    ctx.fillStyle = usable ? (ui.hover && ui.hover.item === kind && ui.hover.player === i ? 'rgba(255,225,74,0.5)' : 'rgba(255,225,74,0.28)') : own ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)'; ctx.fill();
    ctx.lineWidth = usable ? 3 : 2; ctx.strokeStyle = usable ? '#ffe14a' : 'rgba(255,255,255,0.35)'; ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = own ? 1 : 0.35;
    if (slim) {
      drawIcon(ctx, kind, sr.x + 14, sr.y + 14, 20);
      text(ctx, `x${p.inv[kind]}`, sr.x + 27, sr.y + 14, { size: 14, color: '#fff' });
      const key = kind === 'boots' && active && ui.boots ? 'ON' : ITEM_INFO[kind].key.toUpperCase();
      if (key) {
        rr(ctx, sr.x + sr.w - (key.length > 1 ? 24 : 18), sr.y + 6, key.length > 1 ? 21 : 15, 16, 4); ctx.fillStyle = own ? '#fff' : '#889'; ctx.fill();
        text(ctx, key, sr.x + sr.w - (key.length > 1 ? 13.5 : 10.5), sr.y + 14, { size: key.length > 1 ? 10 : 11, weight: 900, color: '#111', align: 'center' });
      }
      ctx.globalAlpha = 1;
      return;
    }
    drawIcon(ctx, kind, sr.x + 18, sr.y + 17, 26);
    text(ctx, `x${p.inv[kind]}`, sr.x + 36, sr.y + 17, { size: 17, color: '#fff' });
    text(ctx, kind === 'boots' && active && ui.boots ? 'Boots ON' : ITEM_INFO[kind].label, sr.x + 5, sr.y + 36, { size: 10, weight: 700, color: '#fff' });
    // Key chip: the letter to press.
    rr(ctx, sr.x + sr.w - 21, sr.y + sr.h - 19, 16, 15, 4); ctx.fillStyle = own ? '#fff' : '#889'; ctx.fill();
    text(ctx, ITEM_INFO[kind].key.toUpperCase(), sr.x + sr.w - 13, sr.y + sr.h - 11, { size: 11, weight: 900, color: '#111', align: 'center' });
    ctx.globalAlpha = 1;
  });
  if (s.holder === i && s.phase === 'playing') {
    rr(ctx, x + w - 122, y + 67, 110, 19, 8); ctx.fillStyle = 'rgba(255,210,63,0.25)'; ctx.fill();
    drawIcon(ctx, 'key', x + w - 108, y + 76.5, 16);
    text(ctx, 'HAS KEY', x + w - 96, y + 76.5, { size: 12, color: '#ffd23f' });
    if (s.protect > 0) drawIcon(ctx, 'shield', x + w - 24, y + 76.5, 16);
  }
}

function drawStandings(ctx, s, ui) {
  const st = standings(s);
  const y = 650, h = 58, x = 340, w = W - x - 20;
  rr(ctx, x, y, w, h, 14); ctx.fillStyle = 'rgba(15,15,25,0.86)'; ctx.fill();
  text(ctx, 'STANDINGS', x + 14, y + h / 2, { size: 14, color: '#aab' });
  const cw = (w - 130) / st.length;
  st.forEach((r, k) => {
    const cx = x + 120 + k * cw;
    const p = s.players[r.index];
    const tied = st.filter((q) => q.place === r.place).length > 1;
    text(ctx, ordinal(r.place) + (tied ? '*' : ''), cx, y + h / 2, { size: 22, color: r.place === 1 ? '#ffd23f' : '#fff' });
    drawAvatar(ctx, p.avatar, cx + 62, y + h / 2, 17);
    text(ctx, fit(ctx, p.name, cw - 150, 18), cx + 86, y + h / 2, { size: 18, color: '#fff' });
    text(ctx, String(r.money), cx + cw - 22, y + h / 2, { size: 22, color: '#ffd23f', align: 'right' });
  });
  void ui;
}

function drawStatus(ctx, s, ui) {
  const b = BIOMES[s.ladder[s.levelIndex]];
  rr(ctx, 340, 10, W - 360, 44, 14); ctx.fillStyle = 'rgba(15,15,25,0.86)'; ctx.fill();
  text(ctx, `Level ${s.levelIndex + 1} of ${s.cfg.levels}: ${b.name}`, 358, 33, { size: 22, color: '#fff' });
  text(ctx, `Turn ${s.turn}`, 790, 33, { size: 20, color: '#cde' });
  text(ctx, `Seed ${s.seed}`, W - 36, 33, { size: 14, weight: 500, color: '#99a', align: 'right' });
  if (s.mod) {
    const msg = { flip: 'Backwards! Left and right swap.', dim: 'Lights out! Follow your shovel.', glow: 'Glow level! Find the twinkles.' }[s.mod];
    text(ctx, msg, W - 130, 33, { size: 17, color: '#ffd0ff', align: 'right' });
  }
  if (ui.toast && ui.t < ui.toast.until && s.phase === 'playing') {
    const str = fit(ctx, ui.toast.text, 470, 21);
    ctx.font = `700 21px ${FONT}`;
    const tw = Math.min(480, ctx.measureText(str).width + 36);
    rr(ctx, W - 20 - tw, 66, tw, 40, 20); ctx.fillStyle = 'rgba(15,15,25,0.9)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffe14a'; ctx.stroke();
    text(ctx, str, W - 20 - tw / 2, 86, { size: 21, color: '#ffe14a', align: 'center' });
  }
}

// When the turn passes to somebody else (after a dig, a steal, a push, a skip...) the whole screen says so:
// a colour glow round the edge, and a big banner over the board naming who is done and who is up.
function drawBanner(ctx, s, ui) {
  if (!ui.banner || ui.t > ui.banner.until || s.phase !== 'playing') return;
  const left = ui.banner.until - ui.t;
  const total = ui.banner.until - (ui.banner.t0 ?? ui.banner.until - 2.6);
  const slide = Math.min(1, (total - left) * 6, left * 6);
  const p = s.players[ui.banner.player];
  const color = PLAYER_COLORS[ui.banner.player];
  const prev = ui.banner.prev !== undefined && ui.banner.prev !== ui.banner.player ? s.players[ui.banner.prev] : null;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, slide)) * 0.9;
  ctx.lineWidth = 18; ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 30;
  ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.restore();
  // A slim strip along the very top, over the level bar (never over the squares you want to move to).
  const w = 560, h = prev ? 76 : 50;
  const x = 340 + (W - 340 - w) / 2, y = 6 - (1 - slide) * 60;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, slide));
  rr(ctx, x, y + 5, w, h, 24); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  rr(ctx, x, y, w, h, 24); ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#111'; ctx.stroke();
  const cy = prev ? y + 50 : y + h / 2;
  drawAvatar(ctx, p.avatar, x + 36, cy, 20);
  if (prev) text(ctx, fit(ctx, `${prev.name}'s turn is over`, w - 40, 15, 700), x + w / 2, y + 16, { size: 15, weight: 700, color: '#111', align: 'center' });
  text(ctx, fit(ctx, `NOW: ${p.name}'s turn!`, w - 90, 28, 900), x + 70, cy + 1, { size: 28, weight: 900, color: '#111' });
  ctx.restore();
}

const TONES = { gold: ['#ffd23f', '#6b4a00'], cyan: ['#42e8ff', '#04465a'], plain: ['#d9c08a', '#4a3a1a'], orange: ['#ff9f1c', '#5a2a00'], purple: ['#c58bff', '#2a1050'] };

// "You found ...!" ribbon across the middle of the board, plus a big icon popping up from the hole.
function drawFound(ctx, s, ui) {
  const f = ui.found;
  if (!f || ui.t > f.until) return;
  const age = ui.t - f.t0, left = f.until - ui.t;
  const slide = easeOutBack(age / 0.35), fade = clamp01(left / 0.3);
  const [main, dark] = TONES[f.msg.tone] ?? TONES.gold;
  // Keep the ribbon off the hole that was just dug: use the row far from it.
  const T = tileSize(s);
  const cy = boardTop(s) + (f.y < s.rows / 2 ? s.rows - 1.5 : 1.5) * T, w = 640, h = 112;
  const first = tileRect(s, 0, 0), last = tileRect(s, s.cols - 1, 0);
  const cx = (Math.min(first.x, last.x) + Math.max(first.x, last.x) + T) / 2;
  ctx.save();
  ctx.globalAlpha = fade;
  // Big icon pops out of the hole.
  const pr = tileRect(s, f.x, f.y);
  const rise = easeOutBack(age / 0.5);
  const bounce = Math.sin(ui.t * 8) * 3;
  if (f.msg.icon === 'sand') { ctx.fillStyle = '#d9c08a'; ctx.beginPath(); ctx.ellipse(pr.x + pr.w / 2, pr.y + pr.h / 2 - 20 * rise, 26 * rise, 16 * rise, 0, 0, Math.PI * 2); ctx.fill(); }
  else {
    ctx.save(); ctx.shadowColor = main; ctx.shadowBlur = 24;
    drawIcon(ctx, f.msg.icon, pr.x + pr.w / 2, pr.y + pr.h / 2 - 26 * rise + bounce, 30 + 66 * rise);
    ctx.restore();
  }
  ctx.translate(cx, cy + (1 - slide) * 60);
  ctx.scale(0.6 + 0.4 * Math.min(1, slide), 0.6 + 0.4 * Math.min(1, slide));
  rr(ctx, -w / 2, -h / 2, w, h, 30);
  ctx.fillStyle = 'rgba(12,12,24,0.94)'; ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = main; ctx.stroke();
  rr(ctx, -w / 2 + 6, -h / 2 + 6, w - 12, 30, 24); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
  if (f.msg.icon === 'sand') { ctx.fillStyle = '#d9c08a'; ctx.beginPath(); ctx.ellipse(-w / 2 + 70, 4, 34, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#b8a070'; ctx.beginPath(); ctx.ellipse(-w / 2 + 62, 0, 14, 8, 0, 0, Math.PI * 2); ctx.fill(); }
  else drawIcon(ctx, f.msg.icon, -w / 2 + 70, 2, 76);
  text(ctx, fit(ctx, f.msg.title, w - 190, 42, 900), -w / 2 + 130, -14, { size: 42, weight: 900, color: main, stroke: '#000' });
  text(ctx, fit(ctx, f.msg.sub, w - 190, 24, 600), -w / 2 + 130, 30, { size: 24, weight: 600, color: '#fff' });
  void dark;
  ctx.restore();
}

// Short effects on the board: rings (detector), key flying to its new owner (steal), bomb flash.
function drawFx(ctx, s, ui) {
  for (const f of ui.fx ?? []) {
    const p = clamp01((ui.t - f.t0) / f.dur);
    if (p >= 1) continue;
    ctx.save();
    if (f.type === 'ring') {
      const r = tileRect(s, f.x, f.y), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      for (let k = 0; k < 3; k++) { const q = clamp01(p * 1.4 - k * 0.2); if (q <= 0 || q >= 1) continue; ctx.globalAlpha = 1 - q; ctx.lineWidth = 6; ctx.strokeStyle = f.color; ctx.beginPath(); ctx.arc(cx, cy, 20 + q * 130, 0, Math.PI * 2); ctx.stroke(); }
    } else if (f.type === 'row') {
      const a = tileRect(s, 0, f.y), b = tileRect(s, s.cols - 1, f.y);
      const T = tileSize(s);
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x) + T;
      const g = ctx.createLinearGradient(0, a.y, 0, a.y + T);
      g.addColorStop(0, 'rgba(255,230,120,0)'); g.addColorStop(0.5, `rgba(255,200,80,${0.9 * (1 - p)})`); g.addColorStop(1, 'rgba(255,230,120,0)');
      ctx.fillStyle = g; ctx.fillRect(x0, a.y - 20, x1 - x0, T + 40);
      const bx = x0 + (x1 - x0) * easeInOut(p * 1.2);
      ctx.globalAlpha = 1 - p; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, a.y + T / 2, 40 * (1 - p) + 10, 0, Math.PI * 2); ctx.fill();
    } else if (f.type === 'hook') {
      const q = easeInOut(clamp01(p * 1.6)), x = f.from.x + (f.to.x - f.from.x) * q, y = f.from.y + (f.to.y - f.from.y) * q;
      ctx.globalAlpha = 1 - clamp01((p - 0.6) / 0.4);
      ctx.strokeStyle = '#c8a05a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(f.from.x, f.from.y); ctx.lineTo(x, y); ctx.stroke();
      drawIcon(ctx, 'grapple', x, y, 54);
    } else if (f.type === 'arrow') {
      // An arrow flies from the bow to what it hits, then pops.
      const q = easeInOut(clamp01(p * 1.5)), x = f.from.x + (f.to.x - f.from.x) * q, y = f.from.y + (f.to.y - f.from.y) * q;
      const ang = Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x);
      ctx.globalAlpha = 1 - clamp01((p - 0.7) / 0.3);
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(22, 0); ctx.stroke();
      ctx.fillStyle = '#d6dde6'; ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(18, -9); ctx.lineTo(18, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-44, -8); ctx.lineTo(-26, -1); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-44, 8); ctx.lineTo(-26, 1); ctx.closePath(); ctx.fill();
    } else if (f.type === 'fly') {
      const q = easeInOut(p), x = f.from.x + (f.to.x - f.from.x) * q, y = f.from.y + (f.to.y - f.from.y) * q - Math.sin(q * Math.PI) * 90;
      ctx.shadowColor = '#fff6a8'; ctx.shadowBlur = 20;
      drawIcon(ctx, 'key', x, y, 56 + Math.sin(q * Math.PI) * 24, {});
    }
    ctx.restore();
  }
}

function drawHelp(ctx, s, ui) {
  const lines = ['H: how to play', 'M: music', 'N: sounds'];
  drawButton(ctx, BTN.menu, ui, { fill: '#e8e8f8', size: 22 });
  drawButton(ctx, BTN.help, ui, { fill: '#ffe14a', size: 22 });
  lines.forEach((l, i) => text(ctx, l, 236, 672 + i * 17, { size: 13, weight: 600, color: '#fff', stroke: 'rgba(0,0,0,0.6)' }));
}

// The bottom bar: what to do now, plus the big buttons for finishing the turn.
function drawActionBar(ctx, s, ui) {
  const x = 340, y = 648, w = W - x - 20, h = 62;
  rr(ctx, x, y, w, h, 14); ctx.fillStyle = 'rgba(15,15,25,0.9)'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = PLAYER_COLORS[s.active]; ctx.stroke();
  const ap = s.players[s.active];
  if (s.phase === 'playing' && ap) { // always say whose turn it is
    rr(ctx, x + 12, y - 26, 250, 30, 10); ctx.fillStyle = PLAYER_COLORS[s.active]; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke();
    drawAvatar(ctx, ap.avatar, x + 32, y - 11, 11);
    text(ctx, fit(ctx, `${ap.name}'s turn`, 205, 18, 800), x + 50, y - 10, { size: 18, weight: 800, color: '#111' });
  }
  const aim = ui.aim === 'grapple';
  const pr = ui.aim === 'glove' ? { title: 'Who or what do you punch?', sub: 'Click it, or press an arrow toward it. Esc cancels.' }
    : ui.aim === 'sword' ? { title: 'Where do you swing?', sub: 'Click it, or press an arrow toward it. Esc cancels.' }
    : ui.aim === 'bow' ? { title: 'Aim the bow!', sub: 'Click a red target or press an arrow. Esc cancels.' }
    : ui.aim === 'net' ? { title: 'Where do you throw the net?', sub: 'Click it, or press an arrow toward it. Esc cancels.' }
    : aim ? { title: 'Throw the hook!', sub: 'Click a lit square in a straight line, or press an arrow. Esc cancels.' } : turnPrompt(s);
  text(ctx, fit(ctx, pr.title, 380, 22, 800), x + 16, y + 21, { size: 22, weight: 800, color: '#ffe14a' });
  text(ctx, fit(ctx, pr.sub, 390, 15, 600), x + 16, y + 44, { size: 15, weight: 600, color: '#dde' });
  const a = actionState(s);
  drawButton(ctx, BTN.dig, ui, { size: 22, sub: BTN.dig.sub, disabled: !a.dig.enabled, pulse: a.dig.enabled && !a.steal.enabled, fill: '#5be37d' });
  drawButton(ctx, BTN.steal, ui, { size: 22, sub: a.steal.enabled ? BTN.steal.sub : a.steal.why, disabled: !a.steal.enabled, pulse: a.steal.enabled, fill: '#ff8a7a' });
  drawButton(ctx, BTN.skip, ui, { size: 20, sub: 'P: end turn', fill: '#e8e8f8' });
}

// "Press B to use your Bomb!" chip, shown over the board while it is your turn.
function drawItemPrompt(ctx, s, ui) {
  if (s.phase !== 'playing' || ui.anim || ui.aim) return;
  if (ui.banner && ui.t < ui.banner.until) return;
  const ip = itemPrompt(s, ui.t / 2.4);
  if (!ip) return;
  const x = 346, y = 64, w = 430, h = 44;
  ctx.save();
  ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 8 + 8 * Math.sin(ui.t * 6);
  rr(ctx, x, y, w, h, 22); ctx.fillStyle = 'rgba(30,26,8,0.94)'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe14a'; ctx.stroke();
  ctx.restore();
  drawIcon(ctx, ip.item, x + 28, y + h / 2, 32);
  text(ctx, fit(ctx, ip.text, w - 64, 19, 800), x + 52, y + h / 2 + 1, { size: 19, weight: 800, color: '#ffe14a' });
}

function drawParticles(ctx, ui) {
  for (const p of ui.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5));
    if (p.label) text(ctx, p.label, p.x, p.y, { size: 28, weight: 900, color: p.color, align: 'center', stroke: '#000' });
    else { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}

function drawLevelEnd(ctx, s, ui) {
  const r = s.levelResult;
  const p = s.players[r.opener];
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(340, 60, W - 340, 580);
  const w = 640, h = 330, x = 340 + (W - 340 - w) / 2, y = 170;
  rr(ctx, x, y, w, h, 28); ctx.fillStyle = '#1b1b2e'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
  drawIcon(ctx, 'chest', x + w / 2, y + 62 + Math.sin(ui.t * 5) * 4, 80);
  text(ctx, 'Treasure chest opened!', x + w / 2, y + 128, { size: 36, weight: 800, color: '#ffd23f', align: 'center' });
  drawAvatar(ctx, p.avatar, x + w / 2 - 190, y + 190, 30);
  text(ctx, `${fit(ctx, p.name, 220, 28)} found ${r.value} coins!`, x + w / 2 - 140, y + 190, { size: 28, color: '#fff' });
  const last = s.levelIndex + 1 >= s.cfg.levels;
  text(ctx, last ? 'Press SPACE to see the awards!' : 'Press SPACE to dig down to the next level!', x + w / 2, y + 262, { size: 26, color: '#fff', align: 'center' });
  text(ctx, 'Everybody keeps their coins.', x + w / 2, y + 298, { size: 18, weight: 500, color: '#cde', align: 'center' });
  ctx.restore();
}

export function drawGame(ctx, s, ui, opts = {}) {
  const biome = s.ladder[s.levelIndex];
  ctx.save();
  if (ui.shake && ui.t < ui.shake.until) { const k = (ui.shake.until - ui.t) / ui.shake.dur * ui.shake.amp; ctx.translate(Math.sin(ui.t * 90) * k, Math.cos(ui.t * 77) * k); }
  drawBackground(ctx, biome, ui.t);
  s.players.forEach((_, i) => drawCard(ctx, s, i, 12, 12 + i * 154, 316, 146, ui));
  drawStatus(ctx, s, ui);
  drawAmbient(ctx, s, ui);
  drawBoard(ctx, s, ui);
  if (s.phase === 'playing') drawActionBar(ctx, s, ui); else drawStandings(ctx, s, ui);
  drawHelp(ctx, s, ui);
  drawItemPrompt(ctx, s, ui);
  drawFx(ctx, s, ui);
  drawParticles(ctx, ui);
  drawFound(ctx, s, ui);
  drawBanner(ctx, s, ui);
  if (s.phase === 'levelEnd' && !opts.noOverlay) drawLevelEnd(ctx, s, ui);
  ctx.restore();
  if (ui.confirmQuit && !opts.noOverlay) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, W, H);
    text(ctx, 'Stop this game?', W / 2, 300, { size: 48, weight: 800, color: '#fff', align: 'center' });
    text(ctx, 'Your game will be lost if you go back to the menu.', W / 2, 360, { size: 24, color: '#fff', align: 'center' });
    drawButton(ctx, BTN.quitYes, ui, { fill: '#ff8a7a', size: 28 });
    drawButton(ctx, BTN.quitNo, ui, { fill: '#5be37d', size: 28 });
    text(ctx, 'Keyboard: ESC = menu, any other key = keep playing', W / 2, 540, { size: 18, weight: 500, color: '#cde', align: 'center' });
  }
}

// Going down: the old level slides up and away, new level rises from below, the players fall
// past layers of earth, and a sign says how deep we are. p goes from 0 to 1.
export function drawDescent(ctx, from, to, ui, p, calm = false) {
  const slide = calm ? 0 : easeInOut(clamp01((p - 0.12) / 0.7));
  const biomeTo = to.ladder[to.levelIndex];
  const hold = { noOverlay: true };
  ctx.save();
  ctx.translate(0, -slide * H);
  drawGame(ctx, from, { ...ui, particles: [], toast: null, banner: null, found: null, fx: [], anim: null, shake: null }, hold);
  ctx.restore();
  ctx.save();
  ctx.translate(0, (1 - slide) * H);
  drawGame(ctx, to, { ...ui, particles: [], toast: null, banner: null, found: null, fx: [], anim: null, shake: null }, hold);
  ctx.restore();
  if (calm) { ctx.fillStyle = `rgba(0,0,0,${0.6 * Math.sin(p * Math.PI)})`; ctx.fillRect(0, 0, W, H); }
  const mid = Math.sin(clamp01(p / 0.9) * Math.PI); // 0 -> 1 -> 0 intensity
  if (!calm) {
    // Layers of earth rushing past, speed lines, then the players falling.
    ctx.save();
    ctx.globalAlpha = 0.9 * mid;
    const bands = ['#7a5a3a', '#5a4630', '#8b949e', '#4a3a2a', '#6a6a72'];
    for (let k = 0; k < 7; k++) {
      const y = ((k * 140 + ui.t * 900) % (H + 140)) - 140;
      ctx.fillStyle = bands[k % bands.length]; ctx.fillRect(0, y, 330, 70 + (k % 3) * 20); ctx.fillRect(W - 110, y + 40, 110, 80);
    }
    ctx.globalAlpha = 0.5 * mid; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    for (let k = 0; k < 22; k++) { const x = 340 + ((k * 211) % 900), y = ((k * 97 + ui.t * 1400) % (H + 200)) - 100; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 60 + (k % 4) * 20); ctx.stroke(); }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = clamp01(mid * 2);
    to.players.forEach((pl, i) => {
      const n = to.players.length, x = 810 + (i - (n - 1) / 2) * 120 + Math.sin(ui.t * 9 + i * 2) * 14;
      const y = 380 + Math.sin(ui.t * 6 + i) * 22;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(ui.t * 7 + i * 1.7) * 0.35);
      drawAvatar(ctx, pl.avatar, 0, 0, 40);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x - 3, y - 110, 6, 50);
    });
    ctx.restore();
  }
  // Sign with level and depth.
  const info = descentText(to.levelIndex, to.cfg.levels, BIOMES[biomeTo].name);
  const a = clamp01(Math.min(p / 0.2, (1 - p) / 0.15));
  ctx.save();
  ctx.globalAlpha = a;
  const w = 660, h = 190, x = (W - w) / 2, y = 120 - (1 - easeOutBack(p / 0.25)) * 40;
  rr(ctx, x, y, w, h, 30); ctx.fillStyle = 'rgba(12,12,24,0.92)'; ctx.fill(); ctx.lineWidth = 7; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
  text(ctx, 'DIGGING DOWN...', W / 2, y + 36, { size: 22, weight: 800, color: '#cde', align: 'center' });
  text(ctx, info.title, W / 2, y + 84, { size: 56, weight: 900, color: '#ffd23f', align: 'center', stroke: '#000' });
  text(ctx, info.sub, W / 2, y + 132, { size: 34, weight: 800, color: '#fff', align: 'center' });
  text(ctx, info.depth, W / 2, y + 168, { size: 20, weight: 600, color: '#cde', align: 'center' });
  ctx.restore();
  // Depth meter on the left edge.
  if (!calm) {
    const d0 = from.levelIndex * 10, d1 = to.levelIndex * 10, d = Math.round(d0 + (d1 - d0) * easeInOut(clamp01(p / 0.85)));
    ctx.save(); ctx.globalAlpha = a;
    rr(ctx, 24, 330, 170, 70, 16); ctx.fillStyle = 'rgba(12,12,24,0.92)'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke();
    text(ctx, 'DEPTH', 109, 352, { size: 14, weight: 800, color: '#aab', align: 'center' });
    text(ctx, `${d} m`, 109, 380, { size: 30, weight: 900, color: '#fff', align: 'center' });
    ctx.restore();
  }
}

export function drawAward(ctx, s, awards, ui) {
  drawBackground(ctx, 'dragon', ui.t);
  // Confetti.
  for (let i = 0; i < 60; i++) {
    const x = (i * 83 + Math.sin(ui.t + i) * 30) % W, y = (ui.t * (60 + (i % 7) * 18) + i * 47) % H;
    ctx.fillStyle = ['#ff5a5a', '#3da5ff', '#ffd23f', '#5be37d', '#ff6ad5'][i % 5];
    ctx.save(); ctx.translate(x, y); ctx.rotate(ui.t * 3 + i); ctx.fillRect(-5, -3, 10, 6); ctx.restore();
  }
  const win = awards.winners;
  const names = win.map((i) => s.players[i].name);
  const title = win.length === 1 ? `${names[0]} wins The Big Dig!` : `It's a tie! ${names.join(' and ')} win!`;
  text(ctx, fit(ctx, title, 1100, 52, 900), W / 2, 56, { size: 52, weight: 900, color: '#ffd23f', align: 'center', stroke: '#000' });
  text(ctx, `${s.cfg.levels} levels dug. Winner has the most money: ${s.players[win[0]].money}`, W / 2, 104, { size: 22, color: '#fff', align: 'center', stroke: '#000' });
  const n = s.players.length;
  const cw = Math.min(290, (W - 60 - (n - 1) * 16) / n);
  const total = n * cw + (n - 1) * 16;
  const x0 = (W - total) / 2;
  const order = standings(s);
  order.forEach((r, k) => {
    const i = r.index, p = s.players[i];
    const x = x0 + k * (cw + 16), y = 134, h = 500;
    const isWin = win.includes(i);
    rr(ctx, x, y, cw, h, 22); ctx.fillStyle = 'rgba(15,15,30,0.9)'; ctx.fill();
    ctx.lineWidth = isWin ? 8 : 3; ctx.strokeStyle = isWin ? '#ffd23f' : 'rgba(255,255,255,0.5)'; ctx.stroke();
    drawAvatar(ctx, p.avatar, x + cw / 2, y + 62, 46);
    if (isWin) drawIcon(ctx, 'trophy', x + cw - 40, y + 40, 50);
    text(ctx, fit(ctx, p.name, cw - 24, 28, 800), x + cw / 2, y + 128, { size: 28, weight: 800, color: '#fff', align: 'center' });
    text(ctx, ordinal(r.place), x + cw / 2, y + 165, { size: 34, weight: 900, color: r.place === 1 ? '#ffd23f' : '#fff', align: 'center' });
    drawIcon(ctx, 'coin', x + cw / 2 - 50, y + 205, 34);
    const shownMoney = ui.money ? ui.money[i] ?? p.money : p.money;
    text(ctx, `${shownMoney}`, x + cw / 2 - 28, y + 205, { size: 34, color: '#ffd23f' });
    if (isWin) { // sparkles around the winner's card
      for (let q = 0; q < 6; q++) { const a = ui.t * 1.5 + q * 1.05, sx = x + cw / 2 + Math.cos(a) * (cw * 0.5), sy = y + 62 + Math.sin(a * 1.3) * 60; ctx.save(); ctx.globalAlpha = 0.5 + 0.5 * Math.sin(ui.t * 6 + q); ctx.fillStyle = '#fff6a8'; ctx.translate(sx, sy); ctx.rotate(a); ctx.fillRect(-2, -8, 4, 16); ctx.fillRect(-8, -2, 16, 4); ctx.restore(); }
    }
    awards.trophies[i].forEach((t, j) => {
      const ty = y + 250 + j * 56;
      drawIcon(ctx, 'trophy', x + 34, ty + 20, 38);
      text(ctx, fit(ctx, t.title, cw - 80, 19, 800), x + 62, ty + 10, { size: 19, weight: 800, color: '#ffd23f' });
      text(ctx, fit(ctx, t.blurb, cw - 80, 13, 500), x + 62, ty + 31, { size: 13, weight: 500, color: '#dde' });
    });
    const sy = y + h - 118;
    const st = p.stats;
    const rows = [['Coins dug', st.coins], ['Gems found', st.gems], ['Digs', st.digs], ['Keys found', st.keys], ['Steals', st.steals], ['Power-ups used', st.powerups]];
    rows.forEach(([label, v], j) => {
      const yy = sy + j * 19;
      text(ctx, label, x + 16, yy, { size: 14, weight: 500, color: '#cde' });
      text(ctx, String(v), x + cw - 16, yy, { size: 14, weight: 800, color: '#fff', align: 'right' });
    });
  });
  drawButton(ctx, BTN.awardMenu, ui, { size: 24, sub: 'or press ENTER' });
}

export { AVATARS, BOARD, PLAYER_COLORS, RULES, rr, text, fit, drawTerrain, drawMarker, drawBackground, drawButton };
