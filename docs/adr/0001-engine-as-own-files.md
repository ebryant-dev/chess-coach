# 0001: Ship Stockfish as the artifact's own files

Status: accepted 2026-12-14; confirmed on Bryant's iPhone the same day

Artifacts block `fetch` to other hosts, CDNs included, and Stockfish fetches its `.wasm`. So the build ships `stockfish-19-lite-single.js` and `.wasm` (1.9 MB) beside the page, and starts them in a Web Worker.

- **Lite**, because the full network is about 99 MB and an artifact page is capped far below that.
- **Single-threaded**, because threads need cross-origin isolation, which the page can't turn on for itself.
- **Pinned to 19.0.1** (npm `stockfish`). Copy both files from the package's `bin/` to `public/engine/` to update.
