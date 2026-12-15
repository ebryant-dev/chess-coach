import { Coach } from '../core/coach.ts';
import { planLesson } from '../core/lessons.ts';
import { analysePosition, recheck, reviewGame } from '../core/reviewer.ts';
import type { Collections, Name, Store } from '../core/store.ts';
import { themeStats } from '../core/themes.ts';
import type { Engine, Game, Lesson, ReviewedMove, Settings, Theme } from '../core/types.ts';

type Data = { [N in Exclude<Name, 'settings'>]: Map<string, Collections[N]> };

/** Everything the screens share: saved data, the Engine and the Coach. */
export class App {
  data: Data = { games: new Map(), reviews: new Map(), mistakes: new Map(), drills: new Map(), explanations: new Map(), lessons: new Map() };
  settings: Settings = {};
  coach: Coach | null = null;
  notify: (message: string) => void = () => {};
  engine: Engine;
  store: Store;
  constructor(engine: Engine, store: Store) { this.engine = engine; this.store = store; }

  async load() {
    const names = Object.keys(this.data) as (keyof Data)[];
    await Promise.all(names.map(async (n) => {
      const map = this.data[n] as Map<string, { id: string }>;
      for (const item of await this.store.all(n)) map.set(item.id, item);
    }));
    this.settings = (await this.store.all('settings'))[0] ?? {};
  }

  save<N extends keyof Data>(name: N, item: Collections[N]) {
    (this.data[name] as Map<string, Collections[N]>).set(item.id, item);
    this.store.put(name, item).catch(() => this.notify("That didn't save. Check your connection; it will be lost if you close the page."));
  }
  saveSettings(change: Partial<Settings>) {
    this.settings = { ...this.settings, ...change };
    this.store.put('settings', { id: 'me', ...this.settings }).catch(() => this.notify("Your settings didn't save."));
  }

  get games() { return [...this.data.games.values()].sort((a, b) => b.createdAt - a.createdAt); }
  get drills() { return [...this.data.drills.values()]; }
  get themes() { return themeStats([...this.data.mistakes.values()], Date.now()); }
  get profile() { return { level: 'beginner, learning basic tactics', topThemes: this.themes.slice(0, 3).map((t) => t.theme as string) }; }

  async review(game: Game, onProgress: (done: number, total: number) => void, signal: AbortSignal) {
    const r = await reviewGame(game, this.engine, Date.now(), onProgress, signal);
    this.save('reviews', { id: game.id, ...r.review });
    r.mistakes.forEach((m) => this.save('mistakes', m));
    r.drills.forEach((d) => this.save('drills', d));
  }

  /** Re-analyses one move deeply and brings its Review, Mistake and Drill into line. */
  async deeper(game: Game, m: ReviewedMove) {
    const id = `${game.id}-${m.ply}`;
    const before = await analysePosition(this.engine, m.fenBefore, true), after = await analysePosition(this.engine, m.fenAfter, true);
    const r = recheck(game, this.data.reviews.get(game.id)!, m.ply, before, after, Date.now(), { mistake: this.data.mistakes.get(id), drill: this.data.drills.get(id) });
    this.save('reviews', { id: game.id, ...r.review });
    if (r.mistake) this.save('mistakes', r.mistake); else this.remove('mistakes', id);
    if (r.drill) this.save('drills', r.drill); else this.remove('drills', id);
  }
  private remove(name: 'mistakes' | 'drills', id: string) {
    if (this.data[name].delete(id)) this.store.remove(name, id).catch(() => this.notify("That didn't save. Check your connection."));
  }

  /** A new Lesson without its teaching: the positions alone. */
  planLesson(theme: Theme): Lesson { return planLesson(theme, [...this.data.lessons.values()], [...this.data.mistakes.values()], Date.now()); }

  private writing = new Map<Theme, Promise<Lesson>>();
  /** Has the Coach write a Lesson and saves it. Asking again while it's being written waits for the same one. */
  writeLesson(theme: Theme): Promise<Lesson> {
    let p = this.writing.get(theme);
    if (!p) {
      p = (async () => {
        const plan = this.planLesson(theme), own = plan.mistakeId ? this.data.mistakes.get(plan.mistakeId) : undefined;
        const teaching = await this.coach!.lesson(plan, own && this.data.reviews.get(own.gameId)?.moves[own.ply - 1], this.profile);
        const lesson = { ...plan, teaching };
        this.save('lessons', lesson);
        return lesson;
      })();
      this.writing.set(theme, p);
      const done = () => { this.writing.delete(theme); };
      p.then(done, done);
    }
    return p;
  }

  setTheme(id: string, theme: Theme, byLearner: boolean) {
    const m = this.data.mistakes.get(id);
    if (!m || (m.themeByLearner && !byLearner)) return;
    this.save('mistakes', { ...m, theme, themeByLearner: byLearner || m.themeByLearner });
    const d = this.data.drills.get(id);
    if (d) this.save('drills', { ...d, theme });
  }
}
