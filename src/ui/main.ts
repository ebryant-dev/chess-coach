import './styles.css';
import { Coach } from '../core/coach.ts';
import { dueDrills, isDue, passes, schedule } from '../core/drills.ts';
import { asSide, importPgn, tryMove } from '../core/game.ts';
import { FIRST_RUNG, LADDER, promotion, rungLabel, won } from '../core/ladder.ts';
import { ladderRating, lichessTrend } from '../core/ratings.ts';
import { analysePosition } from '../core/reviewer.ts';
import type { Colour, Drill, Game, Theme } from '../core/types.ts';
import { connectCoach, openStore } from '../platform/claude.ts';
import { startEngine } from '../platform/stockfish.ts';
import { App } from './app.ts';
import { Board } from './board.ts';
import { coachPanel } from './coachPanel.ts';
import { indexMoves } from '../core/notation.ts';
import { h, notated } from './dom.ts';
import { arcScreen, lessonScreen, lessonTheme, upNext, writingScreen, type LessonNav } from './lessonScreens.ts';
import { unfinished } from '../core/lessons.ts';
import { newGame, playScreen, practiceGame } from './playScreen.ts';
import { MARK, reviewScreen } from './reviewScreen.ts';

const main = document.getElementById('app')!, nav = document.getElementById('nav')!;
let leaving = new AbortController();
let app: App;

type Tab = 'home' | 'lessons' | 'drills' | 'games';
/** Swaps the screen and cancels whatever the old one was doing. */
function show(tab: Tab | null, make: (signal: AbortSignal) => HTMLElement) {
  leaving.abort();
  leaving = new AbortController();
  main.replaceChildren(make(leaving.signal));
  main.scrollTop = 0;
  const tabs: [Tab, string, () => void][] = [['home', 'Home', home], ['lessons', 'Lessons', () => lessonNav.arc()], ['drills', 'Drills', () => drills()], ['games', 'Games', games]];
  nav.replaceChildren(...tabs.map(([id, label, go]) => h('button', { type: 'button', 'aria-current': id === tab ? 'page' : undefined, onclick: go }, label)));
}

function notify(message: string) {
  document.querySelector('.toast')?.remove();
  const t = h('p', { class: 'toast', role: 'status' }, message);
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
}

const openReview = (g: Game, ply?: number) => show(null, (s) => reviewScreen(app, g, s, ply));
const openPlay = (g: Game) => show(null, (s) => playScreen(app, g, s, (end) => (end.pgn ? openReview(end) : home())));

const lessonNav: LessonNav = {
  arc: () => show('lessons', () => arcScreen(app, lessonNav)),
  theme: (t) => show('lessons', () => lessonTheme(app, t, lessonNav)),
  start: (t) => {
    const ready = unfinished(t, [...app.data.lessons.values()]);
    if (ready) lessonNav.open(ready); else show('lessons', (s) => writingScreen(app, t, s, lessonNav));
  },
  check: (t) => lessonNav.open(app.planLesson(t)),
  open: (l) => show('lessons', (s) => lessonScreen(app, l, s, lessonNav)),
  drills: (t) => drills(t),
};

