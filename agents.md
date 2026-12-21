# Instructions for coding agents

The Big Dig is a browser game for a 6-year-old and a parent on one keyboard. Plain HTML, CSS and JavaScript (ES modules), drawn on a canvas. **No build step, no dependencies, no third-party anything.**

## Commands
- `npm test` runs the Node unit tests (`node --test`). Must pass before every commit.
- `npm run check` runs static checks: CSP meta tag, no inline scripts, no external URLs, pure logic files, no secrets.
- `npm run playtest -- --games 10000` runs bot fairness playtests (takes a few minutes; CI runs a short version).
- `npm run serve` serves the game at http://localhost:8080 (ES modules do not load from `file://`).
- `node scripts/browser-smoke.js` (optional, needs Chrome and the server running) plays a whole game in headless Chrome and saves screenshots.

## Architecture rules (do not break these)
1. **Game rules live in `src/logic.js` as pure functions**: they take a state and return a new state. Never mutate the input state. No DOM, canvas, audio, clock, `Math.random`, or Node APIs in `logic.js`, `biomes.js`, `rng.js`, `awards.js`, `bots.js` (`npm run check` enforces this).
2. **Drawing code (`src/render.js`, `src/avatars.js`) only reads state.** It never changes it.
3. `src/main.js` is the only glue: menu, keyboard, animation loop, sounds. It may use `Math.random` only to pick a fresh seed.
4. Randomness comes from `src/rng.js` and a per-game `seed`, so the same seed rebuilds the same map. Each level is generated from `(seed, levelIndex)`.
5. Animations are staged in `main.js`: game state changes at once, but drawing uses the old state (`ui.anim.view`) until the dig reveal; any key skips the animation. Timing, messages and counters live in pure `src/fx.js` (tested in `test/fx.test.js`). Calm mode (menu checkbox or `R`) shortens everything and drops shaking.
6. All sound is synthesized in `src/audio.js` with Web Audio. No audio files, no streaming.
7. **Security**: the page sets a strict Content Security Policy in a `<meta>` tag (GitHub Pages cannot set headers). No inline scripts, no inline event handlers, no `style=` attributes in HTML, no `eval`, no CDNs, no external fonts or images. Do not loosen the CSP.
8. **The repo is public. Never commit secrets**, tokens, personal data, or children's real names. Default player names are "Player 1..4".
9. Kid-friendly: every level, sprite and sound must be friendly. Keep large icons with text labels, good contrast, and shapes as well as color.

## Changing rules or balance
- Constants are in `RULES` in `src/logic.js` (grid size, tile weights, chest values, steal protection turns).
- After any rule change, add or update tests in `test/logic.test.js`, then re-run `npm run playtest` and update `docs/playtest-results.md`.
- Pass criteria: first-player win rate within 3 points of 1/players, no stuck games, steal protection (2 turns) never broken.

## Game rules, short version
- Turns pass after each dig (or steal). Space digs, arrows move the shovel, D uses a metal detector, B uses a bomb (items are free actions).
- One shared key per level. Whoever holds it can open the locked chest. Digging onto the key holder's square steals it (free or 2 coins, set in the menu). A new holder is protected for two turns.
- Any chest opened ends the level; everyone keeps their money and drops to the next level, starting with the player after the one who opened the chest.
- Ladder: grass, dirt, stone, ores, then random middle biomes (no repeats), then a random finale (dragon hoard, crystal mine, or the impossible level).

## CI/CD
- `.github/workflows/ci.yml` runs checks and tests on every pull request and push to `main`.
- `.github/workflows/deploy.yml` deploys to GitHub Pages only on pushes to `main`, and only after CI passes. In the repo settings, set Pages source to "GitHub Actions".
