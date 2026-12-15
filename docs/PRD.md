# PRD: Chess Coach v1

Status: ready for agent · Owner: Bryant · Written 2026-12-14 from a grilling session (grill-with-docs) · Terms in **bold** are defined in `CONTEXT.md`

Confidence markers follow the project convention: [Certain] = verified, [Likely] = strong inference, [Guessing] = unverified, needs a check while building.

## Problem Statement

I'm learning chess and Duolingo's chess course stopped working for me. It grades my moves ("Excellent move!", "You saw the mistake") without saying what the mistake was or why my move was good. The free trial has ended, and the paid tier and ads aren't worth it. Lichess is free, but every opponent I've met there has been rated around 1500 or higher, and I've lost all four games without learning much. Engine analysis shows me the better move as a number and a line, but it doesn't explain anything.

I need a coach that plays me at my level, explains what happened in plain language (mistakes and good moves alike), notices the mistakes I keep repeating, and drills me on them until they stick.

## Solution

Chess Coach is a personal chess-learning app. Stockfish works out what's true about each position. Claude turns that into teaching. I play the engine on a ladder of strengths that starts below my level, import my Lichess games, and get a **Review** of each **Game**. Every **Mistake** and every strong move gets an **Explanation**. Claude asks me what I see before it tells me, and I can skip straight to the answer. My Mistakes are tagged with **Themes**, the home screen shows my top Themes, and my own blunders come back as **Drills** on a spaced-repetition schedule. Short **Lessons**, generated as needed for my weakest Themes and following a planned learning **Arc**, replace the Duolingo curriculum.

v1 is a Claude artifact used on my iPhone (and on desktop when convenient). A native iOS app follows once the coaching has been proven. The source is public under GPL-3, and the architecture is meant to grow into a public app later, including other people choosing their own AI model.

### Milestones

- **v1.0 (definition of done):** On my iPhone I play a rated ladder game or paste in a Lichess game. I get a Review where every Mistake and every Best or Good move has an Explanation, and my blunders appear as Drills. **Done:** Bryant confirmed it on his iPhone, 2026-12-14.
- **v1.1:** I can talk to the Coach during a game (that game becomes unrated), and Lessons tied to my top Themes are available.
- **Later:** a native iOS app with Lichess import by username, a choice of AI model (including open-weight models), voice, and accounts for public release.

## User Stories

### Playing the ladder
1. As a learner, I want to play the engine at a set strength, so that every game is winnable but still a challenge.
2. As a learner, I want the ladder to start well below 1300, so that I'm not crushed the way I was on Lichess.
3. As a learner, I want each **Rung** labeled with an approximate rating, so that I know roughly where I stand.
4. As a learner, I want the low Rungs clearly marked as estimates, so that I don't confuse them with a real rating.
5. As a learner, I want the app to suggest moving up a Rung after a run of wins, so that I keep being stretched.
6. As a learner, I want to pick any Rung myself, so that I can drop down on a bad day.
7. As a learner, I want to choose white, black or random, so that I practice both sides.
8. As a learner, I want illegal moves to be impossible to play, so that I learn the rules by using them.
9. As a learner, I want the board to work well one-handed on my iPhone, so that I can play anywhere.
10. As a learner, I want to resign, offer a draw or take back a move in practice, so that games feel normal.
11. As a learner, I want takebacks to make a game unrated, so that my rating stays honest.
12. As a learner, I want unfinished games saved, so that I can close the app and continue later.

### Importing Lichess games
13. As a Lichess player, I want to paste a game's PGN, so that I can review games I played there.
14. As a Lichess player, I want the app to tell me which side I played (from my Lichess username, saved once), so that the Review coaches me and not my opponent.
15. As a Lichess player, I want pasted games to keep their date, opponent and ratings, so that my history is complete.
16. As a Lichess player, I want to record my current Lichess rating when I import a game, so that the app can show its trend.
17. As a Lichess player, I want a clear error when a pasted PGN is broken, so that I know to copy it again.
18. As a Lichess player, I want the same game pasted twice to be detected, so that my stats aren't doubled.

