# The Big Dig

A digging game for a 6-year-old and a grown-up, one keyboard, 2 to 4 players. Take turns digging for coins, gems, power-ups, a shared key and treasure chests. Drop through grass, dirt, stone, ore mines and surprise biomes down to a finale, then collect trophies.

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
