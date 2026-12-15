import { finalScore, tryMove } from '../core/game.ts';
import { ABOUT, ARC, PRACTICE, answers, nextTheme, standing, unfinished, type Standing } from '../core/lessons.ts';
import { indexFor, indexMoves, type MoveIndex } from '../core/notation.ts';
import { analysePosition } from '../core/reviewer.ts';
import type { Claim, Colour, Lesson, Position, Theme } from '../core/types.ts';
import type { App } from './app.ts';
import { Board } from './board.ts';
import { claimList, errorText } from './coachPanel.ts';
import { h, notated } from './dom.ts';

export const titled = (t: string) => t[0].toUpperCase() + t.slice(1);
const STANDING: Record<Standing, string> = { new: 'Not started', started: 'Ready to continue', learning: 'Keep working on it', known: 'Known' };
const lessonsOf = (app: App) => [...app.data.lessons.values()].sort((a, b) => b.createdAt - a.createdAt);
const mistakesOf = (app: App) => [...app.data.mistakes.values()];
export const upNext = (app: App) => nextTheme(lessonsOf(app), mistakesOf(app), app.themes);

export interface LessonNav {
  arc: () => void;
  theme: (t: Theme) => void;
  /** Continues an unfinished Lesson on the Theme, or has the Coach write one. */
  start: (t: Theme) => void;
  /** Practice positions only, to show a Theme is already known. */
  check: (t: Theme) => void;
  open: (l: Lesson) => void;
  drills: (t: Theme) => void;
}

/** The Arc: what's next, and where the learner stands on every Theme. */
export function arcScreen(app: App, go: LessonNav): HTMLElement {
  const next = upNext(app), stat = app.themes.find((t) => t.theme === next), all = lessonsOf(app);
  return h('div', { class: 'screen narrow' }, h('h1', {}, 'Lessons'),
    next ? h('div', {}, h('p', {}, h('b', {}, `Next: ${next}. `), ABOUT[next]),
      stat?.recent ? h('p', { class: 'quiet' }, `It came up ${stat.recent} time${stat.recent > 1 ? 's' : ''} in your games in the last 30 days.`) : null,
      h('button', { type: 'button', class: 'main', onclick: () => go.start(next) }, unfinished(next, all) ? 'Continue the Lesson' : 'Start the Lesson'))
      : h('p', {}, 'You know every Theme in the Arc so far. Open any of them for another Lesson.'),
    ...ARC.map((stage, i) => h('section', {}, h('h2', {}, `${i + 1}. ${stage.title}`), h('ul', { class: 'list' }, ...stage.themes.map((t) => {
      const s = standing(t, all, mistakesOf(app));
      return h('li', {}, h('button', { type: 'button', onclick: () => go.theme(t) }, h('b', {}, titled(t)), h('span', { class: s === 'known' ? 'good' : 'quiet' }, STANDING[s])));
    })))),
    h('p', { class: 'quiet' }, 'Simple plans and basic endgames come later.'));
}

/** One Theme: start a Lesson, skip ahead, or replay an old one. */
export function lessonTheme(app: App, theme: Theme, go: LessonNav): HTMLElement {
  const mine = lessonsOf(app).filter((l) => l.theme === theme), ready = unfinished(theme, mine);
  const known = standing(theme, mine, mistakesOf(app)) === 'known';
  return h('div', { class: 'screen narrow' }, h('h1', {}, titled(theme)), h('p', {}, ABOUT[theme]),
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'main', onclick: () => go.start(theme) }, ready ? 'Continue the Lesson' : mine.some((l) => l.teaching) ? 'Start a new Lesson' : 'Start the Lesson'),
      !known && h('button', { type: 'button', onclick: () => go.check(theme) }, 'Skip ahead')),
    !known && h('p', { class: 'quiet' }, `Already know this? Skip ahead and solve ${PRACTICE} out of ${PRACTICE} at the first try.`),
    mine.some((l) => l.runs.length) && h('ul', { class: 'list' }, ...mine.filter((l) => l.runs.length).map((l) => {
      const r = l.runs.at(-1)!;
      return h('li', {}, h('button', { type: 'button', onclick: () => go.open(l) }, h('b', {}, l.teaching?.title ?? 'Skip ahead'),
        h('span', { class: 'quiet' }, `${r.solved} of ${l.practice.length} at the first try · ${new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`)));
    })),
    h('button', { type: 'button', class: 'link', onclick: go.arc }, 'All Lessons'));
}

