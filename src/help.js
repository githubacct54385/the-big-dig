// What the "How to play" pages and the first-time power-up tips say. Pure data (no DOM, canvas
// or clock) so it can be tested. Numbers come from RULES, so the help can never drift from the game.
import { RULES, HOT, WARM } from './logic.js';

const boots = RULES.moveRange + RULES.bootsBonus;

// A row is an icon (a drawIcon kind, 'sand', a hazard under `terrain`, or a `badge` text), a
// heading and a few short lines (keep each line under 40 characters so it fits on screen).
export const PAGES = [
  {
    id: 'turn', title: 'Your turn: move, then dig', diagram: 'turn',
    rows: [
      { badge: '1', head: 'MOVE', lines: [`Walk up to ${RULES.moveRange} steps.`, 'Click a bright square or use the', `arrow keys. A diagonal costs ${RULES.moveRange}.`] },
      { badge: '2', head: 'DIG', lines: ['Dig the square you stand on.', 'Press DIG HERE! (or Space).', 'Already dug? Move to a new square.'] },
      { badge: 'P', head: 'Nothing to do?', lines: ['Press SKIP (P) to end your turn.'] },
    ],
  },
  {
    id: 'treasure', title: 'What is under the ground?', diagram: 'treasure',
    rows: [
      { icon: 'coin', head: 'Coin', lines: [`Worth ${RULES.coinValue} point.`] },
      { icon: 'gem', head: 'Gem', lines: [`Worth ${RULES.gemValue} points!`] },
      { icon: 'sand', head: 'Sand', lines: ['Just sand. Try again next turn!'] },
      { icon: 'grapple', head: 'Power-ups', lines: ['Detector, bomb, boots, hook, glove.', 'Keep them, then use them when you', 'want. Using one is free!'] },
    ],
  },
  {
    id: 'chests', title: 'The key and the chests', diagram: 'chests',
    rows: [
      { icon: 'key', head: 'The key', lines: ['Dig it up to carry it. Only the', 'key holder can open the locked chest.'] },
      { icon: 'lockedChest', head: 'Locked chest', lines: [`Worth ${RULES.lockedChestValue} points! Needs the key.`] },
      { icon: 'chest', head: 'Plain chest', lines: [`Worth ${RULES.plainChestValue} points. No key needed.`] },
      { badge: '!', head: 'Be still to open it', lines: ['Walk onto a chest on one turn.', 'Dig it open on your NEXT turn.'] },
    ],
  },
  {
    id: 'steal', title: 'Stealing the key', diagram: 'steal',
    rows: [
      { badge: 'T', head: 'Steal it!', lines: ['End your move right next to the', 'key holder, then press STEAL KEY!', '(or T). Corners count as next to.'] },
      { icon: 'shield', head: 'Safe for a while', lines: [`A new holder is safe for their own`, `next ${RULES.stealProtectTurns} turns. Wait, then try again!`] },
      { icon: 'coin', head: 'The price', lines: ['Stealing is free, or costs 2 coins.', 'You pick that in the menu.'] },
    ],
  },
  {
    id: 'detector', title: 'Detector and bomb', diagram: 'detector',
    rows: [
      { icon: 'detector', head: 'Metal Detector (D)', lines: ['Tells you how close the key or a', 'chest is to the square you stand on.', `HOT: ${HOT} squares or less.`, `WARM: ${WARM} or less. COLD: far.`] },
      { icon: 'bomb', head: 'Bomb (B)', lines: ['Blows up your whole row! Coins, gems', 'and power-ups are yours. The key and', 'chests pop out, ready to dig. It also', 'smashes boulders.'] },
    ],
  },
  {
    id: 'boots', title: 'Speed boots', diagram: 'boots',
    rows: [
      { icon: 'boots', head: 'Boots (S)', lines: [`Walk ${RULES.bootsBonus} extra steps (${boots} in all)`, 'for one turn.', 'Press S to see the orange squares', 'only boots can reach.'] },
      { badge: '?', head: 'Not wasted!', lines: ['The boots are only used up if you', 'walk onto an orange square. Press S', 'again to save them for later.'] },
    ],
  },
  {
    id: 'hook', title: 'Grappling hook', diagram: 'hook',
    rows: [
      { icon: 'grapple', head: 'Hook (G): ZIP!', lines: [`Fly up to ${RULES.grappleSelf} squares in a straight`, 'line. It costs no steps, but boulders', 'and sinkholes stop it.'] },
      { badge: 'G', head: 'Hook: GRAB!', lines: [`Key holder up to ${RULES.grappleGrab} squares away in a`, 'straight line? Grab the key from', 'them! Not while it is protected.'] },
      { badge: '?', head: 'How to throw it', lines: ['Press G, then click a lit square or', 'press an arrow key. Esc cancels.', 'You only get one throw per hook.'] },
    ],
  },
  {
    id: 'glove', title: 'Push glove', diagram: 'steal',
    rows: [
      { icon: 'glove', head: 'Glove (F): PUSH!', lines: [`Next to a player? Shove them ${RULES.gloveShove} squares`, 'away. It ends your turn.'] },
      { icon: 'key', head: 'Key falls out!', lines: ['If the key holder is not safe, the', 'key drops where they stood. Walk', 'onto it to pick it up!'] },
      { badge: 'zZ', head: 'Dizzy!', lines: ['A pushed player cannot walk on', 'their next turn. They can still dig.'] },
      { badge: '=', head: 'Chests are shared', lines: ['The key holder can stand on a chest', 'even if a rival is on it.'] },
    ],
  },
  {
    id: 'hazards', title: 'Rocks, mud and sinkholes', diagram: 'hazards',
    rows: [
      { terrain: 'rock', head: 'ROCK', lines: ['A big boulder blocks the way.', 'Walk around it, or use a bomb!'] },
      { terrain: 'mud', head: 'MUD 2', lines: [`Walking onto mud costs ${RULES.mudCost} steps.`] },
      { terrain: 'hole', head: 'HOLE', lines: ['Walk across a sinkhole, but you', 'cannot stop or dig on it.'] },
      { badge: ':)', head: 'Nothing hurts!', lines: ['Nobody loses coins to hazards.'] },
    ],
  },
];

export const PAGE_INDEX = Object.fromEntries(PAGES.map((p, i) => [p.id, i]));

// The first time you dig up each power-up, a card explains it (and links to its help page).
export const TIPS = {
  detector: { page: 'detector', lines: ['Press D on your turn.', 'It says HOT, WARM or COLD:', 'how close the key or a chest is', 'to the square you stand on.'] },
  bomb: { page: 'detector', lines: ['Press B on your turn.', 'Your whole row goes boom!', 'Coins and gems are yours,', 'and boulders get smashed.'] },
  boots: { page: 'boots', lines: ['Press S to see the orange squares.', `Walk to one and you get ${RULES.bootsBonus} extra`, 'steps for that turn!'] },
  glove: { page: 'glove', lines: ['Press F next to a player.', `They slide ${RULES.gloveShove} squares and get dizzy.`, 'A key holder drops the key!', 'Walk onto the key to take it.'] },
  grapple: { page: 'hook', lines: ['Press G, then pick a lit square.', `ZIP up to ${RULES.grappleSelf} squares in a line,`, `or GRAB the key from a player`, `up to ${RULES.grappleGrab} squares away!`] },
};
