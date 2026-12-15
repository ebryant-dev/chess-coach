import { Chess } from 'chess.js';
import type { Colour, Game, Ply, Score } from './types.ts';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? '');

function applyUci(chess: Chess, uci: string) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

/** Plays a UCI move. Returns null when it is illegal. */
export function tryMove(fen: string, uci: string): { fen: string; san: string } | null {
  const chess = new Chess(fen);
  try {
    const m = applyUci(chess, uci);
    return { fen: chess.fen(), san: m.san };
  } catch {
    return null;
  }
}

/** A UCI line as SAN, stopping at the first move that does not fit. */
export function lineToSan(fen: string, line: string[], max = 6): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of line.slice(0, max)) {
    try { out.push(applyUci(chess, uci).san); } catch { break; }
  }
  return out;
}

const PIECES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
/** Where everything stands, in words. Models misread FEN less when they have this too. */
export function describePosition(fen: string): string {
  const chess = new Chess(fen), all = chess.board().flat().filter((p) => p !== null);
  const list = (c: Colour) => all.filter((p) => p.color === c).map((p) => `${PIECES[p.type]} ${p.square}`).join(', ');
  return `White: ${list('w')}. Black: ${list('b')}. ${chess.turn() === 'w' ? 'White' : 'Black'} to move.`;
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const standsOn = (chess: Chess) => chess.board().flat().filter((p) => p !== null);

/** A line told in words, with what each of the mover's moves attacks and what the line wins. All of it read off the board. */
export function describeLine(fen: string, line: string[]): string[] {
  const chess = new Chess(fen), side = chess.turn(), them = side === 'w' ? 'b' : 'w';
  const name = (c: Colour) => (c === 'w' ? 'White' : 'Black');
  const balance = () => standsOn(chess).reduce((n, p) => n + (p.color === side ? 1 : -1) * VALUE[p.type], 0);
  const targets = () => standsOn(chess).filter((p) => p.color === them);
  const free = targets().filter((p) => p.type !== 'k' && chess.attackers(p.square, side).length && !chess.attackers(p.square, them).length);
  const start = balance(), out: string[] = [], moves: string[] = [];
  for (const [i, uci] of line.entries()) {
    const m = applyUci(chess, uci);
    moves.push(`${name(m.color)} ${i % 2 ? 'replies' : 'plays'} ${m.san}${m.captured ? `, capturing the ${PIECES[m.captured]} on ${m.isEnPassant() ? `${m.to[0]}${m.from[1]}` : m.to}` : ''}`);
    if (i % 2) continue;
    // A defended pawn is rarely the point of a move.
    const hit = targets().filter((p) => chess.attackers(p.square, side).includes(m.to) && (p.type !== 'p' || !chess.attackers(p.square, them).length));
    if (hit.length) out.push(`After ${m.san}, the ${PIECES[m.promotion ?? m.piece]} on ${m.to} attacks: ${hit.map((p) => `the ${PIECES[p.type]} on ${p.square}${p.type === 'k' ? '' : chess.attackers(p.square, them).length ? ' (defended)' : ' (undefended)'}`).join(', ')}.`);
  }
  const won = balance() - start, end = line.at(-1)!.slice(2, 4);
  const back = chess.moves({ verbose: true }).filter((m) => m.to === end && m.captured).sort((a, b) => VALUE[a.piece] - VALUE[b.piece])[0];
  const net = back ? won - VALUE[back.captured!] : won, pawns = (n: number) => `about ${n} pawn${n > 1 ? 's' : ''}`;
  return [
    `The answer: ${moves.join('; ')}.`,
    free.length ? `Before the answer, ${name(side)} attacks these undefended pieces: ${free.map((p) => `${PIECES[p.type]} on ${p.square}`).join(', ')}.` : '',
    ...out,
    chess.isCheckmate() ? `The line ends in checkmate. ${name(side)} wins.` : won > 0 ? `By the end of the line ${name(side)} has won material worth ${pawns(won)}.${back ? ` ${name(them)} can then take back with ${back.san}${net > 0 ? `, which leaves ${name(side)} ahead by ${pawns(net)} from the line` : ''}.` : ''}` : '',
  ].filter(Boolean);
}

/** The score of a finished position, or null while play continues. */
export function finalScore(fen: string): Score | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { won: chess.turn() === 'w' ? 'b' : 'w' };
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { cp: 0 };
  return null;
}

const verbosePlies = (chess: Chess): Ply[] => chess.history({ verbose: true }).map((m, i) => ({
  ply: i + 1, colour: m.color, san: m.san, uci: uciOf(m), fenBefore: m.before, fenAfter: m.after,
}));

export function pliesOf(pgn: string): Ply[] {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return verbosePlies(chess);
}