### Reviewing a game
19. As a learner, I want a Review to run automatically when a game ends, so that I learn while the game is fresh.
20. As a learner, I want quick analysis by default (about a second per move), so that I'm not left waiting.
21. As a learner, I want a "check deeper" button on any move, so that I can confirm a verdict that surprises me.
22. As a learner, I want every move classified (Best, Good, Inaccuracy, Mistake, Blunder), so that I can see the shape of the game.
23. As a learner, I want an evaluation graph, so that I can see where the game turned.
24. As a learner, I want to jump to the next Mistake, so that I can review quickly.
25. As a learner, I want Explanations for my Mistakes and Blunders, so that I understand what went wrong.
26. As a learner, I want Explanations for my Best and Good moves too, so that I know what to repeat.
27. As a learner, I want to tap any move and ask about it, so that I can understand moves the app didn't flag.
28. As a learner, I want the Coach to ask me what I see before it explains, so that I think for myself first.
29. As a learner, I want a skip button on those questions, so that I can go straight to the answer when I'm tired.
30. As a learner, I want the Coach to show the engine's better move on the board, so that the Explanation is concrete.
31. As a learner, I want to play out the engine's line move by move, so that I can see why it works.
32. As a learner, I want to try my own alternative move and have it judged, so that I can test ideas.
33. As a learner, I want every chess claim in an Explanation tagged [Certain], [Likely] or [Guessing], so that I know what the engine checked and what Claude is reasoning about.
34. As a learner, I want [Certain] reserved for what the engine verified, so that the tags mean something.
35. As a learner, I want Explanations pitched at my level (basic tactics), so that I'm not buried in jargon.
36. As a learner, I want to ask follow-up questions about an Explanation, so that I can dig in when I'm confused.
37. As a learner, I want Reviews saved, so that I can revisit old games.

### Themes and progress
38. As a learner, I want each Mistake tagged with a Theme (such as a hanging piece, a missed fork or an unsafe king), so that I see patterns instead of one-off errors.
39. As a learner, I want my top three Themes on the home screen, so that I know what to work on.
40. As a learner, I want each Theme's trend over time, so that I can see whether I'm improving.
41. As a learner, I want to open a Theme and see every Mistake under it, so that I can study them together.
42. As a learner, I want to correct a Theme the Coach got wrong, so that my stats stay accurate.

### Drills
43. As a learner, I want my Blunders and Mistakes turned into Drills automatically, so that I practice my own weak spots.
44. As a learner, I want Drills scheduled with spaced repetition, so that the ones I miss come back sooner.
45. As a learner, I want a daily Drill set sized for a few minutes, so that practice fits my day.
46. As a learner, I want a Drill to accept any move the engine rates as winning as clearly as the best one, so that I'm not marked wrong for a good alternative.
47. As a learner, I want a short Explanation after each Drill, so that the lesson is reinforced.
48. As a learner, I want to filter Drills by Theme, so that I can focus on one weakness.
49. As a learner, I want to see which Game a Drill came from, so that I remember the context.
49a. As a learner, I want to keep playing from a Drill as a **Practice game**, with takebacks and recommended moves on request, so that I learn how to use the advantage I found.
49b. As a learner, I want to ask the Coach questions in a **Practice game**, including why the opponent did or didn't do something, so that I understand the position. The Coach gets the engine's verdict on every legal move, and is told when a low Rung's move was random.

### Ratings
50. As a learner, I want a ladder rating computed from my rated ladder games, so that I can track progress inside the app.
51. As a learner, I want my Lichess rating and its trend shown, so that I see my real rating against people.
52. As a learner, I want an accuracy-based rating estimate per Game, so that I get feedback even from one game.
53. As a learner, I want each rating labeled with its source and reliability, so that I don't mix them up.
54. As a learner, I want games where I used the Coach mid-game automatically unrated, so that the ladder rating measures me alone.

### Mid-game coaching (v1.1)
55. As a learner, I want to ask the Coach about the position during a game, so that I learn tactics and strategy as they happen.
56. As a learner, I want the Coach to discuss plans and ideas without just handing me the best move, unless I ask for it, so that I still play my own game.
57. As a learner, I want a clear warning that asking the Coach makes the game unrated, so that the trade-off is my choice.
58. As a learner, I want mid-game conversations kept with the Review, so that I can reread them afterward.

### Lessons (v1.1)
59. As a learner, I want short Lessons generated for my top Themes, so that I learn the idea behind the mistakes I keep making.
60. As a learner, I want Lessons to follow a planned Arc from basic to advanced, so that new material builds on what I know.
61. As a learner, I want each Lesson to end with practice positions, so that I use the idea right away.
62. As a learner, I want finished Lessons saved and replayable, so that I can review them.
63. As a learner, I want the Arc to skip what I've already shown I know, so that I don't waste time.

