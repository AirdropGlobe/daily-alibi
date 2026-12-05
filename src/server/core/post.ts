import { reddit } from '@devvit/web/server';
import { getDailyCase, todayKey } from './game';

export const createPost = async () => {
  const dateKey = todayKey();
  const dailyCase = await getDailyCase(dateKey);
  return await reddit.submitCustomPost({
    title: `🕵️ The Daily Alibi — Case #${dailyCase.caseNo}: ${dailyCase.story.title}`,
    textFallback: {
      text: 'A fresh logic mystery drops here every day at 00:05 UTC. Read the evidence, question the suspects, and accuse carefully — you only get one accusation. Tap "Open the case file" to play.',
    },
  });
};
