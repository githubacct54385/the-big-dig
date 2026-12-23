# Roadmap: from a race to a race with a little danger (PvPvE), in stages

**What the game is about, in one sentence:** race your rival to dig up treasure and outwit them for the key. Every new thing has to serve that sentence. If it only adds rules, it waits.

Each stage ships on its own, behind a bot playtest (fairness, no stuck games, no endless chases) and a short live playtest with a real 6-year-old. We only start the next stage when the last one felt fun. Monsters get a menu switch ("Critters: on/off") from the first stage that adds one, so you can compare.

## Where we are
- **Stage 1** (key-chase fixes): shipped.
- **Stage 2** (bomb blast): built. Players within 1 square of the bomber are blown back 1 square and are dizzy, and a key holder drops the key (even a protected one, via `bombBreaksProtection`; steals, hook and glove still respect protection). The "one clear job for every power-up" part has no separate change.
- **Stages 3 to 6** (friendly critters, snapping plants, key thief, roaming monsters and guardian, sword and net): built together, behind two menu switches ("Friendly critters" and "Monsters"), and bot-tested (`docs/playtest-results.md`). Waiting for a live playtest. Differences from the table below:
  - The bomb stuns critters in its row and hits the guardian; it reaches players only when they are right next to the bomber (stage 2).
  - The hook can snatch the key from the thief, but it does **not** pull monsters next to you (it would drag you into their arms); the glove knocks them back instead.
  - Safety nets the bots asked for: the thief only gets one try per level and gives up after 4 rounds, a guardian that nobody can beat gets bored after 8 rounds once its chest is found, and after 12 turns in a row with no dig the monsters nap (and do not block the way) until somebody digs.

| Stage | What it adds | Why | Bot gate | Live question |
|---|---|---|---|---|
| **1. Key-chase fixes** (this PR) | Push glove (F): shove a neighbour 2 squares, they are dizzy next turn, an unprotected key holder drops the key on its square (a "loose key" anybody can walk onto, then it is protected like after a steal). The key holder may stand on a found chest even if a rival sits on it. A `holderSlow` knob (key holder walks 1 fewer step) is built but OFF. | Fixes the two things you hit: chest sitting and endless running with the key. | Fair seats, no stuck, no chase over 40 turns, protection never broken. | Did chest sitting stop being a problem? Was the push funny or annoying? Is the key holder still too slippery (try `holderSlow` 1)? |
| **2. Bomb blast and power-up jobs** | Bomb also stuns players within 1 square (they are dizzy, and a holder drops the key, same loose-key rule). Make every power-up have one clear job. | Gives the chaser a comeback, makes the bomb a decision. | Same gate, plus: bomb use does not decide games (greedy bot gap stays below the current level). | Did you ever want to bomb on purpose? Did it ever feel unfair? |
| **3. Friendly critters** | Harmless ambient critters per biome (butterflies on grass, big worms in mud). Pure decoration, never in the way. Menu switch. | Personality and a sense of going deeper, zero risk to fairness. | Level audit unchanged. | Does the board still read clearly? |
| **4. Snapping plants** | Stationary danger from the middle levels: step on one and you lose the rest of the turn (nothing is ever lost). Bomb or glove clears it. | First real "watch where you walk" moment. | Level audit: every square still reachable, no plant ever on a start pad, key or chest. | Did anyone get stuck behind plants? Was losing a turn OK for the 6-year-old? |
| **5. The key-thief critter** | At most one per level. When the key is out it dashes in, shows where it is heading one turn ahead, grabs a loose or carried key. Bomb, glove, hook or cornering it makes it drop the key. Everyone is on the same side against it. | The shared enemy that makes players team up for a moment. | Thief never decides a game alone: win rates stay within 3 points, no stuck games, thief steal rate under a target. | Did you laugh? Did it ruin a plan? |
| **6. Roaming monsters and the deep-level guardian** | Slow monsters on the deepest levels that move after all players, with a drawn arrow for their next move. They grab you for a turn or swipe a power-up, never coins or the key. A guardian sleeps on the last locked chest and needs two hits on different turns. Sword (one swing, adjacent) and net (slows a critter) join the power-ups. Bomb stuns, hook pulls them next to you, glove knocks them back. | The PvE part. Last because it changes the most. | Monster-off vs monster-on games: seats still fair, game length within 25%, no stuck games, no level the guardian makes unwinnable. | Is it still a game against each other, or only against monsters? |

## Playtest round 3 (2026-12-23 live call): fixes and three new tiles
Built together in one PR, from the live playtest (the Key Thief made players cooperate; turn changes, sound, visuals and level length were fine) and Alexander's go-ahead on the ideas from the call.
- **New:** teleport pads (a pair per level, end a move on one and pop out of the other), trap tiles (end your turn on one and skip your next turn) and a shield pickup (stops the key thief once while you hold the key).
- **Fixed:** a child stuck next to a plant for several turns (a snap no longer stuns the next turn, a plant cannot bite the same player two rounds in a row, and a glove punch now takes 1 hit, not 2); the screen now says why you cannot walk; the "your turn" banner is a slim strip at the top instead of covering the board; the second row of power-up slots stayed inside the card; the bow is aimed like the hook, shows its lines and an arrow flies; armor shows on your square; key badges (F, A, W, E, G) and a hint show what a power-up will hit; a crystal golem roams the Crystal Mine.
- **Live questions for the next playtest:** Are pads fun or confusing? Is a skipped turn on a trap OK for the 6-year-old? Is one punch for a plant too easy? Does the shield make the thief too weak?

## Rules we keep through every stage
- Nothing ever takes coins from a player. Monsters and hazards cost time or an item at worst.
- Every level stays fully walkable (the level audit in `npm run playtest`).
- Monsters and critters are friendly to look at and always telegraph what they will do next.
- Every new power-up or monster gets a help row and a first-time tip card in `src/help.js`.
- Bots only use what a human could see.

## What the bots cannot tell us
Bots answer "is it fair, can it get stuck". They cannot say "was it fun". After each stage, play 2 or 3 games and write what happened in `docs/feedback-log-template.md` (use the live playtest questions above). Decide the next stage from that, not from the bot numbers.
