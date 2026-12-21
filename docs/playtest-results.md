# Bot playtest results (first version)

Run with `node scripts/playtest.js --games 10000 --levels 10` (raw numbers: `playtest-results.json`, console output: `playtest-output.txt`).
Settings: 7x5 board, 10 levels, steal protection 2 turns. "Random" bots dig a random legal square. "Greedy" bots open visible chests, grab the key, steal when it helps, use bombs on the emptiest row and use detectors to guide digs. Both only use information a human could see.

## Fairness: random bots, 10,000 games per row
| Players | Steal | First-player win rate (target) | Seat win rates | Avg steals | Avg turns | Avg total coins | Stuck | Protection broken | Pass |
|---|---|---|---|---|---|---|---|---|---|
| 2 | free | 50.7% (50.0%) | 50.7 / 49.3 | 1.60 | 153 | 172 | 0 | 0 | yes |
| 2 | 2 coins | 50.4% (50.0%) | 50.4 / 49.6 | 1.57 | 153 | 169 | 0 | 0 | yes |
| 3 | free | 34.8% (33.3%) | 34.8 / 33.2 / 31.9 | 2.18 | 157 | 170 | 0 | 0 | yes |
| 3 | 2 coins | 34.2% (33.3%) | 34.2 / 33.4 / 32.3 | 2.11 | 157 | 166 | 0 | 0 | yes |
| 4 | free | 27.0% (25.0%) | 27.0 / 25.1 / 24.1 / 23.8 | 2.64 | 159 | 168 | 0 | 0 | yes |
| 4 | 2 coins | 26.9% (25.0%) | 26.9 / 25.2 / 24.0 / 23.9 | 2.52 | 159 | 164 | 0 | 0 | yes |

Ties split the win evenly. First-player advantage comes only from digging first on level 1; later levels start with the player after whoever opened the last chest.

## Skill vs luck: one greedy bot (seat 0) vs random bots
| Players | Steal | Greedy win rate | Fair share | All-greedy seat-0 win rate | Greedy avg steals/game |
|---|---|---|---|---|---|
| 2 | free | 93.4% | 50% | 49.6% | 7.4 |
| 2 | 2 coins | 90.0% | 50% | 50.5% | 1.8 |
| 3 | free | 88.9% | 33.3% | 35.3% | 7.5 |
| 3 | 2 coins | 84.8% | 33.3% | 34.1% | 2.3 |
| 4 | free | 83.5% | 25% | 26.1% | 16.5 |
| 4 | 2 coins | 77.1% | 25% | 25.7% | 8.3 |

Skill matters a lot (the greedy bot wins far more than its share), and luck still matters (random bots still win 7 to 23% of games and the all-greedy games stay close to even). The greedy bot is a skilled adult stand-in. A 6-year-old plays closer to the random bot, so expect most of the skill edge to be small in real games. If live play shows the kid is crushed, the first knob to turn is making bombs/detectors rarer or making the locked chest worth less.

## What this says about the steal rule (open item)
Free steal makes the key change hands 3 to 4 times more often for skilled play (7 to 16 steals per game) than a 2-coin steal (2 to 8). With random play there is little difference. The bots cannot say which feels fairer to a 6-year-old, so the final choice stays with the live playtests. Hypothesis to test: 2 coins keeps stealing exciting without the key bouncing around constantly.

## Pass criteria
- First-player win rate within 3 points of 1/players: **pass in all 6 settings** (largest gap: 4 players, 2.0 points).
- No stuck games: **pass**, 0 of 60,000 random-bot games hit the turn cap (and 0 in the greedy runs).
- Steal protection never broken: **pass**, 0 violations. Checked inside the simulator on every steal event, plus an independent audit test.
