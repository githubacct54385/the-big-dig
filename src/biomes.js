import { makeRng, mixSeed } from './rng.js';

// Colors are chosen for strong contrast. Shapes/labels are used in addition to color elsewhere.
export const BIOMES = {
  grass:      { name: 'Grassy Meadow',     kind: 'fixed',  bg: ['#8fd3ff', '#bfe9a8'], tile: '#5fae4a', tileEdge: '#3f8a35', dug: '#6b4a2b', ink: '#10311a' },
  dirt:       { name: 'Dirt Tunnels',      kind: 'fixed',  bg: ['#c9a27a', '#8a5f3a'], tile: '#a9764a', tileEdge: '#7c5230', dug: '#4a3020', ink: '#2b1a0e' },
  stone:      { name: 'Stone Caverns',     kind: 'fixed',  bg: ['#9aa3ad', '#5c6670'], tile: '#8b949e', tileEdge: '#5f6872', dug: '#343b43', ink: '#12161a' },
  ores:       { name: 'Ore Mine',          kind: 'fixed',  bg: ['#6b5a4a', '#3a2f28'], tile: '#7a6a5c', tileEdge: '#4f433a', dug: '#251d18', ink: '#fff3e0', fleck: ['#d2763c', '#c9c9d6', '#ffd23f'] },
  lava:       { name: 'Lava Land',         kind: 'middle', bg: ['#5a1a10', '#2a0a08'], tile: '#8a3a22', tileEdge: '#ff7a1a', dug: '#2a0f0a', ink: '#fff0d6' },
  mushroom:   { name: 'Mushroom Forest',   kind: 'middle', bg: ['#4b2a6b', '#1f1236'], tile: '#7d4fa8', tileEdge: '#c58bff', dug: '#2a1a40', ink: '#fdeaff' },
  lake:       { name: 'Underground Lake',  kind: 'middle', bg: ['#1c5f8a', '#0a2a45'], tile: '#2f86b5', tileEdge: '#7fd0f0', dug: '#0f3550', ink: '#eafaff' },
  frozen:     { name: 'Frozen Cave',       kind: 'middle', bg: ['#cfefff', '#7fb8d8'], tile: '#a8dcf0', tileEdge: '#e8fbff', dug: '#4f84a0', ink: '#0b2a3a' },
  swamp:      { name: 'Swampy Bog',        kind: 'middle', bg: ['#4a5a2a', '#232c12'], tile: '#6f8a3a', tileEdge: '#a8c75a', dug: '#2c3516', ink: '#f6ffd9' },
  underworld: { name: 'Lantern Underworld', kind: 'middle', bg: ['#3a2a4a', '#140c1c'], tile: '#5b4470', tileEdge: '#ffb84a', dug: '#1c1226', ink: '#fff1d0' },
  dragon:     { name: "Dragon's Hoard",    kind: 'finale', bg: ['#6a1b1b', '#2a0a0a'], tile: '#8a5a1a', tileEdge: '#ffd23f', dug: '#2b1608', ink: '#fff3cf' },
  crystal:    { name: 'Crystal Mine',      kind: 'finale', bg: ['#2a2a6a', '#0d0d2e'], tile: '#5a5ac8', tileEdge: '#b8f0ff', dug: '#14143c', ink: '#f0f8ff' },
  impossible: { name: 'The Impossible Level', kind: 'finale', bg: ['#ff6ad5', '#3a0a5a'], tile: '#9b4dca', tileEdge: '#fff25a', dug: '#2a0a40', ink: '#ffffff' },
};

export const FIXED = ['grass', 'dirt', 'stone', 'ores'];
export const MIDDLE_POOL = Object.keys(BIOMES).filter((k) => BIOMES[k].kind === 'middle');
export const FINALES = Object.keys(BIOMES).filter((k) => BIOMES[k].kind === 'finale');
export const IMPOSSIBLE_MODS = ['flip', 'dim', 'glow'];
export const MIN_LEVELS = 4;
export const MAX_LEVELS = 10;

// Build the list of biomes for a game of `levels` levels.
// Levels 1-4 are fixed (grass, dirt, stone, ores). The last level is a finale.
// Middle levels are drawn without repeats from the middle pool, after the finale's biome
// is removed from that pool. With fewer than 5 levels the fixed levels are cut short so
// the finale is always last.
export function buildLadder(seed, levels) {
  if (!Number.isInteger(levels) || levels < MIN_LEVELS || levels > MAX_LEVELS) {
    throw new RangeError(`levels must be an integer from ${MIN_LEVELS} to ${MAX_LEVELS}`);
  }
  const rng = makeRng(mixSeed(seed, 0xb10e5));
  const finale = rng.pick(FINALES);
  const fixedCount = Math.min(FIXED.length, levels - 1);
  const middleCount = levels - 1 - fixedCount;
  const pool = rng.shuffle(MIDDLE_POOL.filter((b) => b !== finale));
  return [...FIXED.slice(0, fixedCount), ...pool.slice(0, middleCount), finale];
}
