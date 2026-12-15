import type { Drill, Explanation, Game, Lesson, Mistake, Review, Settings } from './types.ts';

export interface Collections {
  games: Game;
  reviews: Review & { id: string };
  mistakes: Mistake;
  drills: Drill;
  explanations: Explanation;
  lessons: Lesson;
  settings: Settings & { id: string };
}
export type Name = keyof Collections;

/** Per-person storage. The iOS app can supply its own. */
export interface Store {
  /** False when nothing saved here will outlive this browser. */
  readonly durable: boolean;
  all<N extends Name>(name: N): Promise<Collections[N][]>;
  put<N extends Name>(name: N, item: Collections[N]): Promise<void>;
  remove(name: Name, id: string): Promise<void>;
}
