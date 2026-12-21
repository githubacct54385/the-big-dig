# The Big Dig

A digging game for a 6-year-old and a grown-up, one keyboard, 2 to 4 players. Take turns digging for coins, gems, power-ups, a shared key and treasure chests. Drop through grass, dirt, stone, ore mines and surprise biomes down to a finale, then collect trophies.

## How to play
1. **Pick your players.** 2 to 4 players share one keyboard (or mouse). Choose a name and an animal, how many levels, and whether stealing the key is free.
2. **Move, then dig.** On your turn, walk up to 2 squares to a bright square, then dig the square you stand on. Every square hides something: a coin, a gem, a power-up, the shared key, a treasure chest, or just sand.
3. **Find the key, open the chest.** One player holds the key at a time and other players can steal it by standing next to them. Carry it to the locked chest and dig the chest on a still turn to open it.
4. **Drop to the next level.** Opening the locked chest sends everyone down to a new biome, from grass to dirt, stone, ore mines, surprise biomes and a finale.
5. **Win trophies.** The player with the most coins at the end wins, and everyone collects fun trophies.

## Screenshots

### Set up a game
![The menu: choose 2 to 4 players, animals, number of levels and the key-stealing rule](docs/screenshots/menu.png)

### The board
Bright squares show where you can walk, and the number is the steps it costs. Grey rocks block the way, mud costs 2 steps, and holes can be crossed but not stopped on. Nothing hurts and nobody loses coins.

![Level 1 board with bright move squares plus rocks, mud and holes](docs/screenshots/board.png)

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
| T, or the STEAL KEY! button | Steal the key when you are within 1 square of the holder |
| P, or the SKIP button | End your turn without digging |
| D / B / G, or click the power-up on your card | Detector / Bomb / Grappling hook (free, before you dig) |
| S, or click the boots | Show how far the speed boots take you (orange squares). Press again to cancel. Boots are only used up if you walk to an orange square |
| H, or the HELP button | How to play (pictures for every power-up and hazard). The game waits while it is open |
| M / N | Music on or off / sounds on or off |
| Esc (twice) | Stop the game |

Each turn you **move, then dig where you stand**. Bright squares show where you can walk (the number is the steps it costs). Stand next to the player with the key to steal it. **Hazards** (nothing hurts and nobody loses coins): a grey ROCK blocks the way until a bomb smashes it, MUD costs 2 steps to walk onto, and a HOLE can be walked across but you cannot stop on it. A chest needs a still turn: walk onto it, then dig it on your next turn. A grappling hook lets you zip across the board or grab the key from up to 3 squares away.

## Develop
No install, no build. `npm test`, `npm run check`, `npm run playtest`. See `agents.md` for the architecture rules and `docs/` for playtest results and the live-playtest feedback log template.

## Seeds
Every game has a seed (shown top right in the game). Put `?seed=1234` in the URL, or type it in the menu, to rebuild the same maps.
