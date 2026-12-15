import { UciEngine, type Transport } from '../core/uci.ts';

const FILE = 'engine/stockfish-19-lite-single.js';

/** Stockfish in a Web Worker, from the page's own files. It finds its .wasm beside the script. */
export function startEngine(): UciEngine {
  let worker: Worker;
  try {
    worker = new Worker(new URL(FILE, document.baseURI));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return new UciEngine({ send() {}, onLine() {}, onError: (l) => { queueMicrotask(() => l(message)); } });
  }
  const io: Transport = {
    send: (c) => worker.postMessage(c),
    onLine: (l) => { worker.onmessage = (e) => String(e.data).split('\n').forEach(l); },
    onError: (l) => { worker.onerror = (e) => l(e.message || 'The chess engine could not load.'); },
  };
  return new UciEngine(io);
}
