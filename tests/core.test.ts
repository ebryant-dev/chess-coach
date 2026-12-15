import { describe, expect, it, vi } from 'vitest';
import { classify, moveAccuracy, winningChances } from '../src/core/classifier.ts';
import { Coach, engineFacts, parseClaims, practiceFacts, type PracticeView } from '../src/core/coach.ts';
import { DAY, drillFrom, dueDrills, isDue, passes, schedule } from '../src/core/drills.ts';
import { START_FEN, LiveGame, asSide, describeLine, importPgn, lineToSan, pliesOf, tryMove } from '../src/core/game.ts';
import { indexFor, indexMoves, readNotation } from '../src/core/notation.ts';
import { promotion } from '../src/core/ladder.ts';
import { eloAfter, ladderRating } from '../src/core/ratings.ts';
import { recheck, reviewGame } from '../src/core/reviewer.ts';
import { themeStats } from '../src/core/themes.ts';
import { UciEngine, parseSearch } from '../src/core/uci.ts';
import { ARC, answers, nextTheme, planLesson, standing } from '../src/core/lessons.ts';
import POSITIONS from '../src/core/positions.json' with { type: 'json' };
import { THEMES } from '../src/core/types.ts';
import type { Analysis, Classification, Game, Lesson, Mistake, Position, ReviewedMove, Score, Teaching, Theme } from '../src/core/types.ts';

const game = (over: Partial<Game> = {}): Game => ({
  id: 'g', source: 'ladder', pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#', colour: 'b', result: '1-0',
  date: '2026-12-14', opponent: 'Stockfish', rung: 600, rated: true, coachUsed: false, createdAt: 1, ...over,
});
const LICHESS = `[Event "Rated blitz game"]
[Site "https://lichess.org/AbCd1234"]
[White "Learner"]
[Black "Someone"]
[Result "0-1"]
[UTCDate "2026.12.01"]
[WhiteElo "1012"]
[BlackElo "1533"]

1. f3 { [%eval -0.6] [%clk 0:05:00] } e5 2. g4 Qh4# 0-1`;

describe('Classifier', () => {
  const cases: [string, Score, Score, 'w' | 'b', Classification][] = [
    ['no drop', { cp: 20 }, { cp: 20 }, 'w', 'good'],
    ['an improvement', { cp: 20 }, { cp: 90 }, 'w', 'good'],
    ['a small drop', { cp: 0 }, { cp: -50 }, 'w', 'good'],
    ['an inaccuracy', { cp: 0 }, { cp: -60 }, 'w', 'inaccuracy'],
    ['a mistake', { cp: 0 }, { cp: -120 }, 'w', 'mistake'],
    ['a blunder', { cp: 0 }, { cp: -300 }, 'w', 'blunder'],
    ["Black's blunder", { cp: 0 }, { cp: 300 }, 'b', 'blunder'],
    ['the same drop when already winning', { cp: 900 }, { cp: 600 }, 'w', 'inaccuracy'],
    ['walking into mate', { cp: 0 }, { mate: -3 }, 'w', 'blunder'],
    ['walking into mate when nearly lost', { cp: -800 }, { mate: -3 }, 'w', 'mistake'],
    ['walking into mate when lost', { cp: -1200 }, { mate: -3 }, 'w', 'inaccuracy'],
    ['being checkmated next', { cp: 0 }, { won: 'w' }, 'b', 'blunder'],
    ['losing a forced mate', { mate: 2 }, { cp: 100 }, 'w', 'blunder'],
    ['losing a mate but still crushing', { mate: 2 }, { cp: 1200 }, 'w', 'inaccuracy'],
    ['a slower mate', { mate: 2 }, { mate: 5 }, 'w', 'good'],
    ['already being mated', { mate: -4 }, { mate: -3 }, 'w', 'good'],
  ];
  it.each(cases)('%s', (_, before, after, side, want) => expect(classify(before, after, side, false)).toBe(want));
  it("calls the engine's own move Best", () => expect(classify({ cp: 0 }, { cp: -70 }, 'w', true)).toBe('best'));
  it('is symmetric between sides', () => expect(winningChances({ cp: 150 }, 'w')).toBeCloseTo(-winningChances({ cp: 150 }, 'b')));
  it('keeps accuracy between 0 and 100', () => {
    expect(moveAccuracy(0)).toBe(100);
    expect(moveAccuracy(2)).toBe(0);
    expect(moveAccuracy(0.2)).toBeLessThan(moveAccuracy(0.1));
  });
});

