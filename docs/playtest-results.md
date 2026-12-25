# Bot playtest results (move 2, boots preview, chest needs a still turn, hazards)

Run with `node scripts/playtest.js --games 10000 --levels 10` (raw numbers: `playtest-results.json`, console output: `playtest-output.txt`). Move range comparison: `node scripts/playtest.js --tune --games 3000` (`playtest-tuning.json`, `playtest-tuning.txt`).

Rules tested: a turn is **move up to 2 steps, then dig where you stand** (or steal, or skip); steal only within **1 square** of the key holder; a steal ends the thief's turn; **opening the locked chest needs a still turn** (arrive on one turn, dig on the next); a new holder is protected for **their own next 2 turns**; boots (+2 steps, shown as a preview and only spent if you walk to a boots-only square), a grappling hook, and **hazards**: boulders (block everything, a bomb smashes them), mud (costs 2 steps to enter) and sinkholes (can be crossed, never stopped on). Hazards per level: 2 boulders, 2 mud, 2 sinkholes, plus 1 of each from level 4, plus 1 boulder with 4 players. Board 7x5 for 2 or 3 players and 9x6 for 4. 10 levels.

"Random" bots pick a random square they can reach and dig it, steal when next to the holder, use power-ups 30% of the time, and a key holder standing on a found chest opens it (and now and then walks to it). "Greedy" bots walk to visible chests and keys, chase the holder, bomb the densest row and use detectors, planning around boulders, mud and sinkholes. After 8 turns in a row with no dig a greedy bot wanders like a random one (a stalemate breaker). Both only use information a human could see.

## Round 4 re-run (2026-12-25): key kept away from the locked chest, unlocked chest takes 2 or 3 digs
`node scripts/playtest.js --games 400` (the CI run) passes with Monsters off and on: 0 stuck games, 0 endless chases, 0 broken protections. The 10,000-game tables below were not re-run.
- Games are longer: with all-greedy bots and Monsters off, 2 players average 138 turns (was 113 before this change), and other player counts are up by about 30%.
- The unlocked chest still ends most levels in bot games. In 100 games per row with Monsters on it ended 76 to 84% of levels with greedy bots (was 77 to 88%) and 89 to 95% with random bots (was 88 to 95%). Bots do not contest a half-dug chest much, so judge this from live play.
- Bot fixes this needed: a bot standing on a half-dug chest keeps digging; bots take a trap or pad before shuffling sideways forever; after 20 turns with no dig, random play digs instead of stealing and the key holder heads straight for the chest.

## Round 3 re-run (2026-12-23): teleport pads, traps, shield, crystal golem, one-punch plants
`node scripts/playtest.js --games 400` passes with Monsters off and on: 0 stuck games, 0 endless chases, 0 broken protections, and 0 of 24,000 audited levels with an unreachable square (the audit now covers pads and traps too). Seat win rates sit within the usual noise for 400 games (a few rows land 3 to 5 points off, which the 10,000-game runs above do not show).
What the bots found and what changed:
- A trap or pad that was the only way into a corner left bots stuck. The generator now needs every square reachable without stopping on a trap or a pad, and bots only step on them when nothing else moves them closer.
- A loose key lying on a pad could never be picked up (stepping on it zapped you away first). The pickup now happens before the zap.
- A guardian level crowded with power-ups could end up with only one sword; a power-up now gives way so there are always enough swords.
- Random bots dithered next to the chest for 40+ turns in rare games, so a random key holder now heads for a found chest 60% of the time instead of 40%.

## Level audit (every level of every board)
12,000 levels (400 seeds x 10 levels x 2, 3 and 4 players), 101,200 hazard squares: **0 levels** with a square you cannot get to by walking turn after turn from every start pad, and 0 with the key, a chest or any loot under a boulder or sinkhole. The generator refuses any hazard that would wall off a corner (for example two sinkholes in a row can need a 3-step walk).

