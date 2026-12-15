import { winningChances } from '../core/classifier.ts';
import { scoreText, type PracticeView } from '../core/coach.ts';
import { LiveGame, tryMove } from '../core/game.ts';
import { indexMoves, type Shown } from '../core/notation.ts';
import { rungLabel, rungOf } from '../core/ladder.ts';
import { analysePosition } from '../core/reviewer.ts';
import type { Candidate, Claim, Colour, Game, Suggestion } from '../core/types.ts';
import type { App } from './app.ts';
import { Board } from './board.ts';
import { askBox } from './coachPanel.ts';
import { confirmButton, h } from './dom.ts';

const today = () => new Date().toLocaleDateString('en-CA');

export function newGame(app: App, rung: number, colour: Colour): Game {
  const game: Game = {
    id: `ladder-${Date.now().toString(36)}`, source: 'ladder', pgn: '', colour, result: '*', date: today(),
    opponent: `Stockfish ${rungLabel(rungOf(rung))}`, rung, rated: true, coachUsed: false, createdAt: Date.now(),
  };
  app.saveSettings({ rung });
  app.save('games', game);
  return game;
}

/** A Practice game: carries on from a Drill, unsaved and unrated. */
export interface Practice {
  fen: string;
  /** The learner's move that solved the Drill, if they did. */
  first?: string;
}
export const practiceGame = (colour: Colour, rung: number): Game => ({
  id: 'practice', source: 'ladder', pgn: '', colour, result: '*', date: today(),
  opponent: `Stockfish ${rungLabel(rungOf(rung))}`, rung, rated: false, coachUsed: false, createdAt: Date.now(),
});

