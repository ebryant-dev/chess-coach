import { Chess } from 'chess.js';
import { uciOf } from './game.ts';
import { THRESHOLDS, lossOf } from './classifier.ts';
import { rungOf } from './ladder.ts';
import type { Analysis, Candidate, Colour, Engine, Reply, Score, Suggestion } from './types.ts';

/** How UCI text reaches Stockfish: a Web Worker in the page, a process in tools. */
export interface Transport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (message: string) => void): void;
}

const QUICK = 'go depth 16 movetime 1000';
const EVERY_MOVE = 'go depth 14 movetime 1500';
const DEEP = 'go depth 24 movetime 8000';
const FULL_STRENGTH = ['setoption name UCI_LimitStrength value false', 'setoption name Skill Level value 20'];
const SUGGESTIONS = 3;
const START_TIMEOUT = 30_000;
const SEARCH_TIMEOUT = 30_000;

/** Stockfish over UCI. Commands queue, so callers never overlap a search. */
export class UciEngine implements Engine {
  private queue: Promise<unknown>;
  private listener: ((line: string) => void) | null = null;
  private fail: ((e: Error) => void) | null = null;
  private dead: Error | null = null;
  private io: Transport;
  private random: () => number;

  constructor(io: Transport, random = Math.random) {
    this.io = io;
    this.random = random;
    io.onLine((l) => this.listener?.(l));
    io.onError((m) => { this.dead = new Error(m); this.fail?.(this.dead); });
    this.queue = this.run(['uci'], (l) => l === 'uciok', START_TIMEOUT);
    this.queue.catch(() => {});
  }

  /** Resolves once Stockfish has answered; rejects if it can't start. */
  ready(): Promise<void> { return this.queue.then(() => {}); }

  private run(commands: string[], done: (line: string) => boolean, timeout: number): Promise<string[]> {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(this.dead);
      const lines: string[] = [];
      const finish = (act: () => void) => { clearTimeout(timer); this.listener = this.fail = null; act(); };
      const timer = setTimeout(() => finish(() => {
        this.dead = new Error('The chess engine stopped answering. Reload to restart it.');
        reject(this.dead);
      }), timeout);
      this.fail = (e) => finish(() => reject(e));
      this.listener = (l) => { lines.push(l); if (done(l)) finish(() => resolve(lines)); };
      for (const c of commands) this.io.send(c);
    });
  }

  private enqueue(commands: string[]): Promise<string[]> {
    const next = this.queue.then(() => this.run(commands, (l) => l.startsWith('bestmove'), SEARCH_TIMEOUT));
    this.queue = next.catch((e) => { if (this.dead) throw e; });
    this.queue.catch(() => {});
    return next;
  }

  async analyse(fen: string, opts: { deep?: boolean } = {}): Promise<Analysis> {
    const lines = await this.enqueue([
      ...FULL_STRENGTH, 'setoption name MultiPV value 1',
      `position fen ${fen}`, opts.deep ? DEEP : QUICK,
    ]);
    return parseSearch(lines, fen.split(' ')[1] === 'b');
  }

  /** Searches several moves at once, best first, each listed once. */
  private async several(fen: string, count: number, go: string): Promise<Candidate[]> {
    const lines = await this.enqueue([...FULL_STRENGTH, `setoption name MultiPV value ${count}`, `position fen ${fen}`, go]);
    const groups = new Map<number, string[]>();
    for (const l of lines) {
      const rank = Number(/ multipv (\d+) /.exec(l)?.[1] ?? 0);
      groups.set(rank, [...(groups.get(rank) ?? []), l]);
    }
    const found = new Map<string, Candidate>();
    for (const [rank, group] of [...groups].sort((a, b) => a[0] - b[0])) {
      const { score, line } = parseSearch(group, fen.split(' ')[1] === 'b');
      // A search cut short can leave the same move at two ranks; the higher one is newer.
      if (rank && line[0] && !found.has(line[0])) found.set(line[0], { uci: line[0], score, line });
    }
    return [...found.values()];
  }

  async suggest(fen: string): Promise<Suggestion[]> {
    const found = await this.several(fen, SUGGESTIONS, QUICK), side = fen.split(' ')[1] as Colour;
    return found.filter((s) => lossOf(found[0].score, s.score, side) < THRESHOLDS.inaccuracy).map(({ uci, score }) => ({ uci, score }));
  }

  candidates(fen: string): Promise<Candidate[]> { return this.several(fen, 256, EVERY_MOVE); }

  async play(fen: string, rating: number): Promise<Reply> {
    const rung = rungOf(rating);
    if (rung.randomness && this.random() < rung.randomness) {
      const moves = new Chess(fen).moves({ verbose: true });
      return { uci: uciOf(moves[Math.floor(this.random() * moves.length)]), random: true };
    }
    const lines = await this.enqueue([
      'setoption name MultiPV value 1', 'setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${rung.elo}`,
      `position fen ${fen}`, 'go movetime 500',
    ]);
    return { uci: lines.at(-1)!.split(' ')[1], random: false };
  }
}

/** Reads a search's output into an Analysis, flipped to White's point of view. */
export function parseSearch(lines: string[], blackToMove: boolean): Analysis {
  let score: Score = { cp: 0 }, line: string[] = [], depth = 0;
  const sign = blackToMove ? -1 : 1;
  for (const l of lines) {
    const m = /^info depth (\d+) .*?score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).*? pv (.+)$/.exec(l);
    if (!m || / (lower|upper)bound /.test(l)) continue;
    depth = Number(m[1]);
    score = m[2] === 'cp' ? { cp: sign * Number(m[3]) } : { mate: sign * Number(m[3]) };
    line = m[4].trim().split(' ');
  }
  const best = lines.at(-1)?.split(' ')[1];
  return { score, best: best && best !== '(none)' ? best : undefined, line, depth };
}
