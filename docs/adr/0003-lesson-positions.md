# 0003: Lesson positions come from Lichess puzzles, not the Coach

Status: accepted 2026-12-14

Lessons are written when needed by the Coach, but AI models are unreliable at composing legal positions with one clear answer. A wrong position would teach a beginner something false. So the Coach writes only the words, and every position is fixed beforehand.

- **Source:** the [Lichess puzzle database](https://database.lichess.org/#puzzles), released under CC0. `npm run positions` picks beginner positions (rated about 450 to 950) for each Theme by Lichess's tags and writes `src/core/positions.json`.
- **Checked:** Stockfish must agree with every learner move in an answer, or the position is dropped.
- **The Coach gets facts, not just a FEN:** the answer, what each move captures, what the key move attacks and what the line wins are all read off the board by code. Only these can back a [Certain] claim.
- **The learner's own Mistake opens the Lesson** when they have one on that Theme. Its facts come from the Review.
- Some Themes have no exact Lichess tag. A bad trade practices removing a defender, poor development practices tactics from the opening, and a hanging piece practices taking one.
- Simple plans and basic endgames, stages 5 and 6 of the Arc, wait: Lessons teach one Theme each, and those stages have no Themes yet.
