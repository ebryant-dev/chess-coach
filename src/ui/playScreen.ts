import { winningChances } from '../core/classifier.ts';
import { scoreText } from '../core/coach.ts';
import { LiveGame, tryMove } from '../core/game.ts';
import { rungLabel, rungOf } from '../core/ladder.ts';
import { analysePosition } from '../core/reviewer.ts';
import type { Colour, Game, Ply, Suggestion } from '../core/types.ts';
import type { App } from './app.ts';
import { Board } from './board.ts';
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
      h('button', { type: 'button', class: 'san', 'aria-label': `Show ${p.san} on the board`, onclick: () => lookBack(p) }, p.san)]));
    moves.scrollTop = moves.scrollHeight;
    if (practice) {
      const back = h('button', { type: 'button', disabled: thinking || !live.plies.some((p) => p.colour === game.colour), onclick: () => { if (live.takeBack(game.colour)) { tips = picked = null; save({ result: '*' }); draw(); } } }, 'Take back');
      actions.replaceChildren(h('button', { type: 'button', class: 'main', disabled: !learnerTurn(), onclick: recommend }, 'Show recommended moves'), back,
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

  function lookBack(p: Ply) {
    board.show({ fen: p.fenBefore, uci: p.uci });
    status.replaceChildren(`Showing ${p.san}. `, h('button', { type: 'button', class: 'link', onclick: () => draw(game.result === '*' ? '' : 'Game over.') }, 'Back to the game'));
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
      const [uci] = await Promise.all([app.engine.play(live.fen, game.rung!), new Promise((r) => setTimeout(r, 350))]);
      thinking = false;
      if (signal.aborted || game.result !== '*') return;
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
  return h('div', { class: 'screen split' }, h('div', {}, board.el), h('div', {}, h('h1', {}, practice ? `Practice against ${game.opponent}` : game.opponent), status, actions, advice, rated, moves));
}
