# Instructions for coding agents

The Big Dig is a browser game for a 6-year-old and a parent on one keyboard. Plain HTML, CSS and JavaScript (ES modules), drawn on a canvas. **No build step, no dependencies, no third-party anything.**

## Commands
- `npm test` runs the Node unit tests (`node --test`). Must pass before every commit.
- `npm run check` runs static checks: CSP meta tag, no inline scripts, no external URLs, pure logic files, no secrets.
- `npm run playtest -- --games 10000` runs bot fairness playtests (takes a few minutes; CI runs a short version).
- `npm run serve` serves the game at http://localhost:8080 (ES modules do not load from `file://`).
- `node scripts/browser-smoke.js` (optional, needs Chrome and the server running) plays a whole game in headless Chrome and saves screenshots.

## Architecture rules (do not break these)
1. **Game rules live in `src/logic.js` as pure functions**: they take a state and return a new state. Never mutate the input state. No DOM, canvas, audio, clock, `Math.random`, or Node APIs in `logic.js`, `biomes.js`, `rng.js`, `awards.js`, `bots.js`, `fx.js`, `ui.js`, `sim.js` (`npm run check` enforces this).
2. **Drawing code (`src/render.js`, `src/avatars.js`) only reads state.** It never changes it. What the screen tells the player (prompts, which buttons are on, where the hook may go) is decided by pure helpers in `src/ui.js`, tested in `test/ui.test.js`.
3. `src/main.js` is the only glue: menu, keyboard, animation loop, sounds. It may use `Math.random` only to pick a fresh seed.
4. Randomness comes from `src/rng.js` and a per-game `seed`, so the same seed rebuilds the same map. Each level is generated from `(seed, levelIndex)`.
5. Animations are staged in `main.js`: game state changes at once, but drawing uses the old state (`ui.anim.view`) until the dig reveal; any key skips the animation. Timing, messages and counters live in pure `src/fx.js` (tested in `test/fx.test.js`). Calm mode (menu checkbox or `R`) shortens everything and drops shaking.
6. All sound is synthesized in `src/audio.js` with Web Audio. No audio files, no streaming.
7. **Security**: the page sets a strict Content Security Policy in a `<meta>` tag (GitHub Pages cannot set headers). No inline scripts, no inline event handlers, no `style=` attributes in HTML, no `eval`, no CDNs, no external fonts or images. Do not loosen the CSP.
8. **The repo is public. Never commit secrets**, tokens, personal data, or children's real names. Default player names are "Player 1..4".
9. Kid-friendly: every level, sprite and sound must be friendly. Keep large icons with text labels, good contrast, and shapes as well as color.

## Changing rules or balance
- Constants are in `RULES` in `src/logic.js` (board size per player count, move range, boots bonus, hook reach, steal range, tile weights, chest values, steal protection turns, hazard counts and mud cost).
- After any rule change, add or update tests in `test/logic.test.js`, then re-run `npm run playtest` and update `docs/playtest-results.md`.
- Pass criteria: first-player win rate and every seat within 3 points of 1/players, no stuck games, no endless chase (40 turns in a row without a dig), steal protection never broken, and no unreachable square (the level audit at the top of the playtest). `npm run playtest -- --tune` compares move range, hazards, board size and steal range.

