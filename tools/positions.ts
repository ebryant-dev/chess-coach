// Builds src/core/positions.json: practice positions for Lessons, by Theme.
// Source: the Lichess puzzle database (CC0), https://database.lichess.org/#puzzles,
// read through Hugging Face. Stockfish must agree with every answer.
// Themes that stay short are topped up from Lichess's own puzzle API.
// Fills gaps in the existing file; delete it to start over. Usage: npm run positions
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { passes } from '../src/core/drills.ts';
import { tryMove } from '../src/core/game.ts';
import { analysePosition } from '../src/core/reviewer.ts';
import type { Colour, Position, Theme } from '../src/core/types.ts';
import { UciEngine } from '../src/core/uci.ts';

const PER_THEME = 24;
/** For Themes that are rare among the easiest puzzles. */
const MAX_RATING = 1150;
/** Lichess tags for each Theme. `not` keeps the idea of the position unmistakable. */
const TAGS: Record<Theme, { any: string[]; not?: string[] }> = {
  'hanging piece': { any: ['hangingPiece'], not: ['mate', 'fork', 'pin'] },
  'missed capture': { any: ['hangingPiece'], not: ['mate'] },
  'trapped piece': { any: ['trappedPiece'], not: ['mate'] },
  'bad trade': { any: ['capturingDefender'], not: ['mate'] },
  fork: { any: ['fork'], not: ['mate', 'pin', 'skewer', 'discoveredAttack'] },
  pin: { any: ['pin'], not: ['mate', 'fork', 'skewer'] },
  skewer: { any: ['skewer'], not: ['mate', 'fork'] },
  'discovered attack': { any: ['discoveredAttack'], not: ['mate'] },
  'missed mate': { any: ['mateIn1', 'mateIn2'], not: ['backRankMate'] },
  'back-rank weakness': { any: ['backRankMate'] },
  'unsafe king': { any: ['exposedKing', 'kingsideAttack'], not: ['mateIn1', 'backRankMate'] },
  'poor development': { any: ['opening'], not: ['mateIn1'] },
};

interface Row { PuzzleId: string; FEN: string; Moves: string; Rating: number; Themes: string[] }
async function page(offset: number): Promise<Row[]> {
  const q = new URLSearchParams({
    dataset: 'Lichess/chess-puzzles', config: 'default', split: 'train', length: '100', offset: String(offset),
    where: '"Rating">=450 AND "Rating"<=950 AND "Popularity">=92 AND "NbPlays">=1500 AND "RatingDeviation"<=90',
  });
  for (let i = 0; i < 6; i++) {
    const r = await fetch(`https://datasets-server.huggingface.co/filter?${q}`);
    if (r.ok) return ((await r.json()) as { rows: { row: Row }[] }).rows.map((x) => x.row);
    await new Promise((go) => setTimeout(go, 5000 * (i + 1)));
  }
  throw new Error(`The puzzle data didn't load at ${offset}.`);
}

// Run from a copy: inside this ES-module package, Node would misread Stockfish's CommonJS file.
const dir = mkdtempSync(join(tmpdir(), 'chess-coach-'));
cpSync(fileURLToPath(new URL('../public/engine', import.meta.url)), dir, { recursive: true });
const proc = spawn(process.execPath, ['stockfish-19-lite-single.js'], { cwd: dir });
const rl = createInterface({ input: proc.stdout });
const engine = new UciEngine({
  send: (c) => proc.stdin.write(`${c}\n`), onLine: (l) => rl.on('line', l), onError: (l) => proc.on('error', (e) => l(e.message)),
});

/** A puzzle starts one move early; the learner answers from after that move. Null if Stockfish disagrees. */
async function verify(r: Row): Promise<Position | null> {
  const [last, ...line] = r.Moves.split(' '), start = tryMove(r.FEN, last);
  if (!start || line.length > 5) return null;
  const side = start.fen.split(' ')[1] as Colour, before = await analysePosition(engine, start.fen);
  let fen = start.fen;
  for (const [i, uci] of line.entries()) {
    const next = tryMove(fen, uci);
    if (!next) return null;
    if (i % 2 === 0) {
      const was = await analysePosition(engine, fen), is = await analysePosition(engine, next.fen);
      if (was.best !== uci && !passes(was.score, is.score, side)) return null;
    }
    fen = next.fen;
  }
  return { id: r.PuzzleId, fen: start.fen, last, line, rating: r.Rating, score: before.score };
}

/** The API gives the game up to the position, so the opponent's last move is its final one. */
async function fromLichess(tag: string): Promise<Row[]> {
  const r = await fetch(`https://lichess.org/api/puzzle/batch/${tag}?nb=50&difficulty=easiest`);
  if (!r.ok) throw new Error(`Lichess answered ${r.status}.`);
  const { puzzles } = (await r.json()) as { puzzles: { game: { pgn: string }; puzzle: { id: string; rating: number; solution: string[]; themes: string[] } }[] };
  return puzzles.map(({ game, puzzle: p }) => {
    const c = new Chess();
    c.loadPgn(game.pgn);
    const last = c.history({ verbose: true }).at(-1)!;
    return { PuzzleId: p.id, FEN: last.before, Moves: [last.from + last.to + (last.promotion ?? ''), ...p.solution].join(' '), Rating: p.rating, Themes: p.themes };
  });
}

const FILE = fileURLToPath(new URL('../src/core/positions.json', import.meta.url));
const out = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : Object.fromEntries(Object.keys(TAGS).map((t) => [t, []]))) as Record<Theme, Position[]>;
const fresh = !Object.values(out).some((l) => l.length);
const taken = new Set(Object.values(out).flat().map((p) => p.id));
const open = () => (Object.keys(TAGS) as Theme[]).filter((t) => out[t].length < PER_THEME);
let rejected = 0;
async function sort(rows: Row[]) {
  for (const r of rows) {
    // The scarcest Theme gets first pick.
    const theme = open().filter((t) => TAGS[t].any.some((x) => r.Themes.includes(x)) && !TAGS[t].not?.some((x) => r.Themes.includes(x))).sort((a, b) => out[a].length - out[b].length)[0];
    if (!theme || taken.has(r.PuzzleId)) continue;
    taken.add(r.PuzzleId);
    const p = await verify(r);
    if (p) out[theme].push(p); else rejected++;
  }
}
const report = (at: number | string) => console.log(at, open().map((t) => `${t} ${out[t].length}`).join(', '));
for (let offset = 0; fresh && open().length && offset < 6000; offset += 100) { await sort(await page(offset)); report(offset); }
for (let i = 0; i < 6; i++) for (const t of open()) { await sort((await fromLichess(TAGS[t].any[0])).filter((r) => r.Rating <= MAX_RATING)); report(t); await new Promise((go) => setTimeout(go, 2000)); }
proc.kill();
for (const list of Object.values(out)) list.sort((a, b) => a.rating - b.rating);
writeFileSync(FILE, `{\n${Object.entries(out).map(([t, l]) => `${JSON.stringify(t)}: [\n${l.map((p) => JSON.stringify(p)).join(',\n')}\n]`).join(',\n')}\n}\n`);
console.log(`Kept ${Object.values(out).flat().length}. Stockfish disagreed with ${rejected}.`);