## Fairness: random bots, 10,000 games per row
| Players | Steal | First-player win rate (target) | Seat win rates | Worst seat gap | Avg steals | Avg turns | Stuck | Endless chases (40+ turns, no dig) | Longest dry streak | Protection broken | Pass |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 | free | 50.0% (50.0%) | 50.0 / 50.0 | 0.0 pts | 3.38 | 135 | 0 | 0 | 24 | 0 | yes |
| 2 | 2 coins | 49.7% (50.0%) | 49.7 / 50.3 | 0.3 pts | 3.30 | 134 | 0 | 0 | 24 | 0 | yes |
| 3 | free | 34.2% (33.3%) | 34.2 / 33.1 / 32.8 | 0.9 pts | 3.92 | 135 | 0 | 0 | 22 | 0 | yes |
| 3 | 2 coins | 34.1% (33.3%) | 34.1 / 33.3 / 32.6 | 0.8 pts | 3.76 | 135 | 0 | 0 | 22 | 0 | yes |
| 4 | free | 25.7% (25.0%) | 25.7 / 25.6 / 24.6 / 24.1 | 0.9 pts | 4.36 | 208 | 0 | 0 | 27 | 0 | yes |
| 4 | 2 coins | 25.5% (25.0%) | 25.5 / 25.9 / 24.3 / 24.3 | 0.9 pts | 4.24 | 208 | 0 | 0 | 24 | 0 | yes |

60,000 games, every seat within 3 points of its fair share (the worst is 0.9 points), 0 stuck, 0 endless chases, 0 broken protections.

## Skill vs luck: one greedy bot (seat 0) vs random bots, and all-greedy games
| Players | Steal | Greedy win rate | Fair share | All-greedy seat-0 win rate | All-greedy worst seat gap | Steals/game | Hooks/game | Boots/game | Stuck | Chases | Protection broken |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 | free | 80.0% | 50.0% | 51.1% | 1.1 pts | 5.83 | 1.32 | 2.14 | 0 | 0 | 0 |
| 2 | 2 coins | 80.5% | 50.0% | 52.8% | 2.8 pts | 3.30 | 1.33 | 1.67 | 0 | 0 | 0 |
| 3 | free | 54.1% | 33.3% | 34.6% | 1.8 pts | 6.21 | 1.11 | 2.01 | 0 | 0 | 0 |
| 3 | 2 coins | 54.8% | 33.3% | 33.8% | 0.6 pts | 3.80 | 1.09 | 1.60 | 0 | 0 | 0 |
| 4 | free | 49.4% | 25.0% | 26.9% | 3.3 pts | 6.61 | 1.92 | 2.98 | 0 | 0 | 0 |
| 4 | 2 coins | 47.7% | 25.0% | 25.9% | 1.6 pts | 4.21 | 1.93 | 2.37 | 0 | 0 | 0 |

Skill still beats luck (the greedy bot wins far more than its share) but less than before hazards and move 2 (it won 66 to 92% last time), so a 6-year-old has a better shot. The one all-greedy seat gap over 3 points (4 players, free steal, 3.3 points) is from 2,500 games, where noise is about 1 point; it is not part of the pass rule and the same setting is fair with random bots.

## Move 2 against move 3 (all-greedy bots, free steal, 3,000 games per cell)
| Variant | Players | Avg turns | Steals/game | First-seat win rate | Worst seat gap | Longest dry streak | Endless chases | Stuck games |
|---|---|---|---|---|---|---|---|---|
| **move 2 (chosen)** | 2 | 120 | 5.96 | 50.8% | 0.8 pts | 16 | 0 | 0 |
| **move 2 (chosen)** | 3 | 124 | 6.22 | 34.4% | 1.2 pts | 15 | 0 | 0 |
| **move 2 (chosen)** | 4 | 176 | 6.66 | 26.7% | 1.8 pts | 19 | 0 | 0 |
| move 3 (old) | 2 | 116 | 6.31 | 51.7% | 1.7 pts | 9 | 0 | 0 |
| move 3 (old) | 3 | 118 | 6.26 | 34.4% | 1.1 pts | 10 | 0 | 0 |
| move 3 (old) | 4 | 165 | 6.55 | 26.2% | 1.4 pts | 12 | 0 | 0 |
| move 4 | 2 | 113 | 6.51 | 50.2% | 0.2 pts | 8 | 0 | 0 |
| move 4 | 3 | 115 | 6.29 | 35.2% | 1.8 pts | 8 | 0 | 0 |
| move 4 | 4 | 162 | 6.66 | 26.9% | 1.9 pts | 8 | 0 | 0 |
| no hazards (move 2) | 2 | 132 | 6.62 | 51.6% | 1.7 pts | 16 | 0 | 0 |
| no hazards (move 2) | 3 | 135 | 6.56 | 34.9% | 1.6 pts | 19 | 0 | 0 |
| no hazards (move 2) | 4 | 181 | 6.76 | 26.3% | 2.3 pts | 16 | 0 | 0 |
| steal range 2 | 2 | 122 | 7.42 | 51.8% | 1.8 pts | 34 | 0 | 0 |
| steal range 2 | 3 | 125 | 7.14 | 34.5% | 1.2 pts | 20 | 0 | 0 |
| steal range 2 | 4 | 176 | 7.47 | 25.3% | 0.4 pts | 20 | 0 | 0 |

