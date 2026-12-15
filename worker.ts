import type { WorkerRegistration } from '../application';
import { startMeasuring } from './src/load.ts';

let stopMeasuring = (): void => {};

export const registration = {
  daemon: {
    async start(context) {
      stopMeasuring = startMeasuring(context);
    },
    async stop() {
      stopMeasuring();
    },
  },
} satisfies WorkerRegistration;
