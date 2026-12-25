// What the "How to play" pages and the first-time power-up tips say. Pure data (no DOM, canvas
// or clock) so it can be tested. Numbers come from RULES, so the help can never drift from the game.
import { RULES, HOT, WARM } from './logic.js';

const boots = RULES.moveRange + RULES.bootsBonus;
const C = RULES.critters;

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
      { icon: 'grapple', head: 'Power-ups', lines: ['Detector, bomb, boots, hook, glove,', 'sword, net, bow, armor, shield. Keep', 'them and use them when you want to.'] },
    ],
  },
  {
    id: 'chests', title: 'The key and the chests', diagram: 'chests',
    rows: [
      { icon: 'key', head: 'The key', lines: ['Dig it up to carry it. Only the', 'key holder can open the locked chest.'] },
      { icon: 'lockedChest', head: 'Locked chest', lines: [`Worth ${RULES.lockedChestValue} points! Needs the key.`] },
      { icon: 'chest', head: 'Plain chest', lines: [`Worth ${RULES.plainChestValue} points, no key. Buried`, `deep: it takes ${RULES.plainChestDigs.join(' or ')} digs.`] },
      { badge: '!', head: 'Be still to open it', lines: ['Walk onto the locked chest on one', 'turn. Dig it open on your NEXT turn.'] },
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
      { icon: 'bomb', head: 'Bomb (B)', lines: ['Blows up your row: loot is yours,', 'chests pop out, boulders break.', 'Neighbours fly back dizzy, and a', 'key holder drops it, even if safe!'] },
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
      { badge: 'zZ', head: 'Dizzy!', lines: ['Stars spin over a pushed or bombed', 'player. The screen says why: no', 'walking next turn, dig only.'] },
      { badge: '=', head: 'Chests are shared', lines: ['The key holder can stand on a chest', 'even if a rival is on it.'] },
    ],
  },
  {
    id: 'swordnet', title: 'Sword, net, bow, armor (monsters on)', diagram: 'swordnet',
    rows: [
      { icon: 'sword', head: 'Sword (W): one swing', lines: ['Hit a thief, monster or guardian next', `to you. Ends your turn. Dizzy ${C.monsterStun} rounds.`] },
      { icon: 'net', head: 'Net (E): SLOW!', lines: [`Throw it up to ${C.netReach} squares away. It moves`, `every other round for ${C.netSlow} rounds. Free!`] },
      { icon: 'bow', head: 'Bow (A): aim, shoot!', lines: [`Press A: lit lines show ${C.bowReach} squares.`, 'Click a red target or press an arrow.', 'Plants pop out. Critters get scared.'] },
      { icon: 'armor', head: 'Armor: one free hit', lines: ['Shows on your square. It blocks the', 'next grab, bite or push, then breaks.'] },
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
  {
    id: 'extras', title: 'Teleport pads, traps and shields', diagram: 'extras',
    rows: [
      { terrain: 'pad', head: 'ZAP PAD', lines: ['End a move on one and ZAP! You', 'pop out on its partner pad.', 'Your steps left are still yours.'] },
      { terrain: 'trap', head: 'TRAP', lines: ['Walk over it freely, but END your', 'turn on it and you skip your NEXT', 'turn. Nothing can be dug on it.'] },
      { icon: 'shield', head: 'Shield (monsters on)', lines: ['Hold the key with a shield and the', 'key thief bounces off, once.', 'Nothing to press.'] },
    ],
  },
  {
    id: 'plants', title: 'Snapping plants (monsters on)', diagram: 'plants',
    rows: [
      { icon: 'plant', head: 'Snapping plant', lines: ['Step on it and SNAP! Your turn is', 'over. Nothing is lost, and you', 'walk as normal next turn.'] },
      { badge: '!', head: 'It bites!', lines: ['Red BITE! squares show where it', 'bites: no walking next turn. It', 'cannot bite you twice in a row.'] },
      { icon: 'bomb', head: 'Bomb or arrow', lines: ['A bomb in its row blows it away.', 'So does one arrow (A, 3 squares).'] },
      { icon: 'glove', head: 'Glove it', lines: ['Stand next to it and press F.', `${C.plantHits === 1 ? 'One punch pulls' : C.plantHits + ' punches pull'} it out of the ground.`] },
    ],
  },
  {
    id: 'thief', title: 'The key thief (monsters on)', diagram: 'thief',
    rows: [
      { icon: 'thief', head: 'The key thief', lines: ['When the key is out it dashes in,', `${C.thiefDash} squares a round. A red arrow shows`, 'where it will be next round.'] },
      { icon: 'key', head: 'It grabs the key', lines: ['From a holder who is not safe, or', 'a loose key. Then it runs away.'] },
      { badge: 'T', head: 'Take it back!', lines: ['Stand next to it, press STEAL (T).', 'It is free, and then you are safe.'] },
      { badge: '!', head: 'Or make it drop it', lines: ['Sword, glove, bomb or hook work.', `It gives up after ${C.thiefHold} rounds.`, 'A SHIELD stops its first grab.'] },
    ],
  },
  {
    id: 'monsters', title: 'Monsters and the guardian', diagram: 'monsters',
    rows: [
      { icon: 'grub', head: 'Grub or worm', lines: ['A grub grabs: no walking next turn.', 'A worm tangles: only 1 step.'] },
      { icon: 'swiper', head: 'Swiper or butterfly', lines: ['A swiper swipes a power-up.', 'A butterfly blows you 2 squares.'] },
      { icon: 'dragon', head: 'Dragon, golem, beast', lines: ['The last level has a big one.', 'It grabs you AND swipes a power-up.'] },
      { icon: 'guardian', head: 'Guardian', lines: ['Sleeps on the locked chest. Hit it', `${C.guardianHits} times (sword W), on different`, 'turns. A bomb is a hit too.'] },
    ],
  },
];

export const PAGE_INDEX = Object.fromEntries(PAGES.map((p, i) => [p.id, i]));

// The first time you dig up each power-up, a card explains it (and links to its help page).
export const TIPS = {
  detector: { page: 'detector', lines: ['Press D on your turn.', 'It says HOT, WARM or COLD:', 'how close the key or a chest is', 'to the square you stand on.'] },
  bomb: { page: 'detector', lines: ['Press B. Your row goes boom!', 'Coins and gems are yours.', 'Neighbours fly back and drop the', 'key, even a protected one!'] },
  boots: { page: 'boots', lines: ['Press S to see the orange squares.', `Walk to one and you get ${RULES.bootsBonus} extra`, 'steps for that turn!'] },
  glove: { page: 'glove', lines: ['Press F next to a player.', `They slide ${RULES.gloveShove} squares and get dizzy.`, 'A key holder drops the key!', 'Walk onto the key to take it.'] },
  grapple: { page: 'hook', lines: ['Press G, then pick a lit square.', `ZIP up to ${RULES.grappleSelf} squares in a line,`, `or GRAB the key from a player`, `up to ${RULES.grappleGrab} squares away!`] },
  sword: { page: 'swordnet', lines: ['Press W next to a monster, the', 'key thief or a sleeping guardian.', 'Monsters get scared and dizzy.', `A guardian needs ${C.guardianHits} hits!`] },
  net: { page: 'swordnet', lines: ['Press E when a thief or monster', `is ${C.netReach} squares away or closer.`, 'It slows right down for a while.'] },
  bow: { page: 'swordnet', lines: ['Press A, then aim: lit lines are', `${C.bowReach} squares long. Click a red`, 'target or press an arrow. Ends turn.'] },
  armor: { page: 'swordnet', lines: ['Keep it! It blocks the next grab,', 'bite or push, then it breaks.', 'It shows on your square.'] },
  shield: { page: 'extras', lines: ['Keep it while you hold the key!', 'The key thief bounces off it once,', 'then the shield breaks.'] },
  plant: { page: 'plants', icon: 'plant', title: 'Look out! Snapping plants!', lines: ['Step on one and SNAP! Your turn is', 'over. Stay off the red BITE! spots.', 'Walk around it, bomb it, shoot it', `(A), or punch it with the glove (F).`] },
  thief: { page: 'thief', icon: 'thief', title: 'The key thief is here!', lines: ['It wants the key! The red arrow', 'shows where it goes next.', 'If it grabs it, stand next to it', 'and press T to take it back.'] },
  monster: { page: 'monsters', icon: 'grub', title: 'A monster is roaming!', lines: ['It moves after all the players.', 'The purple arrow shows its step.', 'A grab costs you a turn of walking,', 'a swipe costs one power-up.'] },
  guardian: { page: 'monsters', icon: 'guardian', title: 'A guardian sleeps here!', lines: ['The locked chest has a guardian.', `Hit it ${C.guardianHits} times with swords (W)`, 'on different turns, or bomb it.'] },
};
