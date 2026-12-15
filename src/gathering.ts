import type { Result } from '../../application';

// Who shows the wall now, and how hard each worker is working. It lives in the host bundle's memory and reaches the
// screens through a subscription method, never the store: none of it is worth keeping.

export interface Measurement { workerId: string; processor: number; memory: number; memoryBytes: number }
export interface Load { workerId: string; processor: number[]; memory: number[]; memoryBytes: number }
export type News = { screens: string[]; loads: Load[] };

type Publish = (news: News) => Promise<Result>;
interface Screen { surfaceId: string; publish: Publish; takenAt: number; sending: boolean; missed: boolean }

export const BEAT_MS = 2_000;
// A screen that has taken nothing for this long is not there any more, whatever its subscription says.
const GONE_AFTER_MS = 8_000;
const LOAD_KEPT_MS = 30_000;
const MEASUREMENTS_KEPT = 60;

export function createGathering(now: () => number = Date.now) {
  const screens = new Set<Screen>();
  const loads = new Map<string, Load & { at: number }>();
  let beat: ReturnType<typeof setInterval> | undefined;

  const news = (): News => ({
    screens: [...new Set([...screens].filter((screen) => now() - screen.takenAt < GONE_AFTER_MS).map((screen) => screen.surfaceId))].sort(),
    loads: [...loads.values()].filter((load) => now() - load.at < LOAD_KEPT_MS).map(({ at, ...load }) => load),
  });

  // One message at a time to each screen, so a slow one misses some and is never behind: each message says everything.
  const send = async (screen: Screen): Promise<void> => {
    screen.missed = screen.sending;
    if (screen.sending) return;
    screen.sending = true;
    const taken = await screen.publish(news());
    screen.sending = false;
    if (taken.ok) screen.takenAt = now();
    if (screen.missed && screens.has(screen)) await send(screen);
  };
  const tell = (): void => { for (const screen of screens) void send(screen); };

  return {
    // Answers what to call once the screen no longer shows the wall.
    join(surfaceId: string, publish: Publish): () => void {
      const screen: Screen = { surfaceId, publish, takenAt: now(), sending: false, missed: false };
      screens.add(screen);
      beat ??= setInterval(tell, BEAT_MS);
      tell();
      return () => {
        if (!screens.delete(screen)) return;
        if (screens.size === 0) {
          clearInterval(beat);
          beat = undefined;
        }
        tell();
      };
    },
    // Answers whether any screen shows the wall, so a worker measures often only while someone looks.
    report({ workerId, processor, memory, memoryBytes }: Measurement): boolean {
      const before = loads.get(workerId);
      const latest = (held: number[] | undefined, value: number): number[] => [...(held ?? []), value].slice(-MEASUREMENTS_KEPT);
      loads.set(workerId, { workerId, processor: latest(before?.processor, processor), memory: latest(before?.memory, memory), memoryBytes, at: now() });
      return screens.size > 0;
    },
  };
}