function home() {
  show('home', () => {
    const all = app.games, open = all.find((g) => g.source === 'ladder' && g.result === '*');
    const current = app.settings.rung ?? FIRST_RUNG, up = promotion(all, current);
    const rung = h('select', { id: 'rung' }, ...LADDER.map((r) => h('option', { value: r.rating }, `${rungLabel(r)}${r.estimate ? ' (estimate)' : ''}`)));
    rung.value = String(up?.rating ?? current);
    const side = h('select', { id: 'side' }, h('option', { value: 'random' }, 'Random'), h('option', { value: 'w' }, 'White'), h('option', { value: 'b' }, 'Black'));
    const begin = () => openPlay(newGame(app, Number(rung.value), side.value === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : (side.value as Colour)));
    const ladder = ladderRating(all), trend = lichessTrend(all), due = app.drills.filter((d) => isDue(d, Date.now())).length;
    const next = upNext(app);
    const preview = new Board();
    const shown = open ?? all[0];
    const lastPosition = shown?.pgn ? app.data.reviews.get(shown.id)?.moves.at(-1)?.fenAfter : undefined;
    preview.set({ fen: lastPosition ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', side: shown?.colour ?? 'w' });
    preview.el.inert = true;
    const change = trend.length > 1 ? trend.at(-1)! - trend[0] : 0;
    return h('div', { class: 'screen split' },
      h('div', {}, preview.el),
      h('div', {}, h('h1', {}, 'Chess Coach'),
        !app.store.durable && h('p', { class: 'note' }, "Games are saved in this browser only, because Claude's storage isn't available here."),
        open && h('button', { type: 'button', class: 'main', onclick: () => openPlay(open) }, `Continue against ${open.opponent}`),
        up && h('p', { class: 'note' }, `Three wins in a row. Try the ${rungLabel(up)} Rung next.`),
        h('div', { class: 'row fields' }, h('label', {}, 'Rung', rung), h('label', {}, 'You play', side)),
        h('button', { type: 'button', class: open ? '' : 'main', onclick: begin }, 'Play a rated game'),
        h('dl', {},
          h('div', {}, h('dt', {}, 'Ladder rating'), h('dd', {}, ladder ? ladder.rating : '–'), h('dd', { class: 'quiet' }, ladder ? `From ${ladder.games} rated game${ladder.games > 1 ? 's' : ''} here. An estimate.` : 'Finish a rated game to start it.')),
          h('div', {}, h('dt', {}, 'Lichess rating'), h('dd', {}, trend.at(-1) ?? '–'), h('dd', { class: 'quiet' }, trend.length ? `${change ? `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} since your first import. ` : ''}Against people.` : 'Import a game to record it.'))),
        h('h2', {}, 'Work on'),
        app.themes.length ? h('ol', { class: 'themes' }, ...app.themes.slice(0, 3).map((t) => h('li', {}, h('button', { type: 'button', onclick: () => theme(t.theme) }, h('b', {}, t.theme), h('span', { class: 'quiet' }, `${t.recent} in the last 30 days, ${t.previous} in the 30 before`)))))
          : h('p', { class: 'quiet' }, 'Your most common Themes show up here once the Coach has explained some Mistakes.'),
        h('div', { class: 'row wrap' }, next && h('button', { type: 'button', onclick: () => lessonNav.start(next) }, `Lesson: ${next}`),
        h('button', { type: 'button', onclick: () => drills() }, due ? `Practice ${Math.min(due, 5)} Drill${due > 1 ? 's' : ''}` : 'See all Drills'))));
  });
}

function theme(name: Theme) {
  show(null, () => h('div', { class: 'screen narrow' }, h('h1', {}, name[0].toUpperCase() + name.slice(1)),
    h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'main', onclick: () => lessonNav.theme(name) }, 'Learn this Theme'), h('button', { type: 'button', onclick: () => drills(name) }, 'Practice your Drills')),
    h('ul', { class: 'list' }, ...[...app.data.mistakes.values()].filter((m) => m.theme === name).sort((a, b) => b.createdAt - a.createdAt).map((m) => {
      const g = app.data.games.get(m.gameId), r = app.data.reviews.get(m.gameId)?.moves[m.ply - 1];
      return g && r ? h('li', {}, h('button', { type: 'button', onclick: () => openReview(g, m.ply) }, h('b', { class: m.classification }, `${r.san} ${MARK[m.classification]}`), h('span', { class: 'quiet' }, `Move ${Math.ceil(m.ply / 2)} against ${g.opponent}, ${g.date}`))) : null;
    }))));
}