/** Waits for the Coach to write a Lesson. Leaving the screen doesn't lose it. */
export function writingScreen(app: App, theme: Theme, signal: AbortSignal, go: LessonNav): HTMLElement {
  const box = h('div', { 'aria-live': 'polite' });
  const skip = () => h('button', { type: 'button', onclick: () => go.check(theme) }, 'Practice without the teaching');
  const write = async () => {
    if (!app.coach) return box.replaceChildren(h('p', {}, 'The Coach writes the teaching, and is only available when this page is open in Claude.'), skip());
    box.replaceChildren(h('p', {}, 'The Coach is writing your Lesson. This can take half a minute.'), h('progress', {}));
    try {
      const l = await app.writeLesson(theme);
      if (!signal.aborted) go.open(l);
    } catch (e) {
      box.replaceChildren(h('p', { class: 'error' }, errorText(e)), h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'main', onclick: write }, 'Try again'), skip()));
    }
  };
  void write();
  return h('div', { class: 'screen narrow' }, h('h1', {}, titled(theme)), h('p', {}, ABOUT[theme]), box);
}

/** A Lesson: the idea, an example, then practice positions. */
export function lessonScreen(app: App, lesson: Lesson, signal: AbortSignal, go: LessonNav): HTMLElement {
  const board = new Board(), side = h('div'), teach = lesson.teaching;
  const own = lesson.mistakeId ? app.data.mistakes.get(lesson.mistakeId) : undefined;
  const move = own && app.data.reviews.get(own.gameId)?.moves[own.ply - 1], game = own && app.data.games.get(own.gameId);
  const firstTry: boolean[] = [];
  const colour = (p: Position) => p.fen.split(' ')[1] as Colour;
  const indexOf = (p: Position) => indexMoves([{ fen: p.fen, line: p.line }]);
  const san = (p: Position) => { let fen = p.fen; return p.line.map((u) => { const m = tryMove(fen, u)!; fen = m.fen; return m.san; }); };
  const tap = (s: Parameters<Board['show']>[0]) => board.show(s);
  const claims = (list: Claim[], index: MoveIndex) => h('section', { class: 'coach' }, claimList(list, index, tap));

  const steps: (() => void)[] = [
    ...(teach ? [ideaStep, () => exampleStep()] : []),
    ...lesson.practice.map((_, i) => () => practiceStep(i)), endStep,
  ];
  let at = 0;
  const next = () => { at++; steps[at](); (signal.aborted ? null : side.closest('main'))?.scrollTo(0, 0); };
  const draw = (heading: string, ...body: (Node | false | null | undefined)[]) => side.replaceChildren(
    h('progress', { max: steps.length - 1, value: at, 'aria-label': `Step ${at + 1} of ${steps.length}` }), h('h1', {}, heading), ...body.filter((b): b is Node => !!b));
  const onward = (label = 'Continue') => h('button', { type: 'button', class: 'main', onclick: next }, label);

  function ideaStep() {
    const shown = move && teach!.mine.length > 0;
    if (shown) board.set({ fen: move.fenBefore, side: move.colour, arrows: move.before.best ? [{ from: move.before.best.slice(0, 2), to: move.before.best.slice(2, 4), kind: 'best' }] : [] });
    else board.set({ fen: lesson.example.fen, side: colour(lesson.example), last: lesson.example.last });
    draw(teach!.title, ...teach!.idea.map((t) => h('p', {}, t)),
      shown && h('h2', {}, 'From your own game'),
      shown && game && h('p', { class: 'quiet' }, notated(`Against ${game.opponent}, move ${Math.ceil(own!.ply / 2)}. You played ${move.san}. The arrow shows the better move.`, indexFor(move), tap)),
      shown && claims(teach!.mine, indexFor(move)), onward());
  }

  function exampleStep(done = 0) {
    const p = lesson.example, moves = san(p);
    let fen = p.fen;
    for (const u of p.line.slice(0, done)) fen = tryMove(fen, u)!.fen;
    const ahead = p.line[done];
    board.set({ fen, side: colour(p), last: done ? p.line[done - 1] : p.last, arrows: ahead ? [{ from: ahead.slice(0, 2), to: ahead.slice(2, 4), kind: 'best' }] : [] });
    draw('Watch one', h('p', { class: 'status' }, ahead ? `${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move.` : 'The end of the line.'),
      h('p', {}, notated(`The answer is ${moves.join(' ')}.`, indexOf(p), tap)),
      h('div', { class: 'row steps' },
        h('button', { type: 'button', 'aria-label': 'Previous move', disabled: !done, onclick: () => exampleStep(done - 1) }, '‹'),
        h('button', { type: 'button', class: ahead ? 'main' : '', disabled: !ahead, onclick: () => exampleStep(done + 1) }, ahead ? `Play ${moves[done]}` : 'Done')),
      claims(teach!.example, indexOf(p)),
      h('button', { type: 'button', class: ahead ? '' : 'main', onclick: next }, 'Your turn'));
  }

  function practiceStep(n: number) {
    const p = lesson.practice[n], us = colour(p), moves = san(p), index = indexOf(p), words = teach?.positions[n];
    let fen = p.fen, i = 0, clean = true, hinted = false;
    const say = h('p', { class: 'status', 'aria-live': 'polite' }), more = h('div');
    const here = (last?: string) => board.set({ fen, side: us, last, onMove: attempt });
    const help = () => more.replaceChildren(
      ...(hinted ? [h('p', { class: 'note' }, words!.hint)] : []),
      h('div', { class: 'row wrap' },
        ...(words?.hint && !hinted ? [h('button', { type: 'button', onclick: () => { hinted = true; help(); } }, 'Hint')] : []),
        h('button', { type: 'button', onclick: () => { clean = false; finish(`The answer is ${moves.slice(i).join(' ')}.`, true); } }, 'Show the answer')));
    const finish = (message: string, shown = false) => {
      firstTry[n] = clean;
      const best = p.line[i];
      if (shown) board.set({ fen, side: us, arrows: [{ from: best.slice(0, 2), to: best.slice(2, 4), kind: 'best' }] });
      say.replaceChildren(notated(message, index, tap));
      more.replaceChildren(...(words ? [claims(words.why, index)] : []), onward());
    };
    async function attempt(uci: string) {
      const played = tryMove(fen, uci);
      if (!played) return;
      const from = fen;
      board.set({ fen: played.fen, side: us, last: uci });
      if (uci !== p.line[i]) {
        say.textContent = `Checking ${played.san}…`;
        try {
          const before = await analysePosition(app.engine, from), after = await analysePosition(app.engine, played.fen);
          if (signal.aborted) return;
          if (answers(before.score, after.score, us)) return finish(`Yes, ${played.san} works too. The main answer was ${moves.slice(i).join(' ')}.`);
          clean = false;
          const reply = after.line[0] && tryMove(played.fen, after.line[0])?.san;
          say.replaceChildren(notated(`${played.san} isn't it.${reply ? ` Your opponent could answer ${reply}.` : ''} Try again.`, indexMoves([{ fen: from, line: [uci, ...after.line.slice(0, 1)] }]), (s) => { tap(s); back(); }));
        } catch (e) { if (signal.aborted) return; say.textContent = (e as Error).message; }
        return here();
      }
      fen = played.fen; i++;
      if (i >= p.line.length) return finish(finalScore(fen) && 'won' in finalScore(fen)! ? `Yes, ${played.san}. Checkmate!` : `Yes, ${played.san}.`);
      const reply = tryMove(fen, p.line[i])!;
      say.textContent = `Yes, ${played.san}. Your opponent answers…`;
      await new Promise((r) => setTimeout(r, 700));
      if (signal.aborted) return;
      fen = reply.fen; i++;
      say.replaceChildren(notated(`Your opponent answered ${reply.san}. Keep going.`, index, (s) => { tap(s); back(); }));
      here(p.line[i - 1]);
    }
    // After looking at tapped notation, the way back to the position.
    const back = () => { if (!say.querySelector('.link')) say.append(' ', h('button', { type: 'button', class: 'link', onclick: (e: Event) => { (e.target as Element).remove(); here(); } }, 'Back to your move')); };
    say.textContent = `${us === 'w' ? 'White' : 'Black'} to move. Find the best move.`;
    here(p.last); help();
    draw(`Practice ${n + 1} of ${lesson.practice.length}`, say, more);
  }

  function endStep() {
    const solved = firstTry.filter(Boolean).length, all = () => lessonsOf(app);
    app.save('lessons', { ...lesson, runs: [...lesson.runs, { at: Date.now(), solved }].slice(-20) });
    const known = standing(lesson.theme, all(), mistakesOf(app)) === 'known', following = upNext(app);
    const drills = app.drills.filter((d) => d.theme === lesson.theme).length;
    draw(`${solved} of ${lesson.practice.length} at the first try`,
      teach && h('p', { class: 'summary' }, teach.recap),
      h('p', {}, known ? `${titled(lesson.theme)} counts as known. It comes back if it keeps turning up in your games.`
        : teach ? `Solve 3 of ${lesson.practice.length} at the first try in a new Lesson and this Theme counts as known. Replays are just for practice.` : 'Skipping ahead takes all of them. Take the Lesson to learn the idea.'),
      h('div', { class: 'row wrap' },
        following && h('button', { type: 'button', class: 'main', onclick: () => go.start(following) }, following === lesson.theme ? 'Take a new Lesson' : `Next Lesson: ${following}`),
        teach && h('button', { type: 'button', onclick: () => go.open(app.data.lessons.get(lesson.id)!) }, 'Replay'),
        drills > 0 && h('button', { type: 'button', onclick: () => go.drills(lesson.theme) }, 'Practice your own Drills'),
        h('button', { type: 'button', onclick: go.arc }, 'All Lessons')));
  }

  steps[0]();
  return h('div', { class: 'screen split' }, h('div', {}, board.el), side);
}