### Open source and the future
64. As a future contributor, I want the AI coach behind a single replaceable interface, so that support for other models can be added without rewriting the app.
65. As a future user, I want to choose my AI model, including open-weight models I run myself, so that I'm not tied to Claude (post-v1).
66. As a future user, I want my data kept separate per person from the start, so that adding accounts doesn't need a data migration.
67. As a future contributor, I want the glossary and decisions documented in the repo, so that I understand the project's language.

## Implementation Decisions

### Platform and runtime
- **v1 is a Claude artifact** (a single page) used mainly in the Claude iPhone app. It uses the artifact's built-in Claude access (the `sample` capability) for the Coach and its database capability for persistence, scoped to the viewer's private data path so that each person's data is separate from day one. [Certain: these capabilities exist]
- **Artifact limit:** the page cannot reach other websites [Certain], so Lichess games come in by pasting PGN text. Import by username arrives with the native iOS app.
- **Native iOS** is the next platform after v1 and is out of scope here. Modules below are drawn so that the rules, engine and coach logic can move to iOS without changes to their interfaces.

### Modules
1. **Game model:** legal moves, PGN parsing and writing, positions, game metadata. Built on chess.js. Interface: create game, make move (rejects illegal moves), import PGN, export PGN, list positions.
2. **Engine:** Stockfish compiled to WebAssembly, run in a Web Worker. Interface: analyse(position, depth or time) → evaluation, best line, top N moves; play(position, rung) → move. Quick mode is about 1 s per move; deep mode on request. Stockfish ships as the artifact's own files, because artifacts block `fetch` to CDNs, which its `.wasm` needs [Certain]; see `docs/adr/0001-engine-as-own-files.md`. It runs in the artifact on Bryant's iPhone [Certain: confirmed 2026-12-14].
3. **Ladder:** Rungs and their settings. Rungs below 1320 (~400 to ~1200, marked as estimates) use Stockfish's weakest setting mixed with random legal moves; see `docs/adr/0002-low-rungs.md`. Skill level alone can't do this: its lowest level is the same as a 1320 rating limit. Rungs from 1320 up use the rating-limit setting. [Certain: 1320 is the floor in the bundled version] Promotion is suggested after a run of wins.
4. **Classifier:** turns two evaluations into a move classification. Uses Lichess's scale (Inaccuracy, Mistake, Blunder, based on the drop in winning chances), with Best (the engine's top move) and Good (no meaningful drop) added for positive reinforcement. Thresholds live in one configuration object. [Certain: formula and cutoffs read from Lichess's source, 2026-12-14]
5. **Reviewer:** runs Engine and Classifier over a Game and produces a Review: per-move classification, evaluation series, Mistake list, candidate Drills.
6. **Coach:** the only module that talks to an AI model. Interface (a provider seam for future model choice):
   - `explain(position, move, engineFacts, learnerProfile) → Explanation`
   - `ask(position, engineFacts, learnerProfile) → Socratic question` (and `reveal()` for the skip button)
   - `chat(position, history, engineFacts) → reply` (mid-game, v1.1)
   - `tagTheme(position, move, engineFacts) → Theme`
   - `lesson(theme, arcStage, learnerProfile) → Lesson` (v1.1)

   The only v1 implementation is Claude via the artifact. Every prompt includes the engine facts. The Coach may reason freely beyond them, but every chess claim must carry [Certain] (engine-verified), [Likely] or [Guessing]. The UI shows the tags visibly. Responses come back as structured data (text plus claims plus suggested squares or arrows), not free HTML.
7. **Themes:** a fixed starting list (hanging piece, missed capture, fork, pin, skewer, discovered attack, back-rank weakness, unsafe king, trapped piece, missed mate, bad trade, poor development), tagged by the Coach and editable by the learner. Stored per Mistake.
8. **Drills:** each Drill is built from one Mistake position. Uses an SM-2-style spaced-repetition schedule. A move passes if the engine rates it within a set margin of the best move. Drills are due by calendar day. Any Drill can be practiced at any time; practice outside the schedule doesn't change it.
9. **Ratings:** (a) ladder rating: standard Elo from rated ladder games against the Rungs' nominal ratings; (b) Lichess rating: recorded when a game is imported, shown as a trend; (c) accuracy estimate: average winning-chance loss mapped to an estimated rating per Game, labeled rough. A Game is **Rated** only if it was played on the ladder with no takebacks and no Coach use.
10. **Lessons and Arc (v1.1):** the Arc is a planned sequence of stages; individual Lessons are generated when needed for the learner's weakest Theme at their current stage, then saved. A Lesson has the idea, the learner's own Mistake, one example and four practice positions. The positions are verified ahead of time and only the words come from the Coach; see `docs/adr/0003-lesson-positions.md`. A Theme counts as known after 3 of 4 first-try answers, or 4 of 4 when skipping the teaching, counting only the first time through each set of positions, and comes back after three new Mistakes. Stages 5 and 6 wait until they have Themes. Starting Arc:
    1. Piece safety: counting attackers and defenders, hanging pieces
    2. Basic tactics: forks, pins, skewers, discovered attacks
    3. Checkmate patterns: back rank, mates with queen and rook
    4. Opening principles: development, center, king safety (principles only, no repertoire)
    5. Simple plans: weak squares, open files, active pieces
    6. Basic endgames: king and pawn, opposition, rook endings
11. **Store:** wraps the artifact database. Collections per person: games, reviews, drills, themes stats, ratings, lessons, settings. A thin interface so the iOS app can swap in on-device storage.
12. **UI:** iPhone-first: board, move list, Review screen with evaluation graph, Coach panel, home screen (top Themes, today's Drills, ratings, "play next Rung"). Moves are always written in standard notation, never spelled out, and tapping one shows it on the board, so the learner picks notation up by using it (Bryant, 2026-12-14). On a phone the board stays pinned while text scrolls.

### Data shape (sketch)
- Game: id, source (ladder | lichess), pgn, my colour, rung?, rated, coachUsed, opponent, ratings, date
- Review: gameId, per-move {classification, evalBefore, evalAfter, bestMove, explanationId?}, accuracy
- Mistake: gameId, ply, position, classification, theme
- Drill: mistakeId, due, interval, ease, history
- Explanation: positionKey, move, text, claims[{text, confidence}], arrows

## Testing Decisions

- A good test checks behavior through a module's public interface (given this position and move, expect this classification), never internal details.
- **Seams, highest first:** Reviewer (PGN in → Review out, with the Engine replaced by a stub that returns fixed evaluations); Classifier (evaluation pairs → labels, table-driven, including edge cases near forced mate); Ratings (game results → Elo; evaluations → accuracy estimate); Drills scheduler (answer history → next due date); Game model (PGN round-trips, illegal moves rejected).
- The Coach is tested at its seam with a stub provider: it receives the engine facts, and every claim in its output carries a confidence tag. Real Claude output is checked by hand, not in automated tests.
- One end-to-end smoke test of the real Engine in the browser: it analyses a known position and finds the known best move.
- There's no earlier test setup in Bryant's repos to copy; plain unit tests (e.g. Vitest) are enough.

## Out of Scope

- Playing other people inside the app
- Native iOS app (next phase)
- A full, pre-written lesson curriculum (Lessons are generated along the Arc instead)
- Opening repertoire training
- Lichess import by username (needs the iOS app; v1 uses pasted PGN)
- Choosing a different AI model, including open-weight models (the Coach interface is ready for it)
- Voice
- Accounts, sign-up and public release
- Chess.com import

## Further Notes

- **License:** GPL-3, required because the app bundles Stockfish. The repo is public.
- **Duolingo replacement** is the main motivation, which is why Lessons come right after v1.0 rather than "later".
- **Risks:** (1) Resolved: Stockfish runs inside the artifact on iPhone. (2) The artifact's Claude calls run on Bryant's Claude plan; heavy use may hit plan limits [Likely]. (3) Free Coach reasoning can be wrong about chess; the confidence tags are the guard, so the tagging rule must be enforced in the Coach's prompt and checked in tests.
- **Decisions from the grilling session:** paste-in PGN instead of username import in the artifact; two milestones (v1.0 core loop, v1.1 mid-game coaching and Lessons); Coach use makes a game unrated; Lichess's classification scale plus Best and Good, instead of Chess.com's names; Rungs below 1320 (first planned as skill levels, changed by ADR 0002).
