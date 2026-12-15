import { classify, isMistake, lossOf } from './classifier.ts';
import { drillFrom } from './drills.ts';
import { finalScore, pliesOf } from './game.ts';
import { accuracy } from './ratings.ts';
import type { Analysis, Drill, Engine, Game, Mistake, Review, ReviewedMove } from './types.ts';

const mistakeFrom = (gameId: string, m: ReviewedMove, now: number): Mistake | null => (isMistake(m.classification)
  ? { id: `${gameId}-${m.ply}`, gameId, ply: m.ply, classification: m.classification, createdAt: now } : null);

export interface ReviewResult { review: Review; mistakes: Mistake[]; drills: Drill[] }

export async function analysePosition(engine: Pick<Engine, 'analyse'>, fen: string, deep = false): Promise<Analysis> {
  const over = finalScore(fen);
  return over ? { score: over, line: [], depth: 0 } : engine.analyse(fen, { deep });
}

/** Judges one move from the analyses on either side of it. */
export function judge(m: Pick<ReviewedMove, 'colour' | 'uci'>, before: Analysis, after: Analysis) {
  const playedBest = before.best === m.uci || ('won' in after.score && after.score.won === m.colour);
  return {
    before, after,
    classification: classify(before.score, after.score, m.colour, playedBest),
    loss: playedBest ? 0 : lossOf(before.score, after.score, m.colour),
  };
}

/** Runs the Engine over a Game. Mistakes and Drills are the learner's only. */
export async function reviewGame(
  game: Game, engine: Pick<Engine, 'analyse'>, now: number,
  onProgress: (done: number, total: number) => void = () => {}, signal?: AbortSignal,
): Promise<ReviewResult> {
  const plies = pliesOf(game.pgn);
  const total = plies.length + 1;
  const analyses: Analysis[] = [];
  for (const fen of [plies[0]?.fenBefore, ...plies.map((p) => p.fenAfter)]) {
    if (!fen) continue;
    signal?.throwIfAborted();
    analyses.push(await analysePosition(engine, fen));
    onProgress(analyses.length, total);
  }
  const moves: ReviewedMove[] = plies.map((p, i) => ({ ...p, ...judge(p, analyses[i], analyses[i + 1]) }));
  const mine = moves.filter((m) => m.colour === game.colour);
  return {
    review: { gameId: game.id, moves, accuracy: { w: accuracy(moves, 'w'), b: accuracy(moves, 'b') }, createdAt: now },
    mistakes: mine.flatMap((m) => mistakeFrom(game.id, m, now) ?? []),
    drills: mine.flatMap((m) => drillFrom(game.id, m, now) ?? []),
  };
}

/**
 * Puts a deeper verdict on one move into its Review. The returned Mistake and
 * Drill are what should now exist: earlier Theme and practice history are kept,
 * and null means the move no longer earns one.
 */
export function recheck(
  game: Game, review: Review, ply: number, before: Analysis, after: Analysis, now: number,
  old: { mistake?: Mistake; drill?: Drill } = {},
): { review: Review; mistake: Mistake | null; drill: Drill | null } {
  const moves = review.moves.map((m) => (m.ply === ply ? { ...m, ...judge(m, before, after) } : m));
  const move = moves[ply - 1], learner = move.colour === game.colour;
  const mistake = learner ? mistakeFrom(game.id, move, now) : null, drill = learner ? drillFrom(game.id, move, now) : null;
  return {
    review: { ...review, moves, accuracy: { w: accuracy(moves, 'w'), b: accuracy(moves, 'b') } },
    mistake: mistake && { ...mistake, ...old.mistake, classification: move.classification },
    drill: drill && { ...drill, ...old.drill, best: drill.best },
  };
}
