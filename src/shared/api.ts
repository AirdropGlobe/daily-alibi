import type { Attr, CaseStory, Clue, RevealedFact, SuspectDef } from './engine';

export type PublicCase = {
  caseNo: number;
  dateKey: string;
  story: CaseStory;
  suspects: SuspectDef[];
  freeFacts: RevealedFact[];
  clues: Clue[];
  questionBudget: number;
  difficulty: 'Standard case' | 'Tricky case';
  initialSuspects: number;
};

export type PlayerStatus = 'playing' | 'solved' | 'failed';

export type PlayerState = {
  status: PlayerStatus;
  questionsUsed: number;
  revealed: RevealedFact[];
  accusedId: string | null;
  streak: number;
  bestStreak: number;
  totalSolved: number;
};

export type CaseStats = {
  players: number;
  solved: number;
  failed: number;
  /** histogram[q] = players who solved using exactly q questions (index 0..5) */
  histogram: number[];
  solvedPct: number;
};

export type Reveal = {
  culpritId: string;
  culpritName: string;
  motive: string;
  truth: { suspectId: string; location: string; item: string; drink: string }[];
};

export type InitResponse = {
  type: 'init';
  postId: string;
  username: string;
  subredditName: string;
  dailyCase: PublicCase;
  player: PlayerState;
  stats: CaseStats;
  /** present only when the player has already finished today's case */
  reveal?: Reveal;
};

export type AskRequest = {
  suspectId: string;
  attr: Attr;
};

export type AskResponse = {
  type: 'ask';
  fact: RevealedFact;
  questionsUsed: number;
  questionsLeft: number;
};

export type AccuseRequest = {
  suspectId: string;
};

export type AccuseResponse = {
  type: 'accuse';
  correct: boolean;
  culpritId: string;
  culpritName: string;
  motive: string;
  /** the full truth, revealed only once the day's game is over */
  truth: Reveal['truth'];
  player: PlayerState;
  stats: CaseStats;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
