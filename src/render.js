// Drawing only. Reads a game state and shows it; never changes it.
import { BIOMES } from './biomes.js';
import { standings, placeOf, visibleKind, RULES } from './logic.js';
import { AVATARS, drawAvatar } from './avatars.js';

export const W = 1280;
export const H = 720;
const TILE = 104;
const BOARD = { x: 450, y: 122 };
const FONT = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const PLAYER_COLORS = ['#ff5a5a', '#3da5ff', '#ffd23f', '#5be37d'];
export const PLAYER_SHAPES = ['circle', 'square', 'triangle', 'diamond'];

export const ordinal = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);

export function tileRect(s, x, y) {
  const ox = 340 + (W - 340 - 20 - s.cols * TILE) / 2;
  const col = s.mod === 'flip' ? s.cols - 1 - x : x;
  return { x: ox + col * TILE, y: BOARD.y + y * TILE, w: TILE, h: TILE };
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
      break;
    case 'trophy':
      ctx.beginPath(); ctx.moveTo(-r * 0.55, -r * 0.7); ctx.lineTo(r * 0.55, -r * 0.7); ctx.quadraticCurveTo(r * 0.5, r * 0.2, 0, r * 0.25); ctx.quadraticCurveTo(-r * 0.5, r * 0.2, -r * 0.55, -r * 0.7); ctx.closePath();
      ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 0.6, -r * 0.35, r * 0.25, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 0.6, -r * 0.35, r * 0.25, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
      ctx.fillStyle = '#c99a00'; ctx.fillRect(-r * 0.1, r * 0.2, r * 0.2, r * 0.35); ctx.fillRect(-r * 0.4, r * 0.55, r * 0.8, r * 0.2); ctx.strokeRect(-r * 0.4, r * 0.55, r * 0.8, r * 0.2);
      break;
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
function drawTile(ctx, s, x, y, ui) {
  const b = BIOMES[s.ladder[s.levelIndex]];
  const r = tileRect(s, x, y);
  const t = s.tiles[y * s.cols + x];
  const pad = 4;
  const k = visibleKind(t);
  const glowMode = s.mod === 'glow';
  ctx.save();
  if (t.dug) {
    rr(ctx, r.x + pad, r.y + pad, r.w - pad * 2, r.h - pad * 2, 14);
    ctx.fillStyle = b.dug; ctx.fill();
    ctx.globalAlpha = 0.5;
    if (t.kind === 'coin' || t.kind === 'gem' || t.kind === 'detector' || t.kind === 'bomb' || t.kind === 'key' || (t.kind === 'chest')) drawIcon(ctx, t.kind === 'chest' ? 'chest' : t.kind, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.5);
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
      ctx.fillStyle = b.tile; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = b.tileEdge; ctx.stroke();
      // Little texture marks (same every frame).
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      for (let i = 0; i < 4; i++) {
        const px = r.x + 18 + ((x * 31 + y * 17 + i * 23) % 60);
        const py = r.y + 18 + ((x * 13 + y * 29 + i * 37) % 60);
        ctx.beginPath(); ctx.arc(px, py, 3 + (i % 2) * 2, 0, Math.PI * 2); ctx.fill();
      }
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
      text(ctx, k === 'key' ? 'KEY' : k === 'lockedChest' ? 'LOCKED' : 'CHEST', r.x + r.w / 2, r.y + r.h - 14, { size: 13, color: '#fff', align: 'center', stroke: '#000' });
    }
  }
  ctx.restore();
}

