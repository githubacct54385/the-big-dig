import { winners } from './logic.js';

// Each trophy is based on one stat. Everybody gets at least one trophy.
export const TROPHIES = [
  { id: 'coins', title: 'Coin Collector', stat: 'coins', blurb: 'Dug up the most coins' },
  { id: 'gems', title: 'Gem Hunter', stat: 'gems', blurb: 'Found the most gems' },
  { id: 'digs', title: 'Super Digger', stat: 'digs', blurb: 'Dug the most holes' },
  { id: 'steals', title: 'Sneaky Stealer', stat: 'steals', blurb: 'Stole the key the most' },
  { id: 'keys', title: 'Key Master', stat: 'keys', blurb: 'Found the most keys' },
  { id: 'powerups', title: 'Gadget Whiz', stat: 'powerups', blurb: 'Used the most power-ups' },
  { id: 'chests', title: 'Chest Champion', stat: 'chests', blurb: 'Opened the most treasure chests' },
];

const FALLBACKS = [
  { id: 'sport', title: 'Great Sport', blurb: 'Dug with a big smile' },
  { id: 'team', title: 'Team Player', blurb: 'Made the game fun for everyone' },
  { id: 'brave', title: 'Brave Explorer', blurb: 'Went all the way down' },
  { id: 'lucky', title: 'Lucky Digger', blurb: 'Never gave up digging' },
];

export function computeAwards(s) {
  const n = s.players.length;
  const trophies = Array.from({ length: n }, () => []);
  for (const t of TROPHIES) {
    const vals = s.players.map((p) => p.stats[t.stat]);
    const max = Math.max(...vals);
    if (max <= 0) continue;
    const leaders = vals.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);
    // On a tie, the trophy goes to the leader with the fewest trophies so far.
    leaders.sort((a, b) => trophies[a].length - trophies[b].length || a - b);
    trophies[leaders[0]].push({ id: t.id, title: t.title, blurb: t.blurb, tied: leaders.length > 1 });
  }
  let f = 0;
  for (let i = 0; i < n; i++) {
    if (trophies[i].length === 0) trophies[i].push({ ...FALLBACKS[f++ % FALLBACKS.length], tied: false });
  }
  return { winners: winners(s), trophies };
}