describe('Game model', () => {
  it('rejects illegal moves', () => {
    expect(tryMove(START_FEN, 'e2e5')).toBeNull();
    expect(new LiveGame().move('e7e5')).toBe(false);
  });
  it('round-trips PGN', () => {
    const g = new LiveGame();
    for (const m of ['e2e4', 'e7e5', 'g1f3']) expect(g.move(m)).toBe(true);
    expect(new LiveGame(g.pgn).fen).toBe(g.fen);
  });
  it('takes back to the learner and no further', () => {
    const g = new LiveGame();
    g.move('e2e4'); g.move('e7e5');
    expect(g.takeBack('w')).toBe(true);
    expect(g.fen).toBe(START_FEN);
    expect(g.takeBack('w')).toBe(false);
  });
  it('plays on from a position and takes back to it', () => {
    const fen = 'r1bqk1nr/2pp1p2/p1nb3p/1p2p1p1/2BPP3/2N1BN2/PPPQ1PPP/R3K2R w KQkq - 0 8', g = new LiveGame('', fen);
    g.move('d4e5'); g.move('c6e5');
    expect(g.plies.map((p) => p.san)).toEqual(['dxe5', 'Nxe5']);
    expect(g.takeBack('w')).toBe(true);
    expect(g.fen).toBe(fen);
  });
  it('does not take back when only the engine has moved', () => {
    const g = new LiveGame(); g.move('e2e4');
    expect(g.takeBack('b')).toBe(false);
    expect(g.sans).toEqual(['e4']);
  });
  it('imports a Lichess game for the saved username', () => {
    const r = importPgn(LICHESS, 'learner', 5);
    if (!r.ok) throw new Error(r.error);
    expect(r.needsSide).toBe(false);
    expect(r.game).toMatchObject({ id: 'lichess-AbCd1234', colour: 'w', opponent: 'Someone', myRating: 1012, opponentRating: 1533, date: '2026-12-01', result: '0-1', rated: false });
    expect(pliesOf(r.game.pgn)).toHaveLength(4);
    expect(asSide(r.game, 'b')).toMatchObject({ colour: 'b', opponent: 'Learner', myRating: 1533, opponentRating: 1012 });
  });
  it('gives the same game the same id', () => {
    const noLink = LICHESS.replace(/\[Site.*\n/, '');
    const [a, b] = [importPgn(noLink, 'x', 1), importPgn(noLink, 'x', 2)];
    expect(a.ok && b.ok && a.game.id === b.game.id).toBe(true);
  });
  it('asks for the side when the username is not in the game', () => {
    const r = importPgn(LICHESS, undefined, 1);
    expect(r.ok && r.needsSide).toBe(true);
  });
  it("reads Lichess's annotated PGN, even with text pasted above it", () => {
    const annotated = `document:
[Event "rated {rapid} game"]
[Site "https://lichess.org/game/abcd1234"]
[White "learner"]
[Black "someone"]
[Result "1-0"]

1. e4 { [%eval 0.18] [%clk 0:10:00] } 1... e5 { [%eval 0.22] } 2. Nf3 { [%eval 0.18] } { C40 King's Knight Opening } 2... a6?! { (0.18 → 0.71) Inaccuracy. Nc6 was best. } { [%eval 0.71] } (2... Nc6 3. Bb5 a6) 3. Nxe5 { [%eval 0.6] } { White wins on time. } 1-0

`;
    const r = importPgn(annotated, 'Learner', 5);
    expect(r).toMatchObject({ ok: true, needsSide: false, game: { id: 'lichess-abcd1234', colour: 'w', result: '1-0' } });
    expect(r.ok && pliesOf(r.game.pgn).map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3', 'a6', 'Nxe5']);
  });
  it.each(['', 'hello', '1. e4 e5 2. Ke3'])('explains a broken PGN: %j', (t) => expect(importPgn(t, 'x', 1).ok).toBe(false));
});

/** A stub Engine that returns fixed evaluations in order. */
const stub = (list: Partial<Analysis>[]) => {
  let i = 0;
  return { analyse: async (): Promise<Analysis> => ({ score: { cp: 0 }, line: [], depth: 1, ...list[i++] }) };
};

describe('Reviewer', () => {
  it("reviews every move, and keeps Mistakes and Drills to the learner's", async () => {
    const engine = stub([
      { score: { cp: 20 }, best: 'e2e4' }, { score: { cp: 20 }, best: 'e7e5' }, { score: { cp: 20 }, best: 'g1f3' },
      { score: { cp: -20 }, best: 'b8c6' }, { score: { cp: -20 }, best: 'g1f3' }, { score: { cp: 0 }, best: 'g7g6' },
      { score: { mate: 1 }, best: 'h5f7' },
    ]);
    const progress = vi.fn();
    const r = await reviewGame(game(), engine, 9, progress);
    expect(r.review.moves.map((m) => m.classification)).toEqual(['best', 'best', 'good', 'best', 'good', 'blunder', 'best']);
    expect(r.mistakes).toEqual([{ id: 'g-6', gameId: 'g', ply: 6, classification: 'blunder', createdAt: 9 }]);
    expect(r.drills).toHaveLength(1);
    expect(r.drills[0]).toMatchObject({ best: 'g7g6', due: 9 });
    expect(progress).toHaveBeenLastCalledWith(8, 8);
  });
  it('brings Mistakes and Drills into line after a deeper check', async () => {
    const r = await reviewGame(game(), stub([...Array(5).fill({ best: 'a2a3' }), { best: 'g7g6' }, { score: { mate: 1 } }]), 9);
    const old = { mistake: { ...r.mistakes[0], theme: 'missed mate' as const }, drill: { ...r.drills[0], streak: 2 } };
    const a = (cp: number, best: string): Analysis => ({ score: { cp }, best, line: [], depth: 20 });
    const milder = recheck(game(), r.review, 6, a(0, 'd8e7'), a(130, 'h5f7'), 20, old);
    expect(milder.mistake).toMatchObject({ classification: 'mistake', theme: 'missed mate', createdAt: 9 });
    expect(milder.drill).toMatchObject({ best: 'd8e7', streak: 2 });
    expect(milder.review.accuracy.b!).toBeGreaterThan(r.review.accuracy.b!);
    expect(recheck(game(), r.review, 6, a(0, 'd8e7'), a(10, 'h5f7'), 20, old)).toMatchObject({ mistake: null, drill: null });
    expect(recheck(game(), r.review, 5, a(0, 'd2d4'), a(-300, 'h5f7'), 20)).toMatchObject({ mistake: null, drill: null });
  });
  it('stops when cancelled', async () => {
    const c = new AbortController(); c.abort();
    await expect(reviewGame(game(), stub([]), 1, undefined, c.signal)).rejects.toThrow();
  });
});

describe('Ratings and Ladder', () => {
  it('moves Elo by half of K between equals', () => expect(eloAfter(1000, 1000, 1)).toBe(1016));
  it('counts only Rated ladder games', () => {
    expect(ladderRating([game({ rated: false }), game({ source: 'lichess' }), game({ coachUsed: true }), game({ result: '*' })])).toBeNull();
    expect(ladderRating([game()])).toEqual({ rating: 584, games: 1 });
  });
  it('suggests the next Rung after three straight wins', () => {
    const wins = [1, 2, 3].map((n) => game({ colour: 'w', createdAt: n }));
    expect(promotion(wins, 600)?.rating).toBe(800);
    expect(promotion(wins.slice(1), 600)).toBeNull();
    expect(promotion([...wins, game({ createdAt: 4 })], 600)).toBeNull();
    expect(promotion(wins, 800)).toBeNull();
  });
});

describe('Drills', () => {
  const move = { ply: 6, classification: 'blunder', fenBefore: 'f', before: { best: 'g7g6' } } as ReviewedMove;
  const d = drillFrom('g', move, 0)!;
  it('spaces passes out and brings misses back tomorrow', () => {
    const one = schedule(d, true, 0), two = schedule(one, true, 0), three = schedule(two, true, 0);
    expect([one, two, three].map((x) => x.intervalDays)).toEqual([1, 6, 15]);
    const miss = schedule(three, false, 0);
    expect(miss).toMatchObject({ intervalDays: 1, streak: 0, due: DAY });
    expect(miss.ease).toBeLessThan(three.ease);
  });
  it('never drops ease below 1.3', () => {
    let x = d; for (let i = 0; i < 20; i++) x = schedule(x, false, 0);
    expect(x.ease).toBe(1.3);
  });
  it('accepts a move as good as the best', () => {
    expect(passes({ cp: 300 }, { cp: 290 }, 'w')).toBe(true);
    expect(passes({ cp: 300 }, { cp: 100 }, 'w')).toBe(false);
    expect(passes({ cp: -300 }, { cp: -290 }, 'b')).toBe(true);
  });
  it('skips inaccuracies', () => expect(drillFrom('g', { ...move, classification: 'inaccuracy' }, 0)).toBeNull());
  it('lists only due Drills', () => expect(dueDrills([d, { ...d, due: 3 * DAY }], 5)).toEqual([d]));
  it('brings an evening miss back the next morning, not the same night', () => {
    const evening = new Date(2026, 11, 14, 19, 42).getTime(), miss = schedule(d, false, evening);
    expect(isDue(miss, new Date(2026, 11, 14, 23, 50).getTime())).toBe(false);
    expect(isDue(miss, new Date(2026, 11, 15, 7, 0).getTime())).toBe(true);
  });
});

describe('Themes', () => {
  it('ranks by recent count and ignores untagged Mistakes', () => {
    const m = (theme: Mistake['theme'], createdAt: number): Mistake => ({ id: '', gameId: '', ply: 1, classification: 'blunder', theme, createdAt });
    const now = 100 * DAY;
    expect(themeStats([m('fork', now), m('pin', now - 40 * DAY), m('pin', now - 40 * DAY), m(undefined, now)], now))
      .toEqual([{ theme: 'fork', count: 1, recent: 1, previous: 0 }, { theme: 'pin', count: 2, recent: 0, previous: 2 }]);
  });
});

describe('Coach', () => {
  const m: ReviewedMove = {
    ...pliesOf(game().pgn)[5], classification: 'blunder', loss: 1,
    before: { score: { cp: 0 }, best: 'g7g6', line: ['g7g6', 'h5f3'], depth: 9 },
    after: { score: { mate: 1 }, best: 'h5f7', line: ['h5f7'], depth: 9 },
  };
  const who = { level: 'beginner', topThemes: [] };
  const reply = {
    question: 'What is the queen aiming at?', summary: 'Check for threats first.', theme: 'Missed mate',
    claims: [{ text: 'A', confidence: 'Certain', fact: 'F3' }, { text: 'B', confidence: 'Certain' }, { text: 'C' }, { text: '' }],
    arrows: [{ from: 'h5', to: 'f7' }, { from: 'zz', to: 'f7' }],
  };
  it('gives the model the engine facts in readable moves', async () => {
    const json = vi.fn(async (_prompt: string) => reply);
    await new Coach({ json }).explain('x', m, who);
    for (const f of engineFacts(m)) expect(json.mock.calls[0][0]).toContain(f.text);
    expect(engineFacts(m).map((f) => f.text).join(' ')).toMatch(/first choice was g6.*White has forced mate in 1|White has forced mate in 1.*first choice was g6/);
  });
  it('tags every claim, and keeps Certain for cited engine facts', async () => {
    const e = await new Coach({ json: async () => reply }).explain('x', m, who);
    expect(e.claims.map((c) => c.confidence)).toEqual(['Certain', 'Likely', 'Guessing']);
    expect(e.arrows).toEqual([{ from: 'h5', to: 'f7' }]);
    expect(e.theme).toBe('missed mate');
  });
  it('asks, explains and tags with one model call', async () => {
    const json = vi.fn(async () => reply), c = new Coach({ json });
    await Promise.all([c.ask('x', m, who), c.explain('x', m, who), c.tagTheme('x', m, who)]);
    expect(json).toHaveBeenCalledTimes(1);
  });
  it('can retry after a failure', async () => {
    const json = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce({ code: 'rate_limited' }).mockResolvedValue(reply);
    const c = new Coach({ json });
    await expect(c.explain('x', m, who)).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(c.explain('x', m, who)).resolves.toBeTruthy();
  });
  it('rejects an answer with no claims', async () => {
    await expect(new Coach({ json: async () => 'hi' }).explain('x', m, who)).rejects.toMatchObject({ code: 'invalid_json' });
  });
  it('drops a Certain that cites a made-up fact', () => expect(parseClaims([{ text: 'x', confidence: 'Certain', fact: 'F99' }], engineFacts(m))[0].confidence).toBe('Likely'));
});

describe('Notation', () => {
  const taps = (text: string, index = indexMoves([{ fen: START_FEN, line: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] }])) =>
    readNotation(text, index).flatMap((s) => (s.show ? [[s.text, 'uci' in s.show ? s.show.uci : s.show.square]] : []));
  it('finds moves from the line and other legal moves', () => {
    expect(taps('Play Nf3, then Nc6. Or start with Nh3 or 1.d4!')).toEqual([['Nf3', 'g1f3'], ['Nc6', 'b8c6'], ['Nh3', 'g1h3'], ['d4', 'd2d4']]);
  });
  it('shows each move from the position it was played in', () => {
    const s = readNotation('Nc6', indexMoves([{ fen: START_FEN, line: ['e2e4', 'b8c6'] }]))[0].show;
    expect(s && 'fen' in s && s.fen.split(' ')[1]).toBe('b');
  });
  it('tells a square from a pawn move', () => {
    expect(taps('White plays e4.')).toEqual([['e4', 'e2e4']]);
    expect(taps('The pawn on e4 is safe.')).toEqual([['e4', 'e4']]);
  });
  it('leaves impossible moves and ordinary words alone', () => {
    expect(taps('Qxh7 is not possible. Be bold, a1-style.')).toEqual([]);
  });
  it('keeps the text whole', () => {
    const text = 'After Nf3 the knight eyes e5; O-O comes later.';
    expect(readNotation(text, new Map()).map((s) => s.text).join('')).toBe(text);
  });
  it('reads checks, captures, castling and promotion', () => {
    const index = indexMoves([{ fen: 'r3k3/1P6/8/8/8/8/8/4K2R w K - 0 1', line: [] }]);
    expect(taps('O-O, bxa8=Q+, Rh8+', index)).toEqual([['O-O', 'e1g1'], ['bxa8=Q+', 'b7a8q'], ['Rh8+', 'h1h8']]);
  });
  it('prefers the move actually played', () => {
    const p = pliesOf(game().pgn)[6];
    const none: Analysis = { score: { cp: 0 }, line: [], depth: 1 };
    expect(indexFor({ ...p, classification: 'best', loss: 0, before: none, after: none }).get('Qxf7')).toEqual({ fen: p.fenBefore, uci: 'h5f7' });
  });
});

describe('Questions in practice', () => {
  // The learner asked why Black didn't play bxc4 here.
  const fen = 'r1bqk1nr/2pp1p2/p2b3p/1p2N1p1/2B1P3/2N1B3/PPPQ1PPP/R3K2R b KQkq - 0 9', after = tryMove(fen, 'd6c5')!.fen;
  const view: PracticeView = {
    fen: after, learner: 'w', rung: 600, options: [{ uci: 'c4f7', score: { cp: 1167 }, line: ['c4f7', 'e8f8'] }],
    moves: [{
      ply: { ply: 4, colour: 'b', san: 'Bc5', uci: 'd6c5', fenBefore: fen, fenAfter: after }, random: true,
      options: [{ uci: 'd6e5', score: { cp: 536 }, line: ['d6e5', 'c4f7'] }, { uci: 'b5c4', score: { cp: 726 }, line: ['b5c4', 'd2d5', 'd8f6', 'd5a8'] }, { uci: 'd6c5', score: { cp: 1111 }, line: ['d6c5'] }],
    }],
  };
  const text = practiceFacts(view).map((f) => f.text).join('\n');
  it('says when a move was random, and ranks it', () => {
    expect(text).toContain('The app picked Bc5 at random');
    expect(text).toContain('ranks it 3 of 3 legal moves');
  });
  it('includes what would have followed the move they expected', () => expect(text).toContain('bxc4 Qd5 Qf6 Qxa8 (White is ahead by the equivalent of 7.3 pawns)'));
  it('passes the question, the facts and earlier answers to the model', async () => {
    const json = vi.fn(async (_p: string) => ({ claims: [{ text: 'It was random.', confidence: 'Certain', fact: 'F3' }, { text: 'x', confidence: 'Certain' }] }));
    const said = await new Coach({ json }).chat(view, [{ question: 'Earlier?', answer: [{ text: 'Before.', confidence: 'Likely' }] }], "Why didn't it take my bishop?");
    expect(said.map((c) => c.confidence)).toEqual(['Certain', 'Likely']);
    for (const part of ['take my bishop?', 'Earlier?', 'Before.', 'bishop c4', text.split('\n')[2]]) expect(json.mock.calls[0][0]).toContain(part);
  });
});

describe('Engine protocol', () => {
  it("flips Black's scores to White's point of view and ignores bounds", () => {
    const lines = ['info depth 5 seldepth 6 multipv 1 score cp 40 nodes 1 pv e7e5 g1f3', 'info depth 6 multipv 1 score cp 900 lowerbound nodes 1 pv a7a6', 'bestmove e7e5 ponder g1f3'];
    expect(parseSearch(lines, true)).toEqual({ score: { cp: -40 }, best: 'e7e5', line: ['e7e5', 'g1f3'], depth: 5 });
    expect(parseSearch(['info depth 9 score mate 2 pv a1a8', 'bestmove a1a8'], false).score).toEqual({ mate: 2 });
  });
  it('runs searches one at a time', async () => {
    let say = (_: string) => {}; const sent: string[] = [];
    const e = new UciEngine({
      send: (c) => { sent.push(c); if (c === 'uci') queueMicrotask(() => say('uciok')); if (c.startsWith('go')) queueMicrotask(() => say('bestmove e2e4')); },
      onLine: (l) => { say = l; }, onError: () => {},
    });
    await Promise.all([e.analyse(START_FEN), e.play(START_FEN, 1500)]);
    expect(sent.filter((c) => c.startsWith('go'))).toHaveLength(2);
    expect(sent.at(-3)).toContain('UCI_Elo value 1500');
  });
  it('suggests the strongest moves and leaves out poor ones', async () => {
    let say = (_: string) => {}; const sent: string[] = [];
    const e = new UciEngine({
      send: (c) => {
        sent.push(c);
        if (c === 'uci') queueMicrotask(() => say('uciok'));
        if (c.startsWith('go')) queueMicrotask(() => ['info depth 9 multipv 1 score cp 60 pv e7e5', 'info depth 9 multipv 2 score cp 40 pv c7c5', 'info depth 9 multipv 3 score cp -300 pv g7g5', 'bestmove e7e5'].forEach((l) => say(l)));
      },
      onLine: (l) => { say = l; }, onError: () => {},
    });
    const black = tryMove(START_FEN, 'e2e4')!.fen;
    expect(await e.suggest(black)).toEqual([{ uci: 'e7e5', score: { cp: -60 } }, { uci: 'c7c5', score: { cp: -40 } }]);
    await e.analyse(black);
    expect(sent.filter((c) => c.includes('MultiPV')).at(-1)).toBe('setoption name MultiPV value 1');
  });
  it('reports an engine that cannot start', async () => {
    let boom = (_: string) => {};
    const e = new UciEngine({ send: () => {}, onLine: () => {}, onError: (l) => { boom = l; } });
    const p = e.analyse(START_FEN); boom('blocked');
    await expect(p).rejects.toThrow('blocked');
  });
});

describe('Lessons', () => {
  const NOW = 1_800_000_000_000;
  const teaching: Teaching = { title: 't', idea: ['i'], mine: [], example: [], positions: [], recap: 'r' };
  const lesson = (theme: Theme, solved: number[], over: Partial<Lesson> = {}): Lesson => ({ ...planLesson(theme, [], [], NOW), teaching, runs: solved.map((s) => ({ at: NOW, solved: s })), ...over });
  const slip = (id: string, theme: Theme, createdAt = NOW, classification: Classification = 'blunder'): Mistake => ({ id, gameId: 'g', ply: 1, classification, theme, createdAt });

  it('covers every Theme once in the Arc', () => expect(ARC.flatMap((s) => s.themes).sort()).toEqual([...THEMES].sort()));
  it('has legal, distinct positions for every Theme', () => {
    for (const t of THEMES) {
      const list = (POSITIONS as unknown as Record<Theme, Position[]>)[t];
      expect(list.length, t).toBeGreaterThanOrEqual(15);
      for (const p of list) expect(lineToSan(p.fen, p.line, 99), p.id).toHaveLength(p.line.length);
    }
    const ids = Object.values(POSITIONS).flat().map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('knows a Theme after 3 of 4, or 4 of 4 when skipping ahead', () => {
    expect(standing('fork', [], [])).toBe('new');
    expect(standing('fork', [lesson('fork', [])], [])).toBe('started');
    expect(standing('fork', [lesson('fork', [2])], [])).toBe('learning');
    expect(standing('fork', [lesson('fork', [2, 4])], []), 'a replay').toBe('learning');
    expect(standing('fork', [lesson('fork', [2]), lesson('fork', [3])], [])).toBe('known');
    expect(standing('fork', [lesson('fork', [3], { teaching: undefined })], [])).toBe('learning');
    expect(standing('fork', [lesson('fork', [4], { teaching: undefined })], [])).toBe('known');
  });
  it('brings a known Theme back after three new Mistakes', () => {
    const since = [1, 2, 3].map((i) => slip(`m${i}`, 'fork', NOW + i));
    expect(standing('fork', [lesson('fork', [4])], since.slice(1))).toBe('known');
    expect(standing('fork', [lesson('fork', [4])], since)).toBe('learning');
  });
  it("picks the weakest Theme in the first unfinished stage, not a later stage's", () => {
    const slips = [slip('a', 'fork'), slip('b', 'fork'), slip('c', 'bad trade')];
    expect(nextTheme([], slips, themeStats(slips, NOW))).toBe('bad trade');
    const done = ARC[0].themes.map((t) => lesson(t, [4]));
    expect(nextTheme(done, slips, themeStats(slips, NOW))).toBe('fork');
    expect(nextTheme(THEMES.map((t) => lesson(t, [4])), [], [])).toBeNull();
  });
  it('uses new positions each time, and opens with the worst Mistake not shown yet', () => {
    const slips = [slip('small', 'pin', NOW, 'inaccuracy'), slip('big', 'pin', NOW - 5)];
    const first = planLesson('pin', [], slips, NOW), second = planLesson('pin', [first], slips, NOW + 1);
    expect([first.mistakeId, second.mistakeId]).toEqual(['big', 'small']);
    const ids = [first, second].flatMap((l) => [l.example, ...l.practice]).map((p) => p.id);
    expect(new Set(ids).size).toBe(10);
  });
  it('accepts an equal move, but nothing less than mate when there is a mate', () => {
    expect(answers({ cp: 300 }, { cp: 290 }, 'w')).toBe(true);
    expect(answers({ cp: 300 }, { cp: 50 }, 'w')).toBe(false);
    expect(answers({ mate: 1 }, { cp: 1500 }, 'w')).toBe(false);
    expect(answers({ mate: -2 }, { won: 'b' }, 'b')).toBe(true);
  });
  it('reads a fork and what it wins off the board', () => {
    const text = describeLine('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7', 'e8d7', 'c7a8']).join('\n');
    expect(text).toContain('the knight on c7 attacks: the rook on a8 (undefended), the king on e8');
    expect(text).toContain('White plays Nxa8, capturing the rook on a8');
    expect(text).toContain('won material worth about 5 pawns');
  });

  it('counts a piece that can be taken back', () => {
    const text = describeLine('2r3k1/3r4/8/8/N7/8/8/4K3 w - - 0 1', ['a4b6', 'd7c7', 'b6c8']).join('\n');
    expect(text).toContain('Black can then take back with Rxc8, which leaves White ahead by about 2 pawns');
  });

  const reply = (l: Lesson) => ({
    title: 'Win a piece', idea: ['Look first.'], recap: 'Look.', mine: [{ text: 'x', confidence: 'Certain', fact: 'F1' }],
    example: [{ text: 'y', confidence: 'Certain', fact: 'F2' }, { text: 'z', confidence: 'Certain', fact: 'F999' }],
    positions: l.practice.map(() => ({ hint: 'Look left.', why: [{ text: 'w' }] })),
  });
  it('gives the Coach every answer and keeps its claims tagged', async () => {
    const plan = planLesson('fork', [], [], NOW), json = vi.fn(async (_: string) => reply(plan) as unknown);
    const t = await new Coach({ json }).lesson(plan, undefined, { level: 'beginner', topThemes: [] });
    expect(t.example.map((c) => c.confidence)).toEqual(['Certain', 'Likely']);
    expect(t.positions[3].why[0].confidence).toBe('Guessing');
    expect(t.mine).toEqual([]);
    for (const p of [plan.example, ...plan.practice]) expect(json.mock.calls[0][0]).toContain(lineToSan(p.fen, p.line)[0]);
  });
  it('rejects a Lesson with a position left out', async () => {
    const plan = planLesson('fork', [], [], NOW), short = { ...reply(plan), positions: reply(plan).positions.slice(1) };
    await expect(new Coach({ json: async () => short }).lesson(plan, undefined, { level: '', topThemes: [] })).rejects.toMatchObject({ code: 'invalid_json' });
  });
});