function drawBoard(ctx, s, ui) {
  const first = tileRect(s, 0, 0), last = tileRect(s, s.cols - 1, s.rows - 1);
  const x0 = Math.min(first.x, last.x), x1 = Math.max(first.x, last.x) + TILE;
  rr(ctx, x0 - 10, BOARD.y - 10, x1 - x0 + 20, s.rows * TILE + 20, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) drawTile(ctx, s, x, y, ui);

  // Player markers on the square where they last dug.
  s.players.forEach((p, i) => {
    if (!p.pos) return;
    const r = tileRect(s, p.pos.x, p.pos.y);
    const ox = (i % 2) * 34 - 17, oy = Math.floor(i / 2) * 30 - 6;
    const cx = r.x + r.w / 2 + ox, cy = r.y + r.h / 2 + oy;
    drawAvatar(ctx, p.avatar, cx, cy, 15);
    drawMarker(ctx, PLAYER_SHAPES[i], cx + 14, cy + 14, 6, PLAYER_COLORS[i]);
    if (s.holder === i) {
      drawIcon(ctx, 'key', r.x + 20, r.y + 20, 28);
      if (s.protect > 0) drawIcon(ctx, 'shield', r.x + r.w - 20, r.y + 20, 26);
    }
  });

  // Dim level: only a circle around the shovel is lit.
  if (s.mod === 'dim') {
    const c = tileRect(s, s.cursor.x, s.cursor.y);
    const cx = c.x + TILE / 2, cy = c.y + TILE / 2;
    ctx.save();
    rr(ctx, x0 - 10, BOARD.y - 10, x1 - x0 + 20, s.rows * TILE + 20, 22); ctx.clip();
    const g = ctx.createRadialGradient(cx, cy, TILE * 0.6, cx, cy, TILE * 2.2);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.88)');
    ctx.fillStyle = g; ctx.fillRect(x0 - 10, BOARD.y - 10, x1 - x0 + 20, s.rows * TILE + 20);
    ctx.restore();
  }
  if (s.mod === 'glow') {
    const c = tileRect(s, s.cursor.x, s.cursor.y);
    const g = ctx.createRadialGradient(c.x + TILE / 2, c.y + TILE / 2, 10, c.x + TILE / 2, c.y + TILE / 2, TILE * 1.6);
    g.addColorStop(0, 'rgba(255,242,90,0.35)'); g.addColorStop(1, 'rgba(255,242,90,0)');
    ctx.fillStyle = g; ctx.fillRect(x0, BOARD.y, x1 - x0, s.rows * TILE);
  }

  // Shovel cursor (thick border plus a shovel icon, so it is clear without color).
  if (s.phase === 'playing') {
    const c = tileRect(s, s.cursor.x, s.cursor.y);
    const bob = Math.sin(ui.t * 6) * 3;
    ctx.save();
    ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; rr(ctx, c.x + 2, c.y + 2, c.w - 4, c.h - 4, 16); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = PLAYER_COLORS[s.active]; rr(ctx, c.x + 2, c.y + 2, c.w - 4, c.h - 4, 16); ctx.stroke();
    drawIcon(ctx, 'shovel', c.x + c.w - 22, c.y + 26 + bob, 44, { angle: 0.6 });
    ctx.restore();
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
  ctx.fillStyle = 'rgba(15,15,25,0.86)'; ctx.fill();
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
  text(ctx, String(p.money), x + 136, y + 62, { size: 30, color: '#ffd23f' });
  const numW = ctx.measureText(String(p.money)).width;
  text(ctx, 'coins', x + 142 + numW, y + 66, { size: 16, weight: 600, color: '#ddd' });
  if (active) text(ctx, 'YOUR TURN', x + 100, y + 84, { size: 15, color: '#ffe14a' });
  // Power-up inventory: icon + count + label.
  const slots = [['detector', 'Detector', 'D'], ['bomb', 'Bomb', 'B']];
  slots.forEach(([kind, label, key], j) => {
    const sx = x + 14 + j * 150, sy = y + 100;
    rr(ctx, sx, sy, 140, 40, 10);
    ctx.fillStyle = p.inv[kind] > 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.stroke();
    ctx.globalAlpha = p.inv[kind] > 0 ? 1 : 0.4;
    drawIcon(ctx, kind, sx + 22, sy + 21, 34);
    text(ctx, `x${p.inv[kind]}`, sx + 46, sy + 21, { size: 22, color: '#fff' });
    text(ctx, `${label}`, sx + 132, sy + 14, { size: 13, weight: 600, color: '#fff', align: 'right' });
    text(ctx, `key ${key}`, sx + 132, sy + 30, { size: 12, weight: 500, color: '#cde', align: 'right' });
    ctx.globalAlpha = 1;
  });
  if (s.holder === i && s.phase === 'playing') {
    rr(ctx, x + w - 136, y + 68, 124, 26, 8); ctx.fillStyle = 'rgba(255,210,63,0.25)'; ctx.fill();
    drawIcon(ctx, 'key', x + w - 120, y + 81, 22);
    text(ctx, 'HAS KEY', x + w - 104, y + 81, { size: 14, color: '#ffd23f' });
    if (s.protect > 0) drawIcon(ctx, 'shield', x + w - 26, y + 81, 22);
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

function drawBanner(ctx, s, ui) {
  if (!ui.banner || ui.t > ui.banner.until || s.phase !== 'playing') return;
  const left = ui.banner.until - ui.t;
  const slide = Math.min(1, (2 - left) * 6, left * 6);
  const p = s.players[ui.banner.player];
  const w = 440, h = 54;
  const x = 346, y = 60 - (1 - slide) * 80;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, slide));
  rr(ctx, x, y, w, h, 27); ctx.fillStyle = PLAYER_COLORS[ui.banner.player]; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#111'; ctx.stroke();
  drawAvatar(ctx, p.avatar, x + 34, y + h / 2, 22);
  text(ctx, fit(ctx, `${p.name}'s turn!`, w - 90, 30, 800), x + 70, y + h / 2 + 1, { size: 30, weight: 800, color: '#111' });
  ctx.restore();
}

