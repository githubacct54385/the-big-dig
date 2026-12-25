# The Big Dig

A digging game for a 6-year-old and a grown-up, one keyboard, 2 to 4 players. Take turns digging for coins, gems, power-ups, a shared key and treasure chests. Drop through grass, dirt, stone, ore mines and surprise biomes down to a finale, then collect trophies.

## How to play
1. **Pick your players.** 2 to 4 players share one keyboard (or mouse). Choose a name and an animal, how many levels, whether stealing the key is free, and whether friendly critters and monsters are on.
2. **Move, then dig.** On your turn, walk up to 2 squares to a bright square, then dig the square you stand on. Every square hides something: a coin, a gem, a power-up, the shared key, a treasure chest, or just sand.
3. **Find the key, open the chest.** One player holds the key at a time and other players can steal it by standing next to them. Carry it to the locked chest and dig the chest on a still turn to open it. The key is never hidden right beside that chest (or the guardian who sleeps on it).
4. **Drop to the next level.** Opening the locked chest sends everyone down to a new biome, from grass to dirt, stone, ore mines, surprise biomes and a finale.
5. **Win trophies.** The player with the most coins at the end wins, and everyone collects fun trophies.

## Screenshots

### Set up a game
![The menu: choose 2 to 4 players, animals, number of levels, the key-stealing rule and the critter and monster switches](docs/screenshots/menu.png)

### The board
Bright squares show where you can walk, and the number is the steps it costs. Grey rocks block the way, mud costs 2 steps, and holes can be crossed but not stopped on. Two glowing **ZAP PADS** (joined by a dotted line) teleport you: end a move on one and you pop out of the other, keeping your remaining steps. A striped **TRAP** is fine to walk over, but if you END your turn on it you skip your next turn. Nothing hurts and nobody loses coins. Friendly critters (butterflies on grass, worms in dirt, bats in the mines...) wander round the edge of the board just for fun. (With Monsters on, the worms and butterflies become attackers instead.) Each player card has slots for the power-ups, with the key to press (with Monsters on there are ten, wrapped onto two rows that stay inside the card). When the turn passes to another player, a slim banner along the top names who is done and who is up (it never covers the squares you can move to), the screen edge glows in their colour, and a tab above the bottom bar always shows whose turn it is. If you cannot walk this turn (a bite, a push, a trap...), the screen says why. Whenever a power-up you hold can hit something, a yellow key badge (F, A, W, E, G) sits on that thing and a hint says what the key does.

![Level 1 board with bright move squares, a trap, a pair of ZAP PADS joined by a dotted line, rocks, mud and holes, and a butterfly beside the board](docs/screenshots/board.png)

### Dig and find out
A dig builds up a little suspense...

![A player digging, with dirt flying](docs/screenshots/dig-suspense.png)

...and then reveals what was hiding underground.

![A coin revealed after a dig](docs/screenshots/dig-reveal.png)

### Dig down to the next level
Opening the chest drops everyone to a new biome, 10 meters deeper.

![The descent animation announcing Level 2, Dirt Tunnels](docs/screenshots/descent.png)

### The award screen
At the end, the player with the most coins wins, and everyone gets trophies like Coin Collector, Gem Hunter and Key Master.

![The award screen with trophies and stats for each player](docs/screenshots/award.png)

### Critters and monsters
Turn on **Monsters** in the menu for a little danger. Nothing ever takes coins: a monster costs you a turn of walking or one power-up at worst, and everything it will do next is drawn as an arrow, so nothing is a surprise. Turn the switch off for the plain race.

