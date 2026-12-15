import type { Game } from './types.ts';

export interface Rung {
  rating: number;
  /** True where the rating is our estimate, not a Stockfish setting. */
  estimate: boolean;
  /** Chance of playing a random legal move instead of the engine's. */
  randomness: number;
  /** Stockfish's own rating limit. Its floor is 1320. */
  elo: number;
}

/**
 * Stockfish's weakest setting (Skill Level 0) is the same thing as UCI_Elo 1320
 * (search.h, struct Skill), so skill level alone cannot go lower. The low Rungs
 * mix in random legal moves. `randomness` comes from `npm run calibrate`; see
 * docs/adr/0002-low-rungs.md.
 */
export const LADDER: Rung[] = [
  { rating: 400, estimate: true, randomness: 0.65, elo: 1320 },
  { rating: 600, estimate: true, randomness: 0.46, elo: 1320 },
  { rating: 800, estimate: true, randomness: 0.28, elo: 1320 },
  { rating: 1000, estimate: true, randomness: 0.13, elo: 1320 },
  { rating: 1200, estimate: true, randomness: 0.04, elo: 1320 },
  { rating: 1320, estimate: false, randomness: 0, elo: 1320 },
  { rating: 1500, estimate: false, randomness: 0, elo: 1500 },
  { rating: 1700, estimate: false, randomness: 0, elo: 1700 },
  { rating: 1900, estimate: false, randomness: 0, elo: 1900 },
  { rating: 2100, estimate: false, randomness: 0, elo: 2100 },
];

export const FIRST_RUNG = 600;
const WINS_TO_MOVE_UP = 3;

export const rungOf = (rating: number): Rung =>
  LADDER.find((r) => r.rating === rating) ?? LADDER.find((r) => r.rating === FIRST_RUNG)!;

export const rungLabel = (r: Rung) => (r.estimate ? `~${r.rating}` : `${r.rating}`);

export const won = (g: Game) => g.result === (g.colour === 'w' ? '1-0' : '0-1');

/** The next Rung up after a run of rated wins on the current one, else null. */
export function promotion(games: Game[], current: number): Rung | null {
  const recent = games
    .filter((g) => g.source === 'ladder' && g.rated && g.result !== '*')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, WINS_TO_MOVE_UP);
  if (recent.length < WINS_TO_MOVE_UP || !recent.every((g) => g.rung === current && won(g))) return null;
  return LADDER.find((r) => r.rating > current) ?? null;
}