function drawHelp(ctx, s) {
  const lines = ['Arrows: move   Space: dig', 'D: detector   B: bomb', 'M: music   N: sounds'];
  lines.forEach((l, i) => text(ctx, l, 20, 664 + i * 19, { size: 14, weight: 600, color: '#fff', stroke: 'rgba(0,0,0,0.6)' }));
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

export function drawGame(ctx, s, ui) {
  const biome = s.ladder[s.levelIndex];
  drawBackground(ctx, biome, ui.t);
  s.players.forEach((_, i) => drawCard(ctx, s, i, 12, 12 + i * 154, 316, 146, ui));
  drawStatus(ctx, s, ui);
  drawBoard(ctx, s, ui);
  drawStandings(ctx, s, ui);
  drawHelp(ctx, s);
  drawParticles(ctx, ui);
  drawBanner(ctx, s, ui);
  if (s.phase === 'levelEnd') drawLevelEnd(ctx, s, ui);
  if (ui.confirmQuit) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(0, 0, W, H);
    text(ctx, 'Stop this game?', W / 2, 300, { size: 48, weight: 800, color: '#fff', align: 'center' });
    text(ctx, 'Press ESC again to go back to the menu. Any other key keeps playing.', W / 2, 360, { size: 24, color: '#fff', align: 'center' });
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
    const x = x0 + k * (cw + 16), y = 134, h = 540;
    const isWin = win.includes(i);
    rr(ctx, x, y, cw, h, 22); ctx.fillStyle = 'rgba(15,15,30,0.9)'; ctx.fill();
    ctx.lineWidth = isWin ? 8 : 3; ctx.strokeStyle = isWin ? '#ffd23f' : 'rgba(255,255,255,0.5)'; ctx.stroke();
    drawAvatar(ctx, p.avatar, x + cw / 2, y + 62, 46);
    if (isWin) drawIcon(ctx, 'trophy', x + cw - 40, y + 40, 50);
    text(ctx, fit(ctx, p.name, cw - 24, 28, 800), x + cw / 2, y + 128, { size: 28, weight: 800, color: '#fff', align: 'center' });
    text(ctx, ordinal(r.place), x + cw / 2, y + 165, { size: 34, weight: 900, color: r.place === 1 ? '#ffd23f' : '#fff', align: 'center' });
    drawIcon(ctx, 'coin', x + cw / 2 - 50, y + 205, 34);
    text(ctx, `${p.money}`, x + cw / 2 - 28, y + 205, { size: 34, color: '#ffd23f' });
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
  text(ctx, 'Press ENTER to play again', W / 2, 700, { size: 24, color: '#fff', align: 'center', stroke: '#000' });
}

export { AVATARS, TILE, BOARD, PLAYER_COLORS, RULES };