export function playScreen(app: App, start: Game, signal: AbortSignal, onEnd: (g: Game) => void, practice?: Practice): HTMLElement {
  let game = start, thinking = false;
  const live = new LiveGame(game.pgn, practice?.fen);
  if (practice?.first) live.move(practice.first);
  let tips: Suggestion[] | null = null, picked: Suggestion | null = null;
  const board = new Board(), them: Colour = game.colour === 'w' ? 'b' : 'w';
  const status = h('p', { class: 'status', 'aria-live': 'polite' }), moves = h('p', { class: 'score' }), rated = h('p', { class: 'quiet' }), actions = h('div', { class: 'row wrap' }), advice = h('div', { 'aria-live': 'polite' });

  const save = (change: Partial<Game> = {}) => { game = { ...game, pgn: live.pgn, ...change }; if (!practice) app.save('games', game); };
  const finish = (result: Game['result'], how: string) => { save({ result }); draw(how); };
  const learnerTurn = () => live.turn === game.colour && !thinking && game.result === '*';

  function draw(message = '') {
    const last = live.last;
    board.set({ fen: live.fen, side: game.colour, last: last && last.from + last.to, check: live.inCheck, onMove: learnerTurn() ? play : undefined,
      arrows: (picked ? [picked] : tips ?? []).map((t) => ({ from: t.uci.slice(0, 2), to: t.uci.slice(2, 4), kind: t === tips?.[0] ? 'best' : 'coach' })) });
    drawTips();
    status.textContent = message || (thinking ? `${game.opponent} is thinking…` : live.inCheck ? "You're in check. Your move." : 'Your move.');
    rated.textContent = practice ? "Practice. This game isn't saved or rated." : game.rated ? 'Rated. A takeback would make it unrated.' : 'Unrated.';
    moves.replaceChildren(...live.plies.flatMap((p, i) => [p.colour === 'w' ? ` ${p.fenBefore.split(' ')[5]}. ` : i ? ' ' : `${p.fenBefore.split(' ')[5]}… `,
      h('button', { type: 'button', class: 'san', 'aria-label': `Show ${p.san} on the board`, onclick: () => lookBack({ fen: p.fenBefore, uci: p.uci }, p.san) }, p.san)]));
    moves.scrollTop = moves.scrollHeight;
    if (practice) {
      const back = h('button', { type: 'button', disabled: thinking || !live.plies.some((p) => p.colour === game.colour), onclick: () => { if (live.takeBack(game.colour)) { tips = picked = null; save({ result: '*' }); draw(); } } }, 'Take back');
      actions.replaceChildren(h('button', { type: 'button', class: 'main', disabled: !learnerTurn(), onclick: tips ? hideTips : recommend }, tips ? 'Hide recommended moves' : 'Show recommended moves'), back,
        h('button', { type: 'button', onclick: () => onEnd(game) }, 'Back to Drills'));
      return;
    }
    if (game.result !== '*') {
      actions.replaceChildren(h('button', { type: 'button', class: 'main', onclick: () => onEnd(game) }, live.sans.length ? 'See the Review' : 'Back to home'));
      return;
    }
    const back = h('button', { type: 'button', disabled: !learnerTurn() || live.sans.length < 2, onclick: () => { if (live.takeBack(game.colour)) { save({ rated: false }); draw(); } } }, 'Take back');
    actions.replaceChildren(back, h('button', { type: 'button', disabled: !learnerTurn(), onclick: offerDraw }, 'Offer a draw'),
      confirmButton('Resign', 'Tap again to resign', () => finish(them === 'w' ? '1-0' : '0-1', 'You resigned.')));
  }

  function drawTips() {
    advice.replaceChildren(...(tips ? [h('ol', { class: 'tips' }, ...tips.map((t) => h('li', {},
      h('button', { type: 'button', class: 'san', 'aria-pressed': t === picked ? 'true' : 'false', onclick: () => { picked = t === picked ? null : t; draw(); } }, tryMove(live.fen, t.uci)!.san),
      ` ${t === tips![0] ? 'Best. ' : ''}After it, ${scoreText(t.score)}.`)))] : []));
  }

  const hideTips = () => { tips = picked = null; draw(); };

  async function recommend() {
    const fen = live.fen;
    advice.replaceChildren(h('p', { class: 'quiet' }, 'Finding the best moves…'));
    try {
      const found = await app.engine.suggest(fen);
      // The learner may have moved, or left, while Stockfish was looking.
      if (signal.aborted || live.fen !== fen) return;
      tips = found; picked = null; draw();
    } catch (e) { if (!signal.aborted) advice.replaceChildren(h('p', { class: 'error' }, (e as Error).message)); }
  }

  function lookBack(s: Shown, name = 'square' in s ? s.square : tryMove(s.fen, s.uci)?.san) {
    board.show(s);
    status.replaceChildren(`Showing ${name}. `, h('button', { type: 'button', class: 'link', onclick: () => draw(game.result === '*' ? '' : 'Game over.') }, 'Back to the game'));
  }

  // Questions in practice. Each position is analysed once, however often it's asked about.
  const known = new Map<string, Promise<Candidate[]>>(), randomMoves = new Map<string, boolean>(), asked: { question: string; answer: Claim[] }[] = [];
  const candidates = (fen: string) => {
    const p = known.get(fen) ?? app.engine.candidates(fen);
    known.set(fen, p);
    p.catch(() => known.delete(fen));
    return p;
  };
  async function askCoach(question: string) {
    const fen = live.fen, over = live.over, recent = live.plies.slice(-2);
    const view: PracticeView = { fen, learner: game.colour, rung: game.rung!, moves: [], options: [] };
    for (const ply of recent) view.moves.push({ ply, options: await candidates(ply.fenBefore), random: randomMoves.get(ply.fenBefore + ply.uci) });
    if (!over && live.turn === game.colour) view.options = await candidates(fen);
    const claims = await app.coach!.chat(view, asked, question, signal);
    asked.push({ question, answer: claims });
    const index = indexMoves([
      ...[...view.moves].reverse().map((m) => ({ fen: m.ply.fenBefore, line: [m.ply.uci] })),
      ...[...view.moves].reverse().flatMap((m) => m.options.slice(0, 8).map((o) => ({ fen: m.ply.fenBefore, line: o.line.slice(0, 4) }))),
      ...view.options.slice(0, 8).map((o) => ({ fen, line: o.line.slice(0, 4) })), { fen, line: [] },
    ]);
    return { claims, index };
  }

  function settle(): boolean {
    if (!live.over) return false;
    const r = live.result, mine = game.colour === 'w' ? '1-0' : '0-1';
    finish(r, `${live.ending}. ${r === '1/2-1/2' ? '' : r === mine ? 'You won.' : 'You lost.'}`);
    return true;
  }

  function play(uci: string) {
    if (!learnerTurn() || !live.move(uci)) return;
    tips = picked = null;
    save();
    if (!settle()) void reply();
  }

  async function reply() {
    thinking = true; draw();
    try {
      // A short pause, so an instant reply doesn't hide what moved.
      const asking = live.fen;
      const [{ uci, random }] = await Promise.all([app.engine.play(live.fen, game.rung!), new Promise((r) => setTimeout(r, 350))]);
      thinking = false;
      if (signal.aborted || game.result !== '*') return;
      randomMoves.set(asking + uci, random);
      live.move(uci); save();
      if (!settle()) draw();
    } catch (e) { thinking = false; if (!signal.aborted) draw((e as Error).message); }
  }

  async function offerDraw() {
    thinking = true; draw('Stockfish is considering your draw offer…');
    try {
      const { score } = await analysePosition(app.engine, live.fen);
      thinking = false;
      if (signal.aborted || game.result !== '*') return;
      if (live.sans.length >= 20 && winningChances(score, them) <= 0.05) finish('1/2-1/2', 'Draw agreed.');
      else draw('Draw declined. Your move.');
    } catch (e) { thinking = false; if (!signal.aborted) draw((e as Error).message); }
  }

  draw();
  if (live.turn === them && game.result === '*' && !settle()) void reply();
  const questions = practice && h('section', { class: 'coach' }, app.coach ? askBox('Ask about this position', askCoach, (s) => lookBack(s))
    : h('p', { class: 'quiet' }, 'The Coach is only available when this page is open in Claude.'));
  return h('div', { class: 'screen split' }, h('div', {}, board.el), h('div', {}, h('h1', {}, practice ? `Practice against ${game.opponent}` : game.opponent), status, actions, advice, rated, moves, questions));
}
