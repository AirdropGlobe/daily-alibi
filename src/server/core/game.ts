import { redis } from '@devvit/web/server';
import {
  dayIndexForDate,
  generateCaseForDay,
  type DailyCase,
} from '../../shared/engine';
import type { CaseStats, PlayerState, PublicCase } from '../../shared/api';

const QUESTION_BUDGET = 5;

export const todayKey = (now = new Date()): string =>
  now.toISOString().slice(0, 10);

const prevDateKey = (dateKey: string): string => {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** The full private case for a day (includes the solution). Cached in Redis. */
export const getDailyCase = async (dateKey: string): Promise<DailyCase> => {
  const cacheKey = `case:${dateKey}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached) as DailyCase;
  const dayIndex = dayIndexForDate(new Date(`${dateKey}T00:00:00Z`));
  const dailyCase = generateCaseForDay(dayIndex);
  await redis.set(cacheKey, JSON.stringify(dailyCase));
  return dailyCase;
};

export const toPublicCase = (dailyCase: DailyCase): PublicCase => ({
  caseNo: dailyCase.caseNo,
  dateKey: dailyCase.dateKey,
  story: dailyCase.story,
  suspects: dailyCase.suspects,
  freeFacts: dailyCase.freeFacts,
  clues: dailyCase.clues,
  questionBudget: dailyCase.questionBudget,
  difficulty: dailyCase.difficulty,
  initialSuspects: dailyCase.initialSuspects,
});

// ------------------------------------------------------------- player state

type StoredPlayer = {
  status: PlayerState['status'];
  questionsUsed: number;
  revealed: PlayerState['revealed'];
  accusedId: string | null;
  counted: boolean; // whether this player is already in today's stats
};

type StoredMeta = {
  lastPlayedDate: string | null;
  lastSolvedDate: string | null;
  streak: number;
  bestStreak: number;
  totalSolved: number;
};

const playerKey = (userId: string, dateKey: string) =>
  `player:${userId}:${dateKey}`;
const metaKey = (userId: string) => `meta:${userId}`;

const defaultPlayer = (): StoredPlayer => ({
  status: 'playing',
  questionsUsed: 0,
  revealed: [],
  accusedId: null,
  counted: false,
});

const defaultMeta = (): StoredMeta => ({
  lastPlayedDate: null,
  lastSolvedDate: null,
  streak: 0,
  bestStreak: 0,
  totalSolved: 0,
});

export const loadPlayer = async (
  userId: string,
  dateKey: string,
): Promise<{ stored: StoredPlayer; meta: StoredMeta }> => {
  const [p, m] = await Promise.all([
    redis.get(playerKey(userId, dateKey)),
    redis.get(metaKey(userId)),
  ]);
  return {
    stored: p ? (JSON.parse(p) as StoredPlayer) : defaultPlayer(),
    meta: m ? (JSON.parse(m) as StoredMeta) : defaultMeta(),
  };
};

const savePlayer = async (
  userId: string,
  dateKey: string,
  stored: StoredPlayer,
  meta: StoredMeta,
): Promise<void> => {
  await Promise.all([
    redis.set(playerKey(userId, dateKey), JSON.stringify(stored)),
    redis.set(metaKey(userId), JSON.stringify(meta)),
  ]);
};

/** The streak as it should be displayed today (a stale streak shows as-is
 *  until the player finishes today's case; solving today extends it). */
export const toPlayerState = (
  stored: StoredPlayer,
  meta: StoredMeta,
): PlayerState => ({
  status: stored.status,
  questionsUsed: stored.questionsUsed,
  revealed: stored.revealed,
  accusedId: stored.accusedId,
  streak: meta.streak,
  bestStreak: meta.bestStreak,
  totalSolved: meta.totalSolved,
});

// ------------------------------------------------------------------- stats

const statsKey = (dateKey: string) => `stats:${dateKey}`;

export const getStats = async (dateKey: string): Promise<CaseStats> => {
  const h = await redis.hGetAll(statsKey(dateKey));
  const num = (k: string) => parseInt(h?.[k] ?? '0') || 0;
  const players = num('players');
  const solved = num('solved');
  const failed = num('failed');
  const histogram = [0, 1, 2, 3, 4, 5].map((q) => num(`q${q}`));
  const finished = solved + failed;
  return {
    players,
    solved,
    failed,
    histogram,
    solvedPct: finished > 0 ? Math.round((solved / finished) * 100) : 0,
  };
};

const bumpStats = async (
  dateKey: string,
  fields: Record<string, number>,
): Promise<void> => {
  for (const [field, by] of Object.entries(fields)) {
    await redis.hIncrBy(statsKey(dateKey), field, by);
  }
};

// ---------------------------------------------------------------- game flow

/** Register the player in today's stats the first time they act. */
const ensureCounted = async (
  userId: string,
  dateKey: string,
  stored: StoredPlayer,
  meta: StoredMeta,
): Promise<void> => {
  if (!stored.counted) {
    stored.counted = true;
    meta.lastPlayedDate = dateKey;
    await bumpStats(dateKey, { players: 1 });
    await savePlayer(userId, dateKey, stored, meta);
  }
};

export const askQuestion = async (
  userId: string,
  dateKey: string,
  suspectId: string,
  attr: 'location' | 'item' | 'drink',
): Promise<
  | { ok: true; value: string; questionsUsed: number }
  | { ok: false; message: string }
> => {
  const dailyCase = await getDailyCase(dateKey);
  const { stored, meta } = await loadPlayer(userId, dateKey);
  if (stored.status !== 'playing')
    return { ok: false, message: "Today's case is already closed for you." };
  if (stored.questionsUsed >= QUESTION_BUDGET)
    return { ok: false, message: 'No questions left. Time to accuse.' };
  if (!dailyCase.suspects.some((s) => s.id === suspectId))
    return { ok: false, message: 'Unknown suspect.' };
  const alreadyKnown =
    dailyCase.freeFacts.some(
      (f) => f.suspectId === suspectId && f.attr === attr,
    ) ||
    stored.revealed.some((f) => f.suspectId === suspectId && f.attr === attr);
  if (alreadyKnown)
    return { ok: false, message: 'You already know that fact.' };

  await ensureCounted(userId, dateKey, stored, meta);
  const value = dailyCase.assignment[attr][suspectId];
  if (!value) return { ok: false, message: 'Unknown suspect.' };
  stored.revealed.push({ suspectId, attr, value });
  stored.questionsUsed += 1;
  await savePlayer(userId, dateKey, stored, meta);
  return { ok: true, value, questionsUsed: stored.questionsUsed };
};

export const accuse = async (
  userId: string,
  dateKey: string,
  suspectId: string,
): Promise<
  | {
      ok: true;
      correct: boolean;
      player: PlayerState;
      stats: CaseStats;
      dailyCase: DailyCase;
    }
  | { ok: false; message: string }
> => {
  const dailyCase = await getDailyCase(dateKey);
  const { stored, meta } = await loadPlayer(userId, dateKey);
  if (stored.status !== 'playing')
    return { ok: false, message: "Today's case is already closed for you." };
  if (!dailyCase.suspects.some((s) => s.id === suspectId))
    return { ok: false, message: 'Unknown suspect.' };

  await ensureCounted(userId, dateKey, stored, meta);
  const correct = suspectId === dailyCase.culpritId;
  stored.status = correct ? 'solved' : 'failed';
  stored.accusedId = suspectId;

  if (correct) {
    // streak: solved yesterday -> extend; solved today already -> keep;
    // otherwise start a new streak at 1.
    if (meta.lastSolvedDate === prevDateKey(dateKey)) meta.streak += 1;
    else if (meta.lastSolvedDate !== dateKey) meta.streak = 1;
    meta.lastSolvedDate = dateKey;
    meta.bestStreak = Math.max(meta.bestStreak, meta.streak);
    meta.totalSolved += 1;
    await bumpStats(dateKey, {
      solved: 1,
      [`q${Math.min(stored.questionsUsed, QUESTION_BUDGET)}`]: 1,
    });
  } else {
    await bumpStats(dateKey, { failed: 1 });
  }

  await savePlayer(userId, dateKey, stored, meta);
  return {
    ok: true,
    correct,
    player: toPlayerState(stored, meta),
    stats: await getStats(dateKey),
    dailyCase,
  };
};