Move 2 and move 3 are equally fair. Move 2 makes games about 3 to 7% longer and longer dry stretches (16 against 9 turns at most) but, with the new protection rule, no endless chases. The old 3-step game made grabbing the key back far too easy; the numbers cannot measure that feel, so it is for the live playtest.

## Balance decisions and what the bots found
- **Move 2.** Fair, no chases, and a steal now needs real planning because you cannot cross the board in one turn.
- **Steal protection counts the holder's own turns (2 of them).** The first version of move 2 kept "2 turns of anybody", and greedy bots then traded the key back and forth for hundreds of turns (220 of 300 two-player games hit the turn cap), because a thief who steals, walks to the chest and digs gives the other player a free steal-back every time. Counting only the holder's turns gives a thief exactly "walk to the chest, then dig". Chests the holder digs up themselves still give rivals a turn to reply, which is what the playtest feedback asked for.
- **Hazards never hide treasure or cut the board.** Boulders and sinkholes sit on empty squares only; the generator rejects any placement that leaves a square unreachable turn by turn. The bots found three real cases while this was built: a corner reachable only through two sinkholes, mud that is cheap to leave and dear to enter (so "closer" was not always closer), and random bots that never opened a chest now that it needs a still turn. All three are fixed and covered by the level audit.
- **Steal range 1 stays.** Range 2 no longer makes endless chases with the holder-turn protection (longest dry stretch 34), but it adds steals and key swapping, so 1 stays the simple choice.
- **Hazards cost a little time, not fairness.** With hazards games are 3 to 9% shorter in turns than without (120 against 132 turns for 2 players, 176 against 181 for 4), because boulders and sinkholes remove diggable squares, and every seat stays within 1.8 points.

## Pass criteria
- First-player win rate and every seat within 3 points of 1/players with random bots: **pass in all 6 settings**.
- No stuck games: **pass**, 0 of 60,000 random-bot games hit the turn cap (and 0 in all greedy runs).
- No endless chases (40 turns without a dig): **pass**, the longest stretch was 27 turns with random bots and 20 with greedy bots in the skill check.
- No unreachable squares: **pass**, 0 of 12,000 audited levels.
- Steal protection never broken: **pass**, 0 violations, checked inside the simulator on every steal plus an independent audit test.


## Stage 1 (push glove, loose key, shared chest square), 3,000 games per row
Run with `node scripts/playtest.js --games 3000 --levels 10`. Raw numbers: `playtest-results.json`, console: `playtest-output.txt`.

- **Random bots, all 6 settings pass:** every seat within 3 points of fair, 0 stuck games, 0 endless chases, 0 broken protections, 0 of 12,000 audited levels with an unreachable square.
- **Skill still beats luck:** one greedy bot wins 49 to 80% against random bots (fair share 25 to 50%). The glove is used about 0.4 to 0.7 times per game.
- **What the bots found:** the first version let the player who picked up a loose key take it with no protection. With free glove pushes and a 2-coin steal, two greedy bots pushed the key back and forth for 50 turns (limit 40). A key picked up from the ground is now protected for 2 of the holder's turns like after a steal, and the chase is gone (longest dry stretch 31).
- **Key slowdown (`RULES.holderSlow`, built but OFF):** with the key holder walking 1 step fewer, 400 all-greedy games gave more steals (7.1 against 5.5 for 2 players) and longer games (131 against 123 turns), so it makes the chase busier, not calmer. It stays off unless live play says the holder is too slippery.
- **Chest sitting** is fixed by rule: the key holder may stand on a found locked chest even if a rival is on it. Covered by `test/glove.test.js`.