/** A live game: legal moves only, with its result worked out from the board. */
export class LiveGame {
  private chess = new Chess();
  constructor(pgn = '', fen = START_FEN) {
    if (pgn) this.chess.loadPgn(pgn);
    else if (fen !== START_FEN) this.chess.load(fen);
  }
  get plies() { return verbosePlies(this.chess); }
  get fen() { return this.chess.fen(); }
  get turn(): Colour { return this.chess.turn(); }
  get pgn() { return this.chess.pgn(); }
  get inCheck() { return this.chess.inCheck(); }
  get over() { return this.chess.isGameOver(); }
  get sans() { return this.chess.history(); }
  get last() { return this.chess.history({ verbose: true }).at(-1); }
  get result(): Game['result'] {
    if (this.chess.isCheckmate()) return this.turn === 'w' ? '0-1' : '1-0';
    return this.over ? '1/2-1/2' : '*';
  }
  get ending() {
    if (this.chess.isCheckmate()) return 'Checkmate';
    if (this.chess.isStalemate()) return 'Stalemate';
    if (this.chess.isInsufficientMaterial()) return 'Draw: not enough pieces to mate';
    if (this.chess.isThreefoldRepetition()) return 'Draw by repetition';
    return this.over ? 'Draw by the fifty-move rule' : '';
  }
  move(uci: string): boolean {
    try { applyUci(this.chess, uci); return true; } catch { return false; }
  }
  /** Takes back to the learner's previous turn. */
  takeBack(learner: Colour): boolean {
    if (!this.chess.history({ verbose: true }).some((m) => m.color === learner)) return false;
    do this.chess.undo(); while (this.chess.turn() !== learner);
    return true;
  }
}

/** Legal destinations from a square. */
export function targets(fen: string, from: string): { to: string; promotes: boolean }[] {
  const seen = new Map<string, boolean>();
  for (const m of new Chess(fen).moves({ verbose: true })) {
    if (m.from === from) seen.set(m.to, !!m.promotion);
  }
  return [...seen].map(([to, promotes]) => ({ to, promotes }));
}

export type ImportResult =
  | { ok: true; game: Game; needsSide: boolean }
  | { ok: false; error: string };

/** Same Game, same id: a Lichess link if there is one, otherwise the moves and players. */
function importId(h: Record<string, string>, moves: string): string {
  const link = /lichess\.org\/(?:game\/)?(\w{8})/.exec(`${h.Site ?? ''} ${h.GameId ? `lichess.org/${h.GameId}` : ''}`);
  if (link) return `lichess-${link[1]}`;
  let hash = 5381;
  for (const c of [h.White, h.Black, h.UTCDate ?? h.Date, h.UTCTime, moves].join('|')) {
    hash = ((hash * 33) ^ c.charCodeAt(0)) >>> 0;
  }
  return `pgn-${hash.toString(36)}`;
}

const rating = (s?: string) => { const n = Number(s); return Number.isInteger(n) && n > 0 ? n : undefined; };

/**
 * Drops what a Review doesn't need and the parser may reject: text before the
 * headers, and comments. Lichess's annotated PGN puts two comments in a row.
 */
function tidyPgn(text: string): string {
  const start = text.search(/\[\w+ "/), pgn = text.slice(Math.max(start, 0)).trim();
  const headers = /^(?:\[\w+ "(?:[^"\\]|\\.)*"\]\s*)*/.exec(pgn)![0];
  return `${headers.trim()}\n\n${pgn.slice(headers.length).replace(/\{[^}]*\}/g, ' ')}`.trim();
}

export function importPgn(text: string, lichessName: string | undefined, now: number): ImportResult {
  const chess = new Chess();
  try {
    chess.loadPgn(tidyPgn(text));
  } catch {
    return { ok: false, error: "That PGN doesn't read as a complete game. Copy it again from Lichess and paste the whole thing." };
  }
  const moves = chess.history();
  if (!moves.length) return { ok: false, error: 'There are no moves in that PGN. Copy it again from Lichess and paste the whole thing.' };
  const h = chess.getHeaders() as Record<string, string>;
  if (h.FEN && h.FEN !== START_FEN) {
    return { ok: false, error: 'This game starts from a custom position. Only games from the normal starting position can be imported for now.' };
  }
  const me = lichessName?.trim().toLowerCase();
  const isWhite = !!me && h.White?.toLowerCase() === me;
  const isBlack = !!me && h.Black?.toLowerCase() === me;
  const colour: Colour = isBlack ? 'b' : 'w';
  const results = ['1-0', '0-1', '1/2-1/2'] as const;
  const [mine, theirs] = colour === 'w' ? ['WhiteElo', 'BlackElo'] : ['BlackElo', 'WhiteElo'];
  return {
    ok: true,
    needsSide: !isWhite && !isBlack,
    game: {
      id: importId(h, moves.join(' ')),
      source: 'lichess',
      pgn: chess.pgn(),
      colour,
      result: results.find((r) => r === h.Result) ?? '*',
      date: (h.UTCDate ?? h.Date ?? '').replaceAll('.', '-'),
      opponent: (colour === 'w' ? h.Black : h.White) ?? 'Unknown',
      rated: false,
      coachUsed: false,
      myRating: rating(h[mine]),
      opponentRating: rating(h[theirs]),
      createdAt: now,
    },
  };
}

/** Swaps the learner's side on an imported Game. */
export function asSide(game: Game, colour: Colour): Game {
  if (game.colour === colour) return game;
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const h = chess.getHeaders() as Record<string, string>;
  return {
    ...game, colour,
    opponent: (colour === 'w' ? h.Black : h.White) ?? 'Unknown',
    myRating: game.opponentRating, opponentRating: game.myRating,
  };
}
