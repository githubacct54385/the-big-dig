// Built-in avatars, drawn with shapes (no image files, no uploads).
export const AVATARS = [
  { name: 'Fox', fur: '#ff8a2b', accent: '#ffffff', ears: 'point' },
  { name: 'Bear', fur: '#a0703f', accent: '#e9c9a0', ears: 'round' },
  { name: 'Frog', fur: '#4cc24a', accent: '#d8ffd0', ears: 'bulge' },
  { name: 'Robot', fur: '#9fb4c8', accent: '#2d3748', ears: 'antenna' },
  { name: 'Owl', fur: '#c49a6c', accent: '#fff3d0', ears: 'tufts' },
  { name: 'Penguin', fur: '#2d3748', accent: '#ffffff', ears: 'none' },
  { name: 'Dragon', fur: '#e0453a', accent: '#ffd23f', ears: 'horns' },
  { name: 'Bunny', fur: '#f2d7e8', accent: '#ff9ac8', ears: 'long' },
];

export function drawAvatar(ctx, id, cx, cy, r) {
  const a = AVATARS[id % AVATARS.length];
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = Math.max(2, r * 0.08);
  const blob = (x, y, rx, ry, fill) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
  const tri = (x1, y1, x2, y2, x3, y3, fill) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
  // Ears and head extras first (behind the face).
  switch (a.ears) {
    case 'point': tri(cx - r * 0.9, cy - r * 0.2, cx - r * 0.7, cy - r * 1.15, cx - r * 0.1, cy - r * 0.8, a.fur); tri(cx + r * 0.9, cy - r * 0.2, cx + r * 0.7, cy - r * 1.15, cx + r * 0.1, cy - r * 0.8, a.fur); break;
    case 'round': blob(cx - r * 0.7, cy - r * 0.75, r * 0.32, r * 0.32, a.fur); blob(cx + r * 0.7, cy - r * 0.75, r * 0.32, r * 0.32, a.fur); break;
    case 'long': blob(cx - r * 0.4, cy - r * 1.05, r * 0.22, r * 0.6, a.fur); blob(cx + r * 0.4, cy - r * 1.05, r * 0.22, r * 0.6, a.fur); break;
    case 'antenna': ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.9); ctx.lineTo(cx, cy - r * 1.3); ctx.stroke(); blob(cx, cy - r * 1.35, r * 0.15, r * 0.15, '#ff4d4d'); break;
    case 'tufts': tri(cx - r * 0.8, cy - r * 0.5, cx - r * 0.85, cy - r * 1.1, cx - r * 0.3, cy - r * 0.85, a.fur); tri(cx + r * 0.8, cy - r * 0.5, cx + r * 0.85, cy - r * 1.1, cx + r * 0.3, cy - r * 0.85, a.fur); break;
    case 'horns': tri(cx - r * 0.7, cy - r * 0.6, cx - r * 0.55, cy - r * 1.2, cx - r * 0.25, cy - r * 0.85, a.accent); tri(cx + r * 0.7, cy - r * 0.6, cx + r * 0.55, cy - r * 1.2, cx + r * 0.25, cy - r * 0.85, a.accent); break;
    default: break;
  }
  blob(cx, cy, r, r * 0.95, a.fur);
  if (a.ears === 'bulge') { blob(cx - r * 0.5, cy - r * 0.75, r * 0.3, r * 0.3, a.fur); blob(cx + r * 0.5, cy - r * 0.75, r * 0.3, r * 0.3, a.fur); }
  // Belly/face patch.
  if (a.ears === 'none') blob(cx, cy + r * 0.2, r * 0.7, r * 0.65, a.accent);
  else if (a.ears === 'point' || a.ears === 'round' || a.ears === 'long') blob(cx, cy + r * 0.35, r * 0.5, r * 0.4, a.accent);
  else if (a.ears === 'tufts') { blob(cx - r * 0.35, cy - r * 0.1, r * 0.35, r * 0.35, a.accent); blob(cx + r * 0.35, cy - r * 0.1, r * 0.35, r * 0.35, a.accent); }
  // Eyes.
  const ey = cy - r * 0.12;
  for (const sx of [-1, 1]) {
    blob(cx + sx * r * 0.33, ey, r * 0.17, r * 0.2, '#ffffff');
    ctx.beginPath(); ctx.arc(cx + sx * r * 0.33, ey + r * 0.02, r * 0.08, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill();
  }
  // Nose / beak / smile.
  if (a.ears === 'none' || a.ears === 'tufts') tri(cx - r * 0.12, cy + r * 0.12, cx + r * 0.12, cy + r * 0.12, cx, cy + r * 0.32, '#ffb300');
  else { ctx.beginPath(); ctx.arc(cx, cy + r * 0.2, r * 0.1, 0, Math.PI * 2); ctx.fillStyle = '#222'; ctx.fill(); }
  ctx.beginPath(); ctx.arc(cx, cy + r * 0.3, r * 0.28, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore();
}
