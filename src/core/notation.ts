import { Chess } from 'chess.js';
import { uciOf } from './game.ts';
import type { ReviewedMove } from './types.ts';

/** What tapping a piece of notation shows: a move as an arrow, or a single square. */
export type Shown = { fen: string; uci: string } | { square: string };
export interface Segment { text: string; show?: Shown }
/** Moves the text may mention, by notation without check marks. */
export type MoveIndex = Map<string, { fen: string; uci: string }>;

const bare = (san: string) => san.replace(/[+#]$/, '');
const TOKEN = /(?<![\w-])(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?)([+#]?)(?![\w-])/g;

/**
 * Indexes notation from starting positions. Moves along the lines come first,
 * then any legal move from each start, so the likeliest meaning wins.
 */
export function indexMoves(lines: { fen: string; line: string[] }[]): MoveIndex {
  const index: MoveIndex = new Map();
  const add = (san: string, fen: string, uci: string) => { if (!index.has(bare(san))) index.set(bare(san), { fen, uci }); };
  for (const { fen, line } of lines) {
    const chess = new Chess(fen);
    for (const uci of line) {
      const before = chess.fen();
      try { add(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san, before, uci); } catch { break; }
    }
  }
  for (const { fen } of lines) for (const m of new Chess(fen).moves({ verbose: true })) add(m.san, fen, uciOf(m));
  return index;
}

/** Everything worth recognising in text about one reviewed move. */
export const indexFor = (m: ReviewedMove): MoveIndex => indexMoves([
  { fen: m.fenBefore, line: [m.uci] }, { fen: m.fenBefore, line: m.before.line }, { fen: m.fenAfter, line: m.after.line },
]);

/** Splits text into plain parts and tappable notation. Moves that don't fit the position stay plain. */
export function readNotation(text: string, index: MoveIndex): Segment[] {
  const out: Segment[] = [];
  let end = 0;
  for (const t of text.matchAll(TOKEN)) {
    const square = /^[a-h][1-8]$/.test(t[1]);
    // "The knight on e5" names a square; "play e5" names a pawn move.
    const place = square && /\b(on|to|at|from|square|onto|near|behind|protects?|defends?|attacks?|controls?|covers?|and|or)\s+$/i.test(text.slice(0, t.index));
    const move = place ? undefined : index.get(t[1]);
    const show: Shown | undefined = move ?? (square ? { square: t[1] } : undefined);
    if (!show) continue;
    if (t.index > end) out.push({ text: text.slice(end, t.index) });
    out.push({ text: t[0], show });
    end = t.index + t[0].length;
  }
  if (end < text.length) out.push({ text: text.slice(end) });
  return out;
}
