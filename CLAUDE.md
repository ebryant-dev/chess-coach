# chess-coach

Satellite repo of Bryant's AI workspace. Public, GPL-3.

## What this is
A personal chess-learning app: Stockfish (WASM) is the source of truth on positions; the Coach (Claude in v1, any model later) explains. v1 is a Claude artifact used mainly on iPhone; native iOS is next.

## Read before working
- `docs/PRD.md`: v1 scope, modules, milestones (v1.0 core loop, v1.1 mid-game coaching and Lessons)
- `CONTEXT.md`: glossary. Use its terms exactly in code, UI copy and docs; call out any conflict.
- `docs/adr/`: decisions (created when the first one is needed)

## Rules
- The Coach is the only module that talks to an AI model; keep it behind its provider interface.
- Every chess claim the Coach makes carries [Certain] (engine-verified), [Likely] or [Guessing].
- Per-person data paths from day one, even though v1 has one user.
- When something is blocked (e.g. Stockfish won't load in the artifact), stop and ask Bryant before building a workaround.
- Issue tracker: GitHub Issues on this repo. Triage label for agent-ready work: `ready-for-agent`.
