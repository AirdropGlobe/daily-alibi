import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  AccuseRequest,
  AccuseResponse,
  AskRequest,
  AskResponse,
  ErrorResponse,
  InitResponse,
} from '../../shared/api';
import {
  accuse,
  askQuestion,
  getDailyCase,
  getStats,
  loadPlayer,
  todayKey,
  toPlayerState,
  toPublicCase,
} from '../core/game';

export const api = new Hono();

const currentUserId = async (): Promise<string | null> => {
  if (context.userId) return context.userId;
  const user = await reddit.getCurrentUser();
  return user?.id ?? null;
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required but missing' },
      400,
    );
  }
  try {
    const dateKey = todayKey();
    const userId = await currentUserId();
    const [dailyCase, username] = await Promise.all([
      getDailyCase(dateKey),
      reddit.getCurrentUsername(),
    ]);
    const { stored, meta } = userId
      ? await loadPlayer(userId, dateKey)
      : {
          stored: {
            status: 'playing' as const,
            questionsUsed: 0,
            revealed: [],
            accusedId: null,
            counted: false,
          },
          meta: {
            lastPlayedDate: null,
            lastSolvedDate: null,
            streak: 0,
            bestStreak: 0,
            totalSolved: 0,
          },
        };
    const finished = stored.status !== 'playing';
    const culprit = dailyCase.suspects.find(
      (s) => s.id === dailyCase.culpritId,
    );
    return c.json<InitResponse>({
      type: 'init',
      postId,
      username: username ?? 'anonymous',
      subredditName: context.subredditName ?? '',
      dailyCase: toPublicCase(dailyCase),
      player: toPlayerState(stored, meta),
      stats: await getStats(dateKey),
      ...(finished
        ? {
            reveal: {
              culpritId: dailyCase.culpritId,
              culpritName: culprit?.name ?? 'Unknown',
              motive: dailyCase.story.culpritMotive,
              truth: dailyCase.suspects.map((s) => ({
                suspectId: s.id,
                location: dailyCase.assignment.location[s.id] ?? '',
                item: dailyCase.assignment.item[s.id] ?? '',
                drink: dailyCase.assignment.drink[s.id] ?? '',
              })),
            },
          }
        : {}),
    });
  } catch (error) {
    console.error('API init error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Initialization failed' },
      500,
    );
  }
});

api.post('/ask', async (c) => {
  try {
    const userId = await currentUserId();
    if (!userId)
      return c.json<ErrorResponse>(
        { status: 'error', message: 'You need to be logged in to play.' },
        401,
      );
    const body = await c.req.json<AskRequest>();
    const result = await askQuestion(
      userId,
      todayKey(),
      body.suspectId,
      body.attr,
    );
    if (!result.ok)
      return c.json<ErrorResponse>(
        { status: 'error', message: result.message },
        400,
      );
    const dailyCase = await getDailyCase(todayKey());
    return c.json<AskResponse>({
      type: 'ask',
      fact: {
        suspectId: body.suspectId,
        attr: body.attr,
        value: result.value,
      },
      questionsUsed: result.questionsUsed,
      questionsLeft: dailyCase.questionBudget - result.questionsUsed,
    });
  } catch (error) {
    console.error('API ask error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Could not ask that question' },
      500,
    );
  }
});

api.post('/accuse', async (c) => {
  try {
    const userId = await currentUserId();
    if (!userId)
      return c.json<ErrorResponse>(
        { status: 'error', message: 'You need to be logged in to play.' },
        401,
      );
    const body = await c.req.json<AccuseRequest>();
    const result = await accuse(userId, todayKey(), body.suspectId);
    if (!result.ok)
      return c.json<ErrorResponse>(
        { status: 'error', message: result.message },
        400,
      );
    const { dailyCase } = result;
    const culprit = dailyCase.suspects.find(
      (s) => s.id === dailyCase.culpritId,
    );
    return c.json<AccuseResponse>({
      type: 'accuse',
      correct: result.correct,
      culpritId: dailyCase.culpritId,
      culpritName: culprit?.name ?? 'Unknown',
      motive: dailyCase.story.culpritMotive,
      truth: dailyCase.suspects.map((s) => ({
        suspectId: s.id,
        location: dailyCase.assignment.location[s.id] ?? '',
        item: dailyCase.assignment.item[s.id] ?? '',
        drink: dailyCase.assignment.drink[s.id] ?? '',
      })),
      player: result.player,
      stats: result.stats,
    });
  } catch (error) {
    console.error('API accuse error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Could not record that accusation' },
      500,
    );
  }
});
