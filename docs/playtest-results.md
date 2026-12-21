# Bot playtest results (movement, steal range and grappling hook)

Run with `node scripts/playtest.js --games 10000 --levels 10` (raw numbers: `playtest-results.json`, console output: `playtest-output.txt`). Tuning run: `node scripts/playtest.js --tune --games 3000` (`playtest-tuning.json`, `playtest-tuning.txt`).

Rules tested: players have a position and start spread out on empty start pads; a turn is **move up to 3 steps, then dig where you stand** (or steal, or skip); steal only if you finish within **1 square** of the key holder (diagonals count); 2-turn steal protection; boots (+2 steps) and a grappling hook (5-square pull, or grab the key from 3 squares away, not through protection). Board 7x5 for 2 or 3 players and 9x6 for 4. 10 levels.

"Random" bots pick a random square they can reach, dig it, steal when they are next to the holder, and use power-ups 30% of the time. "Greedy" bots walk to visible chests and keys, chase the key holder when stealing is worth it (using boots or the hook if that gets them there), bomb the densest row and use detectors. Both only use information a human could see.

## Fairness: random bots, 10,000 games per row
| Players | Steal | First-player win rate (target) | Seat win rates | Worst seat gap | Avg steals | Avg turns | Stuck | Endless chases (40+ turns, no dig) | Longest dry streak | Protection broken | Pass |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 | free | 50.1% (50.0%) | 50.1 / 49.9 | 0.1 pts | 2.94 | 149 | 0 | 0 | 10 | 0 | yes |
| 2 | 2 coins | 50.3% (50.0%) | 50.3 / 49.7 | 0.3 pts | 2.89 | 149 | 0 | 0 | 10 | 0 | yes |
| 3 | free | 33.3% (33.3%) | 33.3 / 32.3 / 34.4 | 1.1 pts | 3.75 | 150 | 0 | 0 | 10 | 0 | yes |
| 3 | 2 coins | 33.5% (33.3%) | 33.5 / 31.9 / 34.6 | 1.4 pts | 3.63 | 150 | 0 | 0 | 9 | 0 | yes |
| 4 | free | 26.0% (25.0%) | 26.0 / 25.2 / 24.5 / 24.3 | 1.0 pts | 5.38 | 223 | 0 | 0 | 15 | 0 | yes |
| 4 | 2 coins | 25.5% (25.0%) | 25.5 / 25.5 / 25.1 / 23.9 | 1.1 pts | 5.22 | 222 | 0 | 0 | 18 | 0 | yes |

Ties split the win evenly. Every seat is within 3 points of its fair share, so neither the first mover nor any start corner is favoured with random play.

## Skill vs luck: one greedy bot (seat 0) vs random bots, and all-greedy games
| Players | Steal | Greedy win rate | Fair share | All-greedy seat-0 win rate | All-greedy worst seat gap | Steals/game | Hooks used/game | Boots used/game | Stuck | Chases | Protection broken |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 | free | 91.6% | 50.0% | 50.3% | 0.3 pts | 7.72 | 1.49 | 1.61 | 0 | 0 | 0 |
| 2 | 2 coins | 87.1% | 50.0% | 52.0% | 2.0 pts | 2.66 | 1.47 | 1.18 | 0 | 0 | 0 |
| 3 | free | 81.4% | 33.3% | 34.2% | 1.3 pts | 7.85 | 1.16 | 1.46 | 0 | 0 | 0 |
| 3 | 2 coins | 77.5% | 33.3% | 35.1% | 1.8 pts | 3.17 | 1.17 | 1.13 | 0 | 0 | 0 |
| 4 | free | 71.2% | 25.0% | 26.6% | 1.6 pts | 18.87 | 1.99 | 3.08 | 0 | 0 | 0 |
| 4 | 2 coins | 66.4% | 25.0% | 28.4% | 3.4 pts | 11.28 | 1.97 | 2.27 | 0 | 0 | 0 |

Skill still matters a lot (the greedy bot wins far more than its share) and luck still matters (the random bots still win between them 8 to 37% of games against one greedy bot). The greedy bot is a skilled adult stand-in; a 6-year-old plays closer to the random bot. All-greedy games keep each seat near its share (the 4-player games lean about 1 to 3 points toward seat 0, from digging first on level 1; noise at 2,500 games is about 1 point).

