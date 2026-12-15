// Shared data shapes. Terms follow CONTEXT.md.

export type Colour = 'w' | 'b';

/** An evaluation from White's point of view. `won` is a finished game. */
export type Score = { cp: number } | { mate: number } | { won: Colour };

export type Classification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type Confidence = 'Certain' | 'Likely' | 'Guessing';

export const THEMES = [
  'hanging piece', 'missed capture', 'fork', 'pin', 'skewer', 'discovered attack',
  'back-rank weakness', 'unsafe king', 'trapped piece', 'missed mate', 'bad trade',
  'poor development',
] as const;
export type Theme = (typeof THEMES)[number];

export interface Game {
  id: string;
  source: 'ladder' | 'lichess';
  pgn: string;
  colour: Colour;
  /** `*` while the Game is in progress. */
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  date: string;
  opponent: string;
  rung?: number;
  rated: boolean;
  coachUsed: boolean;
  myRating?: number;
  opponentRating?: number;
  createdAt: number;
}

export interface Ply {
  ply: number;
  colour: Colour;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
}

export interface Analysis {
  score: Score;
  /** UCI. Absent when the game is over. */
  best?: string;
  /** The engine's main line, in UCI. */
  line: string[];
  depth: number;
}

export interface ReviewedMove extends Ply {
  classification: Classification;
  before: Analysis;
  after: Analysis;
  /** Winning chances lost by the mover, 0 to 2 (Lichess's -1..+1 scale). */
  loss: number;
}

export interface Review {
  gameId: string;
  moves: ReviewedMove[];
  accuracy: Record<Colour, number | null>;
  createdAt: number;
}

export interface Mistake {
  id: string;
  gameId: string;
  ply: number;
  classification: Classification;
  theme?: Theme;
  /** True once the learner has corrected the Theme; the Coach then leaves it alone. */
  themeByLearner?: boolean;
  createdAt: number;
}

export interface Drill {
  id: string;
  gameId: string;
  ply: number;
  fen: string;
  best: string;
  theme?: Theme;
  due: number;
  intervalDays: number;
  ease: number;
  streak: number;
  history: { at: number; passed: boolean }[];
}

export interface Claim { text: string; confidence: Confidence }
export interface Arrow { from: string; to: string }

export interface Explanation {
  id: string;
  question: string;
  summary: string;
  claims: Claim[];
  arrows: Arrow[];
  theme?: Theme;
}

/** A position with one verified answer, for Lessons. */
export interface Position {
  id: string;
  fen: string;
  /** The opponent's move that led here, in UCI. */
  last?: string;
  /** The answer: the learner's moves and the replies, in UCI. */
  line: string[];
  rating: number;
  score: Score;
}

/** The Coach's teaching for a Lesson. Absent when the learner only checked what they know. */
export interface Teaching {
  title: string;
  idea: string[];
  /** About the learner's own Mistake, when there is one. */
  mine: Claim[];
  example: Claim[];
  positions: { hint: string; why: Claim[] }[];
  recap: string;
}

export interface Lesson {
  id: string;
  theme: Theme;
  /** The learner's own Mistake that opens the Lesson. */
  mistakeId?: string;
  example: Position;
  practice: Position[];
  teaching?: Teaching;
  createdAt: number;
  /** Every time through: how many practice positions were solved at the first try. */
  runs: { at: number; solved: number }[];
}

export interface Settings {
  lichessName?: string;
  rung?: number;
}

export interface Suggestion { uci: string; score: Score }
/** One legal move with its verdict and the play that follows. */
export interface Candidate extends Suggestion { line: string[] }
/** `random` marks a move a low Rung picked without Stockfish. */
export interface Reply { uci: string; random: boolean }

export interface Engine {
  analyse(fen: string, opts?: { deep?: boolean }): Promise<Analysis>;
  play(fen: string, rung: number): Promise<Reply>;
  /** The strongest moves, best first. Leaves out any that Lichess's scale would flag next to the best. */
  suggest(fen: string): Promise<Suggestion[]>;
  /** Every legal move with a quick verdict, best first. */
  candidates(fen: string): Promise<Candidate[]>;
}
