import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { createPost } from '../core/post';

export const scheduler = new Hono();

scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createPost();
    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Daily case post created with id ${post.id}`,
      },
      200,
    );
  } catch (error) {
    console.error(`Error creating daily post: ${error}`);
    return c.json<TriggerResponse>(
      { status: 'error', message: 'Failed to create daily post' },
      400,
    );
  }
});
