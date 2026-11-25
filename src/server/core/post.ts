import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Skyshift: build tall, survive today’s quake',
  });
};
