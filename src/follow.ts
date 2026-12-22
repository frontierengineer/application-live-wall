import type { Store, SurfaceContext } from '../../application';
import type { News } from './gathering.ts';
import { TILES, type Tile } from './tiles.ts';
import { watchStore } from './watching.ts';

// The two ways a screen hears of the wall: the tiles from the store, and from the host who else shows them.

const LOOKED_AT_EVERY_MS = 1_000;

// Hands over each tile as it is read, and null once it is gone. The store says which tile changed, not what changed
// while a connection was down, so every tile is read again once the watch is opened again after one.
export function followTiles(store: Store, heard: (id: string, tile: Tile | null) => void) {
  const known = new Set<string>();
  const reading = new Map<string, { again: boolean }>();

  const read = async (id: string): Promise<void> => {
    const under = reading.get(id);
    if (under) {
      under.again = true;
      return;
    }
    const now = { again: true };
    reading.set(id, now);
    while (now.again) {
      now.again = false;
      const tile = await store.getJson<Tile>(TILES + id);
      if (!tile.ok || now.again) continue;
      if (tile.value === null) known.delete(id);
      else known.add(id);
      heard(id, tile.value);
    }
    reading.delete(id);
  };
  const readAll = async (): Promise<void> => {
    const keys = await store.list(TILES);
    if (!keys.ok) return;
    await Promise.all([...new Set([...known, ...keys.value.map((key) => key.slice(TILES.length))])].map(read));
  };

  watchStore(store, TILES, (change) => { void read(change.key.slice(TILES.length)); }, () => { void readAll(); });
  return { read, readAll };
}

// Tells the host that this screen shows the wall, for as long as it does, and hands over what the host says. A
// subscription that says it is lost as a connection dropped is asked for again and `lost` is called; while the host
// is starting, as just after a reload, it is asked again about once a second until it answers. One refused, or
// ended for good, is not asked for again until the screen shows the wall anew, and the log says why.
export function followGathering(context: SurfaceContext, heard: (news: News) => void, lost: () => void): void {
  let leave: (() => void) | null = null;
  let asking = false;
  let refused = false;
  let onScreen = false;

  const shown = (): boolean => onScreen && document.visibilityState === 'visible';
  const refuse = (message: string): void => {
    refused = true;
    void context.logger.warn(`Who shows the wall is no longer followed: ${message}`);
  };
  const ask = async (): Promise<void> => {
    asking = true;
    const following = await context.methods.subscribe<News>(context.applicationId, 'follow-wall', { surfaceId: context.currentSurface.id }, heard);
    asking = false;
    if (!following.ok) {
      if (!('unavailable' in following) && !following.retriable) refuse(following.message);
      return;
    }
    const left = (): void => following.value.unsubscribe();
    leave = left;
    following.value.onLost?.((failure) => {
      if (leave !== left) return;
      leave = null;
      if (!failure.retriable) return refuse(failure.message);
      lost();
      look();
    });
    if (!shown()) look();
  };
  const look = (): void => {
    if (asking) return;
    if (!shown()) {
      refused = false;
      leave?.();
      leave = null;
    } else if (leave === null && !refused) void ask();
  };

  // A panel behind another tab, or in a deck not shown, is still mounted and shows the wall to nobody.
  new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    look();
  }).observe(document.documentElement);
  document.addEventListener('visibilitychange', look);
  setInterval(look, LOOKED_AT_EVERY_MS);
}
