import type { HostRegistration } from '../application';
import { createGathering } from './src/gathering.ts';
import { hangFirstTiles, refused } from './src/tiles.ts';

const gathering = createGathering();

const isFraction = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1;

export const registration = {
  methods: {
    describe: {
      async call(context) {
        return { installed: true, title: context.translate('title') };
      },
    },
    'follow-wall': {
      async subscribe(context, { surfaceId }) {
        if (typeof surfaceId !== 'string' || surfaceId === '') return refused('surfaceId is the id of the surface that shows the wall.', 'surfaceId');
        const hung = await hangFirstTiles(context);
        if (!hung.ok) await context.logger.warn(`The wall's first tiles were not hung, and are when it is next opened: ${hung.message}`);
        context.subscription.onEnd(gathering.join(surfaceId, (news) => context.subscription.publish(news)));
      },
    },
    'report-load': {
      async call(_context, { workerId, processor, memory, memoryBytes }) {
        if (typeof workerId !== 'string' || workerId === '') return refused('workerId is the id of the worker measured.', 'workerId');
        if (!isFraction(processor)) return refused('processor is a fraction from 0 to 1.', 'processor');
        if (!isFraction(memory)) return refused('memory is a fraction from 0 to 1.', 'memory');
        if (typeof memoryBytes !== 'number' || !(memoryBytes > 0)) return refused('memoryBytes is the memory the worker has.', 'memoryBytes');
        return { showing: gathering.report({ workerId, processor, memory, memoryBytes }) };
      },
    },
  },
} satisfies HostRegistration;
