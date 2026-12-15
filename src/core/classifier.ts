import type { Classification, Colour, Score } from './types.ts';

/**
 * Lichess's scale, read from source on 2026-12-14:
 *   winning chances: scalachess core/src/main/scala/eval.scala (WinPercent)
 *   cutoffs:         lila modules/tree/src/main/Advice.scala
 *   accuracy:        lila modules/analyse/src/main/AccuracyPercent.scala
 * Best and Good are ours: Best is the engine's move, Good is any other move
 * that Lichess would not flag.
 */
export const THRESHOLDS = {
  blunder: 0.3,
  mistake: 0.2,
  inaccuracy: 0.1,
  /** Centipawns: an already decided game softens a mate created or lost. */
  mateDecided: 999,
  mateNearlyDecided: 700,
} as const;

const MULTIPLIER = -0.00368208;

const pov = (n: number, side: Colour) => (side === 'w' ? n : -n);

/** Winning chances from -1 (lost) to +1 (won), from `side`'s point of view. */
export function winningChances(score: Score, side: Colour): number {
  const cp = 'cp' in score ? score.cp
    : 'mate' in score ? Math.sign(score.mate) * 1000
    : score.won === 'w' ? 1000 : -1000;
  const capped = Math.max(-1000, Math.min(1000, cp));
  return pov(2 / (1 + Math.exp(MULTIPLIER * capped)) - 1, side);
}

/** Winning chances given away by `side`'s move; never negative. */
export function lossOf(before: Score, after: Score, side: Colour): number {
  return Math.max(0, winningChances(before, side) - winningChances(after, side));
}

type MateState = 'mating' | 'mated' | null;
function mateState(score: Score, side: Colour): MateState {
  if ('cp' in score) return null;
  const good = 'mate' in score ? pov(score.mate, side) > 0 : score.won === side;
  return good ? 'mating' : 'mated';
}
const cpFor = (score: Score, side: Colour) => ('cp' in score ? pov(score.cp, side) : 0);

function soften(cp: number): Classification {
  if (cp > THRESHOLDS.mateDecided) return 'inaccuracy';
  if (cp > THRESHOLDS.mateNearlyDecided) return 'mistake';
  return 'blunder';
}

export function classify(before: Score, after: Score, side: Colour, playedBest: boolean): Classification {
  // The engine's own move is Best even if a later search changes its mind.
  if (playedBest) return 'best';
  const was = mateState(before, side);
  const now = mateState(after, side);
  if (now === 'mated' && was === null) return soften(-cpFor(before, side)); // mate created
  if (was === 'mating' && now !== 'mating') return soften(cpFor(after, side)); // mate lost
  if (was !== null || now !== null) return 'good';

  const loss = lossOf(before, after, side);
  if (loss >= THRESHOLDS.blunder) return 'blunder';
  if (loss >= THRESHOLDS.mistake) return 'mistake';
  if (loss >= THRESHOLDS.inaccuracy) return 'inaccuracy';
  return 'good';
}

export const isMistake = (c: Classification) => c === 'inaccuracy' || c === 'mistake' || c === 'blunder';

/** Lichess's per-move accuracy, 0 to 100. */
export function moveAccuracy(loss: number): number {
  if (loss <= 0) return 100;
  const winPercentLost = loss * 50;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * winPercentLost) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, raw));
}
