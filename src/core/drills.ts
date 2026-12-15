import { winningChances } from './classifier.ts';
import type { Colour, Drill, ReviewedMove, Score } from './types.ts';

export const DAY = 86_400_000;
export const DAILY_SET = 5;
/** A Drill move passes if it keeps winning chances this close to the best move's. */
export const PASS_MARGIN = 0.05;

export function drillFrom(gameId: string, m: ReviewedMove, now: number): Drill | null {
  if ((m.classification !== 'mistake' && m.classification !== 'blunder') || !m.before.best) return null;
  return {
    id: `${gameId}-${m.ply}`, gameId, ply: m.ply, fen: m.fenBefore, best: m.before.best,
    due: now, intervalDays: 0, ease: 2.5, streak: 0, history: [],
  };
}

export function passes(bestScore: Score, playedScore: Score, side: Colour): boolean {
  return winningChances(bestScore, side) - winningChances(playedScore, side) <= PASS_MARGIN;
}

/** SM-2 with two grades: a pass counts as 4, a miss as 2. */
export function schedule(d: Drill, passed: boolean, now: number): Drill {
  const q = passed ? 4 : 2;
  const ease = Math.max(1.3, d.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const streak = passed ? d.streak + 1 : 0;
  const intervalDays = !passed ? 1 : streak === 1 ? 1 : streak === 2 ? 6 : Math.round(d.intervalDays * ease);
  return { ...d, ease, streak, intervalDays, due: now + intervalDays * DAY, history: [...d.history, { at: now, passed }].slice(-50) };
}

/** Due from the start of its day, so a Drill missed in the evening is ready the next morning. */
export function isDue(d: Drill, now: number): boolean {
  return d.due <= new Date(now).setHours(23, 59, 59, 999);
}

export function dueDrills(all: Drill[], now: number, theme?: string): Drill[] {
  return all.filter((d) => isDue(d, now) && (!theme || d.theme === theme)).sort((a, b) => a.due - b.due).slice(0, DAILY_SET);
}
