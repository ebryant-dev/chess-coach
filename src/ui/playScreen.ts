import { winningChances } from '../core/classifier.ts';
import { LiveGame, pliesOf } from '../core/game.ts';
import { rungLabel, rungOf } from '../core/ladder.ts';
import { analysePosition } from '../core/reviewer.ts';
import type { Colour, Game, Ply } from '../core/types.ts';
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

export function playScreen(app: App, start: Game, signal: AbortSignal, onEnd: (g: Game) => void): HTMLElement {
  let game = start, thinking = false;
  const live = new LiveGame(game.pgn), board = new Board(), them: Colour = game.colour === 'w' ? 'b' : 'w';
  const status = h('p', { class: 'status', 'aria-live': 'polite' }), moves = h('p', { class: 'score' }), rated = h('p', { class: 'quiet' }), actions = h('div', { class: 'row wrap' });

  const save = (change: Partial<Game> = {}) => { game = { ...game, pgn: live.pgn, ...change }; app.save('games', game); };
  const finish = (result: Game['result'], how: string) => { save({ result }); draw(how); };
  const learnerTurn = () => live.turn === game.colour && !thinking && game.result === '*';

  function draw(message = '') {
    const last = live.last;
    board.set({ fen: live.fen, side: game.colour, last: last && last.from + last.to, check: live.inCheck, onMove: learnerTurn() ? play : undefined });
    status.textContent = message || (thinking ? `${game.opponent} is thinking…` : live.inCheck ? "You're in check. Your move." : 'Your move.');
    rated.textContent = game.rated ? 'Rated. A takeback would make it unrated.' : 'Unrated.';
    const plies = live.pgn ? pliesOf(live.pgn) : [];
    moves.replaceChildren(...plies.flatMap((p, i) => [i % 2 ? ' ' : ` ${i / 2 + 1}. `,
      h('button', { type: 'button', class: 'san', 'aria-label': `Show ${p.san} on the board`, onclick: () => lookBack(p) }, p.san)]));
    moves.scrollTop = moves.scrollHeight;
    if (game.result !== '*') {
      actions.replaceChildren(h('button', { type: 'button', class: 'main', onclick: () => onEnd(game) }, live.sans.length ? 'See the Review' : 'Back to home'));
      return;
    }
    const back = h('button', { type: 'button', disabled: !learnerTurn() || live.sans.length < 2, onclick: () => { if (live.takeBack(game.colour)) { save({ rated: false }); draw(); } } }, 'Take back');
    actions.replaceChildren(back, h('button', { type: 'button', disabled: !learnerTurn(), onclick: offerDraw }, 'Offer a draw'),
      confirmButton('Resign', 'Tap again to resign', () => finish(them === 'w' ? '1-0' : '0-1', 'You resigned.')));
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
  return h('div', { class: 'screen split' }, h('div', {}, board.el), h('div', {}, h('h1', {}, game.opponent), status, actions, rated, moves));
}
