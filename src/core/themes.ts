import { DAY } from './drills.ts';
import type { Mistake, Theme } from './types.ts';

export interface ThemeStat { theme: Theme; count: number; recent: number; previous: number }

/** Themes by how often they come up, with the last 30 days against the 30 before. */
export function themeStats(mistakes: Mistake[], now: number): ThemeStat[] {
  const stats = new Map<Theme, ThemeStat>();
  for (const m of mistakes) {
    if (!m.theme) continue;
    const s = stats.get(m.theme) ?? { theme: m.theme, count: 0, recent: 0, previous: 0 };
    const age = now - m.createdAt;
    s.count++;
    if (age <= 30 * DAY) s.recent++;
    else if (age <= 60 * DAY) s.previous++;
    stats.set(m.theme, s);
  }
  return [...stats.values()].sort((a, b) => b.recent - a.recent || b.count - a.count);
}
