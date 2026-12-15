import { isMistake, winningChances } from '../core/classifier.ts';
import { scoreText } from '../core/coach.ts';
import { lineToSan, tryMove } from '../core/game.ts';
import { roughRating } from '../core/ratings.ts';
import { analysePosition, judge } from '../core/reviewer.ts';
import type { Classification, Game, ReviewedMove } from '../core/types.ts';
import type { App } from './app.ts';
import { Board, type BoardState } from './board.ts';
import { coachPanel } from './coachPanel.ts';
import { indexFor } from '../core/notation.ts';
import { h, notated, svg } from './dom.ts';

export const MARK: Record<Classification, string> = { best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };
const WORD: Record<Classification, string> = { best: 'Best', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };
const moveNo = (m: ReviewedMove) => `${Math.ceil(m.ply / 2)}${m.colour === 'w' ? '.' : '…'}`;

export function reviewScreen(app: App, game: Game, signal: AbortSignal, startPly?: number): HTMLElement {
  const root = h('div', { class: 'screen split' });
  const title = h('h1', {}, `${game.source === 'ladder' ? 'Game' : 'Lichess game'} against ${game.opponent}`);
  if (app.data.reviews.has(game.id)) { show(); return root; }

  const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Review progress' }), note = h('p', { class: 'quiet' }, 'Stockfish is checking every position, about a second each.');
  root.append(h('div', { class: 'wide' }, title, note, bar));
  app.review(game, (done, total) => { bar.max = total; bar.value = done; note.textContent = `Checked ${done} of ${total} positions.`; }, signal)
    .then(() => { if (!signal.aborted) { root.replaceChildren(); show(); } })
    .catch((e: Error) => { if (!signal.aborted) note.textContent = `The Review stopped: ${e.message}`; });
  return root;

  function show(prefix = '') {
    const review = app.data.reviews.get(game.id)!;
    const moves = review.moves;
    const mine = (m: ReviewedMove) => m.colour === game.colour;
    let at = Math.max(0, startPly ? startPly - 1 : moves.findIndex((m) => mine(m) && isMistake(m.classification)));
    const board = new Board();
    const verdict = h('div', { class: 'verdict', 'aria-live': 'polite' }), tools = h('div', { class: 'row wrap' }), coach = h('div');
    const strip = h('ol', { class: 'moves', 'aria-label': 'Moves' }, ...moves.map((m, i) => h('li', {},
      h('button', { type: 'button', class: `${m.classification}${mine(m) ? ' mine' : ''}`, onclick: () => go(i), 'aria-label': `${moveNo(m)} ${m.san}, ${WORD[m.classification]}` },
        `${m.colour === 'w' ? moveNo(m) + ' ' : ''}${m.san} `, h('b', {}, MARK[m.classification])))));

    const base = (m: ReviewedMove): BoardState => ({ fen: m.fenAfter, side: game.colour, last: m.uci, check: /[+#]/.test(m.san) });

    function drawTools(m: ReviewedMove) {
      const line = m.before.line, sans = lineToSan(m.fenBefore, line, 8);
      let step = 0, fen = m.fenBefore;
      const b = (label: string, act: (el: HTMLButtonElement) => void) => { const el: HTMLButtonElement = h('button', { type: 'button', onclick: () => act(el) }, label); return el; };
      const best = m.before.best;
      tools.replaceChildren(
        ...(best && best !== m.uci ? [b('Show the better move', () => board.set({ fen: m.fenBefore, side: game.colour, arrows: [{ from: best.slice(0, 2), to: best.slice(2, 4), kind: 'best' }] }))] : []),
        ...(sans.length ? [b("Play the engine's line", (el) => {
          if (step >= sans.length) { step = 0; fen = m.fenBefore; }
          const uci = line[step++]; fen = tryMove(fen, uci)!.fen;
          board.set({ fen, side: game.colour, last: uci });
          el.textContent = step < sans.length ? `Next: ${sans[step]}` : 'Start the line again';
        })] : []),
        b('Try your own move', () => {
          verdict.replaceChildren(h('p', {}, `Your move instead of ${m.san}.`));
          board.set({ fen: m.fenBefore, side: game.colour, onMove: (uci) => tryOwn(m, uci) });
        }),
        b('Check deeper', async (el) => {
          el.disabled = true; el.textContent = 'Checking…';
          try {
            await app.deeper(game, m);
            if (!signal.aborted) { startPly = moves[at].ply; root.replaceChildren(); show(moves[at] === m ? 'Checked deeper. ' : ''); }
          } catch (e) { el.textContent = (e as Error).message; }
        }));
    }

    async function tryOwn(m: ReviewedMove, uci: string) {
      const played = tryMove(m.fenBefore, uci);
      if (!played) return;
      board.set({ fen: played.fen, side: game.colour, last: uci });
      verdict.replaceChildren(h('p', { class: 'quiet' }, `Checking ${played.san}…`));
      try {
        const j = judge({ colour: m.colour, uci }, m.before, await analysePosition(app.engine, played.fen));
        if (signal.aborted || moves[at] !== m) return;
        verdict.replaceChildren(h('p', {}, h('b', { class: j.classification }, notated(`${played.san}: ${WORD[j.classification]}. `, indexFor(m), (s) => board.show(s))), `After it, ${scoreText(j.after.score)}.`));
      } catch (e) { verdict.replaceChildren(h('p', { class: 'error' }, (e as Error).message)); }
    }

    function go(i: number, prefix = '') {
      at = Math.max(0, Math.min(moves.length - 1, i));
      const m = moves[at], id = `${game.id}-${m.ply}`;
      board.set(base(m));
      verdict.replaceChildren(h('p', {}, h('b', { class: m.classification }, notated(`${moveNo(m)} ${m.san} ${WORD[m.classification]}. `, indexFor(m), (s) => board.show(s))), `${prefix}${mine(m) ? '' : "Your opponent's move. "}Now ${scoreText(m.after.score)}.`));
      drawTools(m);
      coach.replaceChildren(coachPanel(app, id, m, (e) => board.set({ ...base(m), arrows: e.arrows }), (s) => board.show(s)));
      strip.querySelectorAll('button').forEach((b, n) => b.toggleAttribute('aria-current', n === at));
      const cur = strip.children[at] as HTMLElement;
      strip.scrollTo({ left: cur.offsetLeft - strip.clientWidth / 2 + cur.clientWidth / 2, top: cur.offsetTop - strip.clientHeight / 2 });
      graph.querySelector('line.at')?.setAttribute('x1', String(at + 1));
      graph.querySelector('line.at')?.setAttribute('x2', String(at + 1));
    }

    const ys = moves.map((m) => 1 - winningChances(m.after.score, game.colour));
    const graph = svg('svg', { viewBox: `0 0 ${moves.length} 2`, preserveAspectRatio: 'none', class: 'graph', role: 'img', 'aria-label': 'Your winning chances through the game; higher is better for you' },
      svg('polygon', { points: `0,2 0,1 ${ys.map((y, i) => `${i + 1},${y}`).join(' ')} ${moves.length},2` }),
      svg('line', { x1: 0, x2: moves.length, y1: 1, y2: 1, class: 'even' }), svg('line', { x1: 0, x2: 0, y1: 0, y2: 2, class: 'at' }));
    graph.addEventListener('click', (e) => {
      const r = graph.getBoundingClientRect();
      go(Math.round((((e as MouseEvent).clientX - r.left) / r.width) * moves.length) - 1);
    });
    const nextMistake = () => {
      const all = moves.flatMap((m, i) => (mine(m) && isMistake(m.classification) ? [i] : []));
      const next = all.find((i) => i > at) ?? all[0];
      if (next === undefined) app.notify('No Mistakes of yours in this game.'); else go(next);
    };
    const acc = review.accuracy[game.colour], rough = roughRating(moves, game.colour);
    root.append(
      h('div', {}, board.el, h('div', { class: 'row steps' },
        h('button', { type: 'button', 'aria-label': 'Previous move', onclick: () => go(at - 1) }, '‹'),
        h('button', { type: 'button', class: 'main', onclick: nextMistake }, 'Next Mistake'),
        h('button', { type: 'button', 'aria-label': 'Next move', onclick: () => go(at + 1) }, '›'))),
      h('div', {}, title, h('p', { class: 'quiet' }, [game.result, game.date, game.source === 'ladder' && (game.rated ? 'Rated' : 'Unrated'), acc !== null && `${acc.toFixed(0)}% accuracy`, rough && `played like ~${rough} (rough estimate)`].filter(Boolean).join(' · ')),
        graph, strip, verdict, coach, tools));
    go(at, prefix);
  }
}
