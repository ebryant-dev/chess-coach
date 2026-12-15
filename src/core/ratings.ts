import { won } from './ladder.ts';
import type { Colour, Game, ReviewedMove } from './types.ts';
import { moveAccuracy } from './classifier.ts';

const K = 32;

export function eloAfter(mine: number, theirs: number, score: 0 | 0.5 | 1): number {
  const expected = 1 / (1 + 10 ** ((theirs - mine) / 400));
  return mine + K * (score - expected);
}

/** Ladder rating from Rated games only, starting at the first Rung played. Null before any. */
export function ladderRating(games: Game[]): { rating: number; games: number } | null {
  const rated = games
    .filter((g) => g.source === 'ladder' && g.rated && !g.coachUsed && g.rung && g.result !== '*')
    .sort((a, b) => a.createdAt - b.createdAt);
  if (!rated.length) return null;
  let r = rated[0].rung!;
  for (const g of rated) r = eloAfter(r, g.rung!, g.result === '1/2-1/2' ? 0.5 : won(g) ? 1 : 0);
  return { rating: Math.round(r), games: rated.length };
}

/** Lichess ratings recorded on imported games, oldest first. */
export function lichessTrend(games: Game[]): number[] {
  return games
    .filter((g) => g.source === 'lichess' && g.myRating)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((g) => g.myRating!);
}

/** Mean per-move accuracy. Simpler than Lichess's volatility-weighted game figure. */
export function accuracy(moves: ReviewedMove[], side: Colour): number | null {
  const mine = moves.filter((m) => m.colour === side);
  if (!mine.length) return null;
  return mine.reduce((sum, m) => sum + moveAccuracy(m.loss), 0) / mine.length;
}

/**
 * A rough single-game rating from average winning chances lost (in percent).
 * The anchor points are a guess, not fitted to data: always label it rough.
 */
const ROUGH: [loss: number, rating: number][] = [[0, 2600], [1, 2300], [2, 2000], [4, 1600], [6, 1250], [9, 850], [14, 450], [25, 200]];
export function roughRating(moves: ReviewedMove[], side: Colour): number | null {
  const mine = moves.filter((m) => m.colour === side);
  if (mine.length < 10) return null;
  const loss = (mine.reduce((s, m) => s + m.loss, 0) / mine.length) * 50;
  const i = ROUGH.findIndex(([l]) => l >= loss);
  if (i === -1) return 200;
  if (i === 0) return 2600;
  const [l0, r0] = ROUGH[i - 1], [l1, r1] = ROUGH[i];
  return Math.round((r0 + ((loss - l0) / (l1 - l0)) * (r1 - r0)) / 50) * 50;
}