## Stage 3 to 6 (ambient critters, snapping plants, key thief, monsters, guardian, sword and net), 5,000 games per row
Run with `node scripts/playtest.js --games 5000 --critters both --json docs/playtest-results.json`. Console: `playtest-output.txt`. Tuning: `node scripts/playtest.js --tune --games 1500` (`playtest-tuning.txt`, `playtest-tuning.json`).

- **Monsters off is unchanged:** every row passes, 0 stuck games, 0 endless chases (longest dry stretch 31).
- **Monsters on, all rows pass:** every seat within 3 points of fair, 0 stuck, 0 chases (longest dry stretch 33), 0 broken protections. Level audit: 12,000 levels, 18,800 plants, 8,800 monsters and 2,400 guarded levels, 0 unreachable squares, buried treasure or misplaced critters.
- **Games stay about the same length** (same seeds, free steal):

| bots | players | turns off to on | change | thief grabs key | key taken back | thief dropped it | guardian beaten / bored |
|---|---|---|---|---|---|---|---|
| greedy | 2 | 120 to 121 | +1.3% | 39.1% | 95.2% | 16.2% | 0.75 / 0.06 |
| greedy | 3 | 124 to 125 | +1.1% | 22.1% | 91.1% | 7.0% | 0.69 / 0.03 |
| greedy | 4 | 174 to 179 | +3.0% | 18.3% | 92.9% | 5.4% | 0.75 / 0.01 |
| random | 2 | 138 to 144 | +3.9% | 47.2% | 44.2% | 24.3% | 0.10 / 0.31 |
| random | 3 | 140 to 141 | +0.9% | 28.0% | 50.5% | 9.9% | 0.09 / 0.12 |
| random | 4 | 218 to 218 | -0.1% | 24.5% | 49.5% | 9.3% | 0.12 / 0.15 |

- The thief shows up about 2.5 times per game; grubs grab 1.5 to 2.2 times and swipers 0.5 to 1.4 times per game.
- **Fairness gets no worse:** worst seat gap with all-greedy bots 0.6 to 0.2%, 1.9 to 0.8% and 2.9 to 0.6% (2, 3, 4 players).
- **What the bots found, all fixed:** monsters knocked onto chests, the thief stopping on treasure squares, the thief stealing the key back forever, a player shoved onto the loose key never picking it up, and monster stand-offs in corridors (endless chases of 40+ turns). Fixes: knockback and thief stops avoid treasure, the thief leaves after losing the key, pickup happens at turn start, and after 12 turns in a row with no dig the thief leaves and monsters nap (and stop blocking) until someone digs.
- **Tuning found almost nothing to change:** thief hold 2, 4 or 8 rounds, dash 2 or 4, a thief every level and guardian patience 4 or 16 all stay within noise and never make a stuck game or chase. Thief hold gives identical numbers because greedy bots retake the key straight away, so it stays a live-playtest question.
- **Not built on purpose:** the stage 2 bomb blast on players (waiting for a yes), and the hook pulling monsters.


## Stage 2 (bomb blast on players), 5,000 games per row
Players within 1 square of the bomber are blown back 1 square and are dizzy, and an unprotected holder drops the key (a cornered one drops it on a free neighbouring square). `playtest-output.txt` and `playtest-results.json` now hold this run, so the table above is from the run before the blast.

- **All rows pass, monsters off and on:** 0 stuck games, 0 endless chases, 0 broken protections.
- **Bombs do not decide games:** one greedy bot against random bots wins 78.7%, 56.9% and 49.1% (2, 3, 4 players, free steal, monsters off), against 79.6%, 57.4% and 50.4% without the blast.
- **Monsters on against off:** games are 0 to 4% longer, worst seat gap 1.6% at most.
