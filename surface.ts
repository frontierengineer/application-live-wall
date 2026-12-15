import type { SurfaceRegistration } from '../application';
import { putMessage } from './src/action.ts';
import { mountWall } from './src/view/wall.ts';

export const registration = {
  panels: {
    wall: { mount: (context) => mountWall(context) },
  },
  actions: {
    'put-message': { run: (context, input) => putMessage(context, input) },
  },
} satisfies SurfaceRegistration;