## Game rules, short version
- Players have a position on the board and start spread out on pre-dug start pads (nothing hidden there). Board: 7x5 for 2 or 3 players, 9x6 for 4.
- A turn has two parts. **Move**: up to 2 steps up/down/left/right (a diagonal costs 2), split over as many moves as you like; you can walk through other players but not stop on them. Then **one finishing action**: dig the square you stand on (Space), steal the key (T), or skip (P). Power-ups are free actions.
- You can only dig the exact square you stand on, and never an already dug square (move to a fresh one). If you cannot do anything useful the turn passes by itself.
- One shared key per level. Whoever holds it can open the locked chest. **Steal**: finish your move within 1 square of the key holder (diagonals count) and press T (free or 2 coins, set in the menu). A new holder is protected for their own next two turns (protection counts the holder's turns, not everybody's, so a thief always gets a walk to the chest plus a dig turn; counting every turn caused endless steal ping-pong at move 2).
- **Push glove** (F, ends your turn): shove a player within 1 square 2 squares away (stops at rocks, edge, players; never lands on a sinkhole). They are dizzy: 0 steps on their next turn (they can still dig). An unprotected key holder drops the key on the square they stood on (`state.looseKey`); ending a move there picks it up and gives 2 turns of protection (without protection two greedy bots ping-ponged it for 50 turns). The key holder may stand on a found locked chest even if a rival is on it (`sharesChest`). `RULES.holderSlow` (key holder loses steps) exists but is 0: it made games busier, not calmer. Roadmap for more: `docs/roadmap.md`.
- Power-ups: detector (D, hot/warm/cold for the square you stand on), bomb (B, clears your row), boots (S shows a preview: orange squares are only reachable with them; nothing is spent until you walk to one; +2 steps for that turn), grappling hook (G, one use: pull yourself up to 5 squares in a straight line for free, or grab the key from a holder up to 3 squares away in a straight line; ignores the 1-square rule but not the protection).
- **Chests need a still turn.** The key holder cannot walk onto a found locked chest and open it in the same turn: arrive on one turn, dig it on a later turn (`moved` flag in the state). A steal ends the thief's turn too, so nobody steals and runs.
- **Hazards** (`state.terrain`, from `generateLevel`; 2 boulders, 2 mud, 2 sinkholes per level, +1 each from level 4, +1 boulder with 4 players): ROCK blocks walking, the hook and digging, and a bomb in its row smashes it; MUD costs 2 steps to enter; HOLE can be crossed but never stopped on or dug. They sit only on empty squares (never start pads, the key or a chest), rocks are placed only where every other square stays reachable, and `cfg.hazards: false` turns them off (most unit tests do). Drawn with shapes and words (ROCK, MUD 2, HOLE), no animation. Bots plan with `turnDistance` / `walkDistance` and break stalemates with `state.idle`.
- Any chest opened ends the level; everyone keeps their money and drops to the next level, starting with the player after the one who opened the chest.
- Ladder: grass, dirt, stone, ores, then random middle biomes (no repeats), then a random finale (dragon hoard, crystal mine, or the impossible level).

## Critters and monsters (`src/critters.js`, behind `cfg.critters` / `cfg.friendly`)
- Menu switches: "Friendly critters" (`cfg.friendly`, drawing only) and "Monsters" (`cfg.critters`, game rules). `createGame` defaults both to off, so every older test and seed behaves as before; the menu turns both on. With `critters` off no random number is drawn differently, so the maps are identical.
- **Plants** are terrain (`'plant'` in `state.terrain`, from level 3). `routes` lets you step onto one but not through it, `moveTo` ends the rest of your turn (`snap` event), they sit on an undug `sand` tile and cannot be dug. The generator treats them as walls when checking that every square stays reachable. A bomb in the row or the glove (`gloveTargets` kind `'plant'`) removes one.
- **Everything else moves after the last player of a round** (`critterRound`, called from `endTurn` and from `settleTurn` when the last player is skipped). It is deterministic: its random numbers come from `(seed, level, round)`. Whatever a critter will do next round is stored in `plan` and drawn as an arrow, and the next round does exactly that (a test checks it).
  - **Key thief** (`state.thief`, at most one per level, `thiefUsed`): appears at an edge once the key is out (`keySpot`), dashes `thiefDash` squares toward the key, grabs a loose key or one from an unprotected holder next to it, flees, and gives up after `thiefHold` rounds or when cornered (key drops on the floor, it leaves). Anyone next to it can take the key back for free (`canStealFrom` / `steal` / `takeFromThief`; the hook too). Sword, glove and bomb make it drop the key and go dizzy; after losing the key it leaves (`leaving`).
  - **Monsters** (`state.monsters`, `grub` or `swiper`): one square a round toward the nearest player, never onto treasure squares. Reaching a player: a grub makes them `stunned` (no walking next turn), a swiper takes one power-up. Never coins, never the key. The monster then rests `monsterRest` rounds. Players cannot stop on a critter (`blockedByPlayer`).
  - **Guardian** (`state.guardian`, last 2 levels): on the locked chest. While it is there the chest cannot be dug (`canDigTile`, `dig` says `guarded`). Two hits (sword, bomb) on different turns; the level always hides `swordsForGuardian` swords; if it is still there `guardianPatience` rounds after its chest is found it gets bored and leaves, so no level can be stuck.
  - **Napping**: after `napAfter` turns in a row with no dig (`state.idle`), the thief leaves and monsters stop moving, stop blocking and stop attacking until somebody digs (`isNapping`). This is what keeps stand-offs from becoming endless chases.