- **Snapping plants** (from level 1): step on one and SNAP! Your turn is over (nothing else happens, you walk as normal next turn). Each round a plant also marks one or two squares next to it with a red **BITE!** (they change every round): stand on one when the round ends and you get bitten: no walking next turn (you can still dig, and the screen tells you why). A plant never bites the same player two rounds in a row. Clear a plant with a bomb in its row, an arrow, or one glove punch.

  ![A snapping plant with red BITE! squares and a yellow F and A badge showing what the glove and the bow can hit, a hint saying what the bomb does, and armor and a shield showing on the player's square](docs/screenshots/critters-plants.png)

- **The key thief** (a raccoon, on every level): once the key is out it dashes in, shows where it will be next round with a red arrow, and grabs a loose key or one held by a player who is not protected. It runs away, so everybody chases it: stand next to it and steal the key back (free), or make it drop it with the sword, glove, bomb, bow or hook. It gives up after a few rounds, and may sneak back once more on the same level. A **shield** held by the key holder stops its first grab: the thief bounces off, the shield breaks, and the thief runs off.

  ![The key thief with a red arrow showing where it will be next round](docs/screenshots/critters-thief.png)

- **Roaming monsters** (from level 1; more of them from level 3): slow, with a purple arrow for their next step. A **grub** holds you (no walking next turn, you can still dig), a **swiper** takes one power-up, a **worm** (dirt and swamp levels) tangles you so you only get 1 step next walk, and a **butterfly** (grass, ice and Impossible levels) blows you 2 squares away. The final levels add one **big** monster: a dragon in the Dragon's Hoard, a crystal golem in the Crystal Mine and a rainbow beast on the Impossible Level. It grabs you *and* swipes a power-up, then rests 2 rounds.
- **The chest guardian** (from level 3): sleeps on the locked chest. Hit it twice with swords or a bomb, on different turns, then open the chest.

  ![A crystal golem and a grub roaming the Crystal Mine, with ten power-up slots wrapped onto two rows on the player card](docs/screenshots/critters-monsters.png)

- **New power-ups with Monsters on**: the sword (W, one swing at something right next to you), the net (E, slows a critter for a few rounds; throwing it is free), the bow (A, aim it like the hook: lit lines show 3 squares in every direction, click a red target or press an arrow, an arrow flies and hits; ends your turn), armor (nothing to press, and it shows on your square: it blocks the next grab, bite, snap or glove push, then it breaks) and the shield (nothing to press: stops the key thief once while you hold the key).

  ![Aiming the bow: lit lines, the plant it would hit ringed in red and marked SHOOT!](docs/screenshots/critters-bow.png)
- If nobody has dug for 12 turns in a row, the thief gives up and the monsters nap until somebody digs, so a stand-off can never stop the game.

## Play
**Play now: https://githubacct54385.github.io/the-big-dig/**

Or run it locally:

```
npm run serve      # http://localhost:8080
```

(ES modules do not load from `file://`, so use the tiny server above or any static server.)

| Key or click | Action |
|---|---|
| Arrow keys, or click a bright square | Move (up to 2 steps a turn) |
| Space, or the DIG HERE! button | Dig the square you stand on (ends your turn) |
| T, or the STEAL KEY! button | Steal the key when you are within 1 square of the holder (or take it back from the key thief) |
| P, or the SKIP button | End your turn without digging |
| D / B / G, or click the power-up on your card | Detector / Bomb / Grappling hook (free, before you dig) |
| F | Push glove: shove a player (or a thief, a monster) next to you, or punch a snapping plant (one punch pulls it out). Ends your turn |
| W / E / A | Sword (one swing at a thief, monster or guardian next to you, ends your turn) / Net (slows a critter up to 2 squares away, free) / Bow (press A, then click a red target or press an arrow: one arrow at a critter or plant up to 3 squares away in a line, ends your turn). Armor and shield need no key. Only with Monsters on |
| S, or click the boots | Show how far the speed boots take you (orange squares). Press again to cancel. Boots are only used up if you walk to an orange square |
| H, or the HELP button | How to play (pictures for every power-up and hazard). The game waits while it is open |
| M / N | Music on or off / sounds on or off |
| Esc (twice) | Stop the game |

Each turn you **move, then dig where you stand**. Bright squares show where you can walk (the number is the steps it costs). Stand next to the player with the key to steal it. **Hazards** (nothing hurts and nobody loses coins): a grey ROCK blocks the way until a bomb smashes it, MUD costs 2 steps to walk onto, and a HOLE can be walked across but you cannot stop on it. **The bomb (B)** blows up your row, and also blows back any player right next to you: they cannot walk on their next turn, and if they hold the key they drop it (even while it is protected, the one thing that beats protection), ready for anyone to walk onto. The locked chest needs a still turn: walk onto it, then dig it on your next turn. The plain chest needs no key (4 coins) but is buried deep: it takes 2 or 3 digs, one per turn, and shows how many are left. The work stays in the ground, so if you walk away or get pushed off, somebody else can finish it and take the treasure. A grappling hook lets you zip across the board or grab the key from up to 3 squares away.

## Develop
No install, no build. `npm test`, `npm run check`, `npm run playtest`. See `agents.md` for the architecture rules and `docs/` for playtest results and the live-playtest feedback log template.

## Seeds
Every game has a seed (shown top right in the game). Put `?seed=1234` in the URL, or type it in the menu, to rebuild the same maps.
