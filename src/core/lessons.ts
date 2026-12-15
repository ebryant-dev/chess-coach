import { winningChances } from './classifier.ts';
import { passes } from './drills.ts';
import POSITIONS from './positions.json' with { type: 'json' };
import type { ThemeStat } from './themes.ts';
import type { Colour, Lesson, Mistake, Position, Score, Theme } from './types.ts';

export interface Stage { title: string; themes: Theme[] }
/** The Arc, from basic to advanced. Plans and endgames follow once they have Themes of their own. */
export const ARC: Stage[] = [
  { title: 'Piece safety', themes: ['hanging piece', 'missed capture', 'trapped piece', 'bad trade'] },
  { title: 'Basic tactics', themes: ['fork', 'pin', 'skewer', 'discovered attack'] },
  { title: 'Checkmate patterns', themes: ['missed mate', 'back-rank weakness'] },
  { title: 'Opening principles', themes: ['poor development', 'unsafe king'] },
];

/** What each Theme teaches, and what its practice positions show. */
export const ABOUT: Record<Theme, string> = {
  'hanging piece': "A piece that can be captured for free. Keep yours protected, and take your opponent's.",
  'missed capture': 'A free or winning capture that was there to take. Look at every capture before you move.',
  'trapped piece': 'A piece that is attacked and has no safe square to go to.',
  'bad trade': 'A swap of pieces that loses more than it wins. Count attackers and defenders, and look for a defender you can remove first.',
  fork: 'One piece attacking two or more targets at once.',
  pin: "A piece that can't move, or shouldn't, because something more valuable stands behind it.",
  skewer: 'An attack on a valuable piece that must move and leave the piece behind it to be taken.',
  'discovered attack': 'Moving one piece out of the way so that the piece behind it attacks.',
  'missed mate': 'A checkmate that was there to play. Look at every check first.',
  'back-rank weakness': 'A king stuck behind its own pawns, open to a rook or queen on the last rank.',
  'poor development': 'Pieces still on their starting squares while the other side is already attacking.',
  'unsafe king': 'A king with too little cover in front of it.',
};

export const PRACTICE = 4;
/** First-try answers needed before a Theme counts as known. Skipping the teaching asks for all of them. */
const ENOUGH = 3;
/** New Mistakes in a known Theme before it comes back. */
const RELAPSE = 3;

export type Standing = 'new' | 'started' | 'learning' | 'known';

/** Where the learner stands on a Theme, from their Lessons and the Mistakes made since. */
export function standing(theme: Theme, lessons: Lesson[], mistakes: Mistake[]): Standing {
  const mine = lessons.filter((l) => l.theme === theme);
  // Only the first time through counts: after that the answers are remembered, not found.
  const passed = mine.flatMap((l) => l.runs.slice(0, 1).filter((r) => r.solved >= (l.teaching ? ENOUGH : PRACTICE)).map((r) => r.at));
  if (passed.length) {
    const since = Math.max(...passed);
    return mistakes.filter((m) => m.theme === theme && m.createdAt > since).length >= RELAPSE ? 'learning' : 'known';
  }
  return mine.some((l) => l.runs.length) ? 'learning' : mine.some((l) => l.teaching) ? 'started' : 'new';
}

/** The weakest Theme in the first stage that isn't known yet. Null when the Arc is done. */
export function nextTheme(lessons: Lesson[], mistakes: Mistake[], stats: ThemeStat[]): Theme | null {
  const count = (t: Theme) => { const s = stats.find((x) => x.theme === t); return s ? s.recent * 1000 + s.count : 0; };
  for (const stage of ARC) {
    const open = stage.themes.filter((t) => standing(t, lessons, mistakes) !== 'known');
    if (open.length) return open.sort((a, b) => count(b) - count(a))[0];
  }
  return null;
}

/** A Lesson the Coach wrote that the learner hasn't finished once. */
export const unfinished = (theme: Theme, lessons: Lesson[]) => lessons.find((l) => l.theme === theme && l.teaching && !l.runs.length);

/** The positions for a Theme's next Lesson: the least used, then the easiest. */
export function planLesson(theme: Theme, lessons: Lesson[], mistakes: Mistake[], now: number): Lesson {
  const used = new Map<string, number>();
  for (const p of lessons.flatMap((l) => [l.example, ...l.practice])) used.set(p.id, (used.get(p.id) ?? 0) + 1);
  const pool = (POSITIONS as Record<Theme, Position[]>)[theme];
  const [example, ...practice] = [...pool].sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0) || a.rating - b.rating).slice(0, PRACTICE + 1);
  const weight = { blunder: 2, mistake: 1 } as Record<string, number>;
  const shown = new Set(lessons.map((l) => l.mistakeId));
  const own = mistakes.filter((m) => m.theme === theme)
    .sort((a, b) => Number(shown.has(a.id)) - Number(shown.has(b.id)) || (weight[b.classification] ?? 0) - (weight[a.classification] ?? 0) || b.createdAt - a.createdAt)[0];
  return { id: `${theme.replace(' ', '-')}-${now.toString(36)}`, theme, ...(own ? { mistakeId: own.id } : {}), example, practice, createdAt: now, runs: [] };
}

/** Whether another move answers a position as well as the one on file. A mate must stay a mate. */
export function answers(before: Score, after: Score, side: Colour): boolean {
  if (!('cp' in before) && winningChances(before, side) > 0 && 'cp' in after) return false;
  return passes(before, after, side);
}
