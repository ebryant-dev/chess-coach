# Chess Coach

A personal chess-learning app: an engine works out what's true about each position, and an AI coach teaches from it.

## Language

### Games and analysis

**Game**:
One finished or in-progress game of chess, played against the engine or imported from Lichess.
_Avoid_: Match, session

**Rated game**:
A ladder Game played with no takebacks and no Coach use; only these count toward the ladder rating.
_Avoid_: Ranked game, counted game

**Review**:
Engine analysis plus coaching for one Game.
_Avoid_: Analysis, report

**Classification**:
The label a move gets from the engine's evaluation: Best, Good, Inaccuracy, Mistake or Blunder (Lichess scale, plus Best and Good).
_Avoid_: Grade, rating (for moves)

**Mistake**:
Any move classified as Inaccuracy, Mistake or Blunder; the specific label is its Classification.
_Avoid_: Error, bad move

**Practice game**:
A game continued from a Drill against the engine, with takebacks, recommended moves and questions to the Coach; it isn't saved and never counts toward a rating.
_Avoid_: Free play, sandbox

### Coaching

**Coach**:
The AI that explains engine verdicts and talks chess with the learner; it marks each claim [Certain], [Likely] or [Guessing].
_Avoid_: Bot, assistant, tutor

**Explanation**:
The Coach's plain-language account of one move.
_Avoid_: Hint, feedback, commentary

**Theme**:
A named kind of Mistake, such as a hanging piece or a missed fork.
_Avoid_: Pattern, category, motif

**Drill**:
A puzzle made from one of the learner's own Mistakes, scheduled with spaced repetition.
_Avoid_: Exercise, quiz, puzzle (for these)

**Lesson**:
A short teaching unit on one Theme: the idea, an example and practice positions. The Coach writes the words when needed; then it's kept.
_Avoid_: Course, module

**Arc**:
The planned sequence of learning stages that Lessons follow, from piece safety to basic endgames.
_Avoid_: Curriculum, syllabus

**Known**:
A Theme the learner has shown they can handle in a Lesson, so the Arc moves past it until it turns up in their Games again.
_Avoid_: Mastered, completed

### Opponents

**Ladder**:
The ordered set of engine strengths the learner climbs.
_Avoid_: Levels, difficulty

**Rung**:
One strength on the Ladder, labeled with an approximate rating.
_Avoid_: Level, bot
