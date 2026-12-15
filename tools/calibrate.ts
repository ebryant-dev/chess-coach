// Plays neighbouring low Rungs against each other to check the Ladder's spacing.
// A 200-point gap should score about 76%; 120 points about 67%.
// Usage: npm run calibrate -- [games per pair]
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { LADDER } from '../src/core/ladder.ts';
import { UciEngine } from '../src/core/uci.ts';

const games = Number(process.argv[2] ?? 100);
// Run from a copy: inside this ES-module package, Node would misread Stockfish's CommonJS file.
const dir = mkdtempSync(join(tmpdir(), 'chess-coach-'));
cpSync(fileURLToPath(new URL('../public/engine', import.meta.url)), dir, { recursive: true });
const proc = spawn(process.execPath, ['stockfish-19-lite-single.js'], { cwd: dir });
const rl = createInterface({ input: proc.stdout });
const engine = new UciEngine({
  // Skill 0 picks its move at depth 1, so a depth limit changes speed, not strength.
  send: (c) => proc.stdin.write(`${c.replace('go movetime 500', 'go depth 1')}\n`),
  onLine: (l) => rl.on('line', l),
  onError: (l) => proc.on('error', (e) => l(e.message)),
});

async function play(white: number, black: number): Promise<number> {
  const c = new Chess();
  while (!c.isGameOver() && c.history().length < 300) {
    const { uci: u } = await engine.play(c.fen(), c.turn() === 'w' ? white : black);
    c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  }
  return c.isCheckmate() ? (c.turn() === 'b' ? 1 : 0) : 0.5;
}

const low = LADDER.filter((r) => r.rating <= 1320);
for (let i = 1; i < low.length; i++) {
  const [a, b] = [low[i], low[i - 1]];
  let score = 0;
  for (let g = 0; g < games; g++) score += g % 2 ? await play(a.rating, b.rating) : 1 - (await play(b.rating, a.rating));
  const s = Math.min(0.99, Math.max(0.01, score / games));
  console.log(`${a.rating} (${a.randomness}) v ${b.rating} (${b.randomness}): ${(s * 100).toFixed(0)}%, about ${Math.round(400 * Math.log10(s / (1 - s)))} Elo; want ${a.rating - b.rating}`);
}
proc.kill();