- **Sword** (W) and **net** (E) only exist with Monsters on (the item slots and tile weights depend on `cfg.critters`). Sword: `swing`, ends your turn. Net: `throwNet`, free, slows a critter for `netSlow` rounds (it moves every other round). Targets come from `toolTargets`; the glove targets (`gloveTargets`) now also list plants, the thief and monsters, and `push` takes a player number or `pushArg(target)`.
- **Friendly critters** are decoration: `ambientCritters` / `ambientPos` (pure, deterministic from the seed and the clock) and `drawAmbient` in `render.js` draw them in the strip round the board, behind it. Calm mode freezes them.
- Level layout (`levelFeatures`, knobs in `RULES.critters`): thief from level 2 on 6 levels in 10, plants from level 3 (one more from level 6, one more with 4 players), monsters on the last 4 levels (more deeper and with 4 players), guardian on the last 2.
- Tests: `test/critters.test.js`. The level audit in `npm run playtest` also checks plants, monsters and the guardian's swords. `npm run playtest` runs the whole matrix with Monsters off and on and compares them (game length within 25%, thief steal rate, guardian fallback rate, no stuck games or endless chases).

## Controls and UI
- Keyboard: arrows step, Space digs, T steals, P skips, D/B/S/G power-ups, F glove, W sword and E net (Monsters on only). Mouse: click a lit square to walk there, then the big DIG HERE! button (or Space); clicking your own square also digs, but not right after a move click (double-click guard). Clicking a power-up on the active player's card uses it; the hook then asks for a lit square or an arrow key (Esc cancels).
- The board lights the squares you can reach (with their step cost) and dims the rest, shows a footstep path under the mouse, and shows the key holder's steal zone (red, blue when protected) with STEAL! on squares you can steal from. The bottom bar says what to do next. Power-up keys are shown on the cards and as a "Press B to use your Bomb!" prompt, not in the corner legend.
- Mouse and keyboard never need to be mixed up in a turn, but both work in the same turn.

## How to play help
- (Monsters have their own pages and first-time tip cards: plants, thief, monsters and guardian, plus the sword and net.)
- Pages and first-time tips are data in `src/help.js` (pure, numbers come from `RULES`, tested in `test/help.test.js`); drawing is in `src/helpdraw.js`. When you add a power-up, hazard or rule, add a row or page there and a tip in `TIPS`.
- Opened from the menu (HOW TO PLAY button) or in a game (H, ?, or the HELP button). While open, `help` in `main.js` swallows all input and the game and its clock are frozen. The first time a power-up is dug up in a page load, a tip card shows once.

## CI/CD
- `.github/workflows/ci.yml` runs checks and tests on every pull request and push to `main`.
- `.github/workflows/deploy.yml` deploys to GitHub Pages only on pushes to `main`, and only after CI passes. In the repo settings, set Pages source to "GitHub Actions".