## Tuning: what the knobs do (all-greedy bots, free steal, 3,000 games per cell)
| Variant | Players | Avg turns | Steals/game | First-seat win rate | Worst seat gap | Longest dry streak | Endless chases | Stuck games |
|---|---|---|---|---|---|---|---|---|
| move 3 (chosen) | 2 | 121 | 7.68 | 50.9% | 0.9 pts | 13 | 0 | 0 |
| move 3 (chosen) | 3 | 123 | 8.01 | 33.2% | 0.2 pts | 9 | 0 | 0 |
| move 3 (chosen) | 4 | 187 | 18.59 | 28.0% | 3.0 pts | 20 | 0 | 0 |
| move 4 | 2 | 119 | 7.76 | 51.5% | 1.5 pts | 7 | 0 | 0 |
| move 4 | 3 | 121 | 8.01 | 34.8% | 1.5 pts | 5 | 0 | 0 |
| move 4 | 4 | 185 | 20.13 | 26.4% | 1.4 pts | 17 | 0 | 0 |
| move 2 | 2 | 127 | 7.82 | 51.0% | 1.0 pts | 24 | 0 | 0 |
| move 2 | 3 | 130 | 8.33 | 34.6% | 1.3 pts | 15 | 0 | 0 |
| move 2 | 4 | 193 | 17.41 | 25.7% | 1.4 pts | 30 | 0 | 0 |
| steal range 2 | 2 | 121 | 8.58 | 50.6% | 0.6 pts | 372 | 2 | 2 |
| steal range 2 | 3 | 123 | 8.54 | 32.8% | 0.9 pts | 7 | 0 | 0 |
| steal range 2 | 4 | 191 | 21.57 | 27.0% | 3.1 pts | 16 | 0 | 0 |
| 4p board 7x5 | 2 | 121 | 7.68 | 50.9% | 0.9 pts | 13 | 0 | 0 |
| 4p board 7x5 | 3 | 123 | 8.01 | 33.2% | 0.2 pts | 9 | 0 | 0 |
| 4p board 7x5 | 4 | 140 | 15.98 | 27.1% | 2.1 pts | 12 | 0 | 0 |
| 4p board 8x6 | 2 | 121 | 7.68 | 50.9% | 0.9 pts | 13 | 0 | 0 |
| 4p board 8x6 | 3 | 123 | 8.01 | 33.2% | 0.2 pts | 9 | 0 | 0 |
| 4p board 8x6 | 4 | 178 | 18.74 | 27.3% | 2.3 pts | 17 | 0 | 0 |
| 3p board 8x6 | 2 | 121 | 7.68 | 50.9% | 0.9 pts | 13 | 0 | 0 |
| 3p board 8x6 | 3 | 155 | 9.00 | 34.8% | 2.9 pts | 9 | 0 | 0 |
| 3p board 8x6 | 4 | 187 | 18.59 | 28.0% | 3.0 pts | 20 | 0 | 0 |

Move range and steal range change every player count. The board rows only change the player count they name; the other counts in those rows are unchanged controls (same seeds, same numbers as the baseline).

## Balance decisions
- **Move range 3 stays.** Range 4 and range 2 are both fair, but range 2 lets chases drag on (longest stretch without a dig 24 to 30 turns, against 13 to 20 at range 3) and range 4 gives a little more key swapping with 4 players (20.1 steals a game against 18.6). Range 3 is the middle and is what the design asked for.
- **Steal range 1 stays, and 2 is a bad idea.** With steal range 2 the 2-player skilled games produced a real endless chase: one stretch of 372 turns with no dig, and 2 of 3,000 games hit the turn cap (stuck). Range 1 had 0 stuck games and 0 endless chases in every run.
- **4 players get a 9x6 board.** At 7x5 the 4-player game is cramped (140 turns, fewer steals, less room to run). 8x6 and 9x6 are equally fair; 9x6 keeps the digging density per player closest to the 2-player game (13.5 squares per player against 17.5), so it stays. 3 players stay on 7x5 (8x6 was no fairer and made games longer).
- **Start pads are empty.** Players start on dug sand squares, so nobody can open their first turn by digging a treasure that happened to be under their feet, and no seat gets a better start by map luck.
- **Power-ups.** Boots and the hook each turn up about 4 to 5 times per game and get used 1 to 3 times per game by greedy bots; the bots cannot say whether a human finds them fun, so that is for the live playtests.

## Pass criteria
- First-player win rate and every seat within 3 points of 1/players with random bots: **pass in all 6 settings**.
- No stuck games: **pass**, 0 of 60,000 random-bot games hit the turn cap (and 0 in the all-greedy runs).
- No endless chases (no stretch of 40 turns without a dig): **pass**, the longest stretch in the shipped rules was 18 turns with random bots and 23 with greedy bots.
- Steal protection never broken: **pass**, 0 violations. Checked inside the simulator on every steal, plus an independent audit test.
