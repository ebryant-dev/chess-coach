# 0002: Build the low Rungs from random moves

Status: proposed 2026-12-14; Bryant to judge by playing them

The PRD planned Rungs below 1320 on Stockfish's skill level. That can't work: in Stockfish's source (`search.h`, `struct Skill`), skill level 0 is the same setting as a 1320 rating limit, which is the floor.

So each Rung below 1320 plays a random legal move some of the time, and Stockfish's weakest move otherwise. `npm run calibrate` plays neighbouring Rungs against each other, and the odds in `src/core/ladder.ts` were set from those results to make the steps roughly even.

- The spacing is measured between engines. The labels are still guesses about human strength.
- The app remembers which moves were random, so the Coach can say so instead of inventing a reason.
- Random moves make an opponent that plays sensibly, then throws something away. A beginner's mistakes are more understandable than that. If it feels wrong, the alternative is choosing among plausible but weaker moves.