function games() {
  show('games', () => {
    const pgn = h('textarea', { id: 'pgn', rows: 5, placeholder: '[Event "Rated blitz game"] …', spellcheck: 'false' });
    const name = h('input', { id: 'lichess-name', value: app.settings.lichessName ?? '', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
    const out = h('div', { 'aria-live': 'polite' });
    const add = (g: Game) => { app.save('games', g); openReview(g); };
    const submit = (e: Event) => {
      e.preventDefault();
      const who = name.value.trim();
      if (who !== (app.settings.lichessName ?? '')) app.saveSettings({ lichessName: who });
      const r = importPgn(pgn.value, who, Date.now());
      if (!r.ok) return out.replaceChildren(h('p', { class: 'error' }, r.error));
      const old = app.data.games.get(r.game.id);
      if (old) return out.replaceChildren(h('p', {}, 'You already imported this game. '), h('button', { type: 'button', onclick: () => openReview(old) }, 'Open it'));
      if (!r.needsSide) return add(r.game);
      out.replaceChildren(h('p', {}, who ? `${who} isn't a player in this game. Which side were you?` : 'Which side were you?'),
        h('div', { class: 'row' }, ...(['w', 'b'] as const).map((c) => h('button', { type: 'button', onclick: () => add(asSide(r.game, c)) }, c === 'w' ? 'White' : 'Black'))));
    };
    return h('div', { class: 'screen narrow' }, h('h1', {}, 'Games'),
      h('form', { onsubmit: submit }, h('label', {}, 'Your Lichess username', name), h('label', {}, 'Paste a game (PGN)', pgn), h('button', { class: 'main' }, 'Import and review'), out),
      app.games.length ? h('ul', { class: 'list' }, ...app.games.map((g) => h('li', {}, h('button', { type: 'button', onclick: () => (g.source === 'ladder' && g.result === '*' ? openPlay(g) : g.pgn ? openReview(g) : undefined) },
        h('b', {}, g.opponent), h('span', { class: 'quiet' }, [g.result === '*' ? (g.source === 'ladder' ? 'In progress' : 'No result') : g.result === '1/2-1/2' ? 'Draw' : won(g) ? 'Won' : 'Lost', g.date, g.source === 'lichess' ? 'Lichess' : g.rated ? 'Rated' : 'Unrated'].join(' · '))))))
        : h('p', { class: 'quiet' }, 'Games you play or import are listed here.'));
  });
}

function drills(only?: Theme) {
  show('drills', (signal) => {
    const queue = dueDrills(app.drills, Date.now(), only), count = queue.length;
    const body = h('div', { class: 'screen split' });
    const used = [...new Set(app.drills.map((d) => d.theme).filter((t): t is Theme => !!t))];
    const filter = h('select', { id: 'drill-theme', onchange: () => drills((filter.value || undefined) as Theme | undefined) }, h('option', { value: '' }, 'All Themes'), ...used.map((t) => h('option', { value: t }, t)));
    filter.value = only ?? '';
    const next = () => {
      const d = queue.shift();
      if (!d) {
        const list = app.drills.filter((x) => !only || x.theme === only).sort((a, b) => a.due - b.due);
        body.replaceChildren(h('div', { class: 'wide' }, h('h1', {}, 'Drills'), used.length > 0 && h('label', {}, 'Theme', filter),
          h('p', {}, count ? `Done: ${count} Drill${count > 1 ? 's' : ''}.` : app.drills.length ? 'Nothing is due today. You can still practice any Drill; that leaves its schedule alone.' : 'Your Mistakes and Blunders become Drills after each Review.'),
          h('ul', { class: 'list' }, ...list.map((x) => {
            const g = app.data.games.get(x.gameId), last = x.history.at(-1);
            return h('li', {}, h('button', { type: 'button', onclick: () => body.replaceChildren(...one(x, true)) },
              h('b', {}, `Move ${Math.ceil(x.ply / 2)}${g ? ` against ${g.opponent}` : ''}`),
              h('span', { class: 'quiet' }, [x.theme, last ? (last.passed ? 'Solved last time' : 'Missed last time') : 'Not tried yet', isDue(x, Date.now()) ? 'due today' : `due ${day(x.due)}`].filter(Boolean).join(' · '))));
          })),
          list.length > 0 && h('p', { class: 'quiet' }, 'Drills come from your own games. Play or import another game to get more.')));
        return;
      }
      body.replaceChildren(...one(d));
    };
    const day = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    /** Practice is a repeat outside the schedule: it never changes when a Drill is due. */
    const one = (d: Drill, practice = false): HTMLElement[] => {
      const side = d.fen.split(' ')[1] as Colour, g = app.data.games.get(d.gameId), board = new Board();
      const say = h('p', { class: 'status', 'aria-live': 'polite' }, `${side === 'w' ? 'White' : 'Black'} to move. Find the best move.`), after = h('div');
      // After a miss, play resumes from the Drill itself, so the better move can be tried.
      const keepPlaying = (first?: string) => show('drills', (s) => playScreen(app, practiceGame(side, g?.rung ?? app.settings.rung ?? FIRST_RUNG), s, () => drills(only), { fen: d.fen, first }));
      const setup = () => board.set({ fen: d.fen, side, onMove: attempt });
      async function attempt(uci: string) {
        const played = tryMove(d.fen, uci);
        if (!played) return;
        board.set({ fen: played.fen, side, last: uci });
        say.textContent = `Checking ${played.san}…`;
        try {
          const ok = uci === d.best || passes((await analysePosition(app.engine, d.fen)).score, (await analysePosition(app.engine, played.fen)).score, side);
          if (signal.aborted) return;
          if (!practice) app.save('drills', schedule(app.data.drills.get(d.id) ?? d, ok, Date.now()));
          const best = tryMove(d.fen, d.best)?.san;
          const verdict = ok ? `Yes, ${played.san} works.${uci === d.best ? '' : ` The engine's first choice was ${best}.`}` : `${played.san} isn't it. The better move was ${best}.${practice ? '' : ' This one comes back tomorrow.'}`;
          say.replaceChildren(notated(verdict, indexMoves([{ fen: d.fen, line: [] }]), (s) => board.show(s)));
          if (!ok) board.set({ fen: d.fen, side, arrows: [{ from: d.best.slice(0, 2), to: d.best.slice(2, 4), kind: 'best' }] });
          const move = app.data.reviews.get(d.gameId)?.moves[d.ply - 1];
          after.replaceChildren(h('div', { class: 'row wrap' },
            h('button', { type: 'button', class: ok ? '' : 'main', onclick: () => body.replaceChildren(...one(d, true)) }, 'Try again'),
            h('button', { type: 'button', class: ok ? 'main' : '', onclick: next }, queue.length ? 'Next Drill' : practice ? 'All Drills' : 'Finish'),
            h('button', { type: 'button', onclick: () => keepPlaying(ok ? uci : undefined) }, 'Keep playing')),
            ...(move ? [h('p', { class: 'quiet' }, notated(`In the game you played ${move.san}.`, indexMoves([{ fen: d.fen, line: [] }]), (s) => board.show(s))), coachPanel(app, d.id, move, () => {}, (s) => board.show(s))] : []));
        } catch (e) { if (!signal.aborted) { setup(); say.textContent = (e as Error).message; } }
      }
      setup();
      return [h('div', {}, board.el), h('div', {}, h('h1', {}, practice ? 'Practice Drill' : `Drill ${count - queue.length} of ${count}`), say, after,
        g && h('p', { class: 'quiet' }, `From your game against ${g.opponent}, ${g.date}, move ${Math.ceil(d.ply / 2)}. `, h('button', { type: 'button', class: 'link', onclick: () => openReview(g, d.ply) }, 'Open the game')),
        used.length > 0 && h('label', {}, 'Theme', filter))];
    };
    next();
    return body;
  });
}

async function start() {
  const engine = startEngine();
  app = new App(engine, await openStore());
  app.notify = notify;
  try { await app.load(); }
  catch { main.replaceChildren(h('p', { class: 'error' }, "Your saved games couldn't be loaded. Reload the page to try again.")); return; }
  home();
  engine.ready().catch((e: Error) => document.body.prepend(h('p', { class: 'banner', role: 'alert' }, `The chess engine didn't start, so play and Reviews won't work. ${e.message}`)));
  const provider = await connectCoach().catch(() => null);
  if (provider) app.coach = new Coach(provider);
}
void start();
