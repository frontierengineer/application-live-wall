import type { Store, SurfaceContext } from '../../application';
import type { News } from './gathering.ts';
import { TILES, type Tile } from './tiles.ts';

// The two ways a screen hears of the wall: the tiles from the store, and from the host who else shows them.

const READ_AGAIN_MS = 20_000;
const LOOKED_AT_EVERY_MS = 1_000;
const FIRST_WORD_MS = 2_500;
const QUIET_MS = 5_000;

// Hands over each tile as it is read, and null once it is gone. The store says which tile changed, not what changed
// while a connection was down, so every tile is also read again now and then.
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

  store.watch(TILES, (change) => { void read(change.key.slice(TILES.length)); });
  setInterval(() => { void readAll(); }, READ_AGAIN_MS);
  return { read, readAll };
}

// Tells the host that this screen shows the wall, for as long as it does, and hands over what the host says. The host
// speaks at once and then every two seconds. After a longer quiet the connection was lost, so it is asked again and
// `lost` is called; while the host is starting, as just after a reload, it is asked again until it answers.
export function followGathering(context: SurfaceContext, heard: (news: News) => void, lost: () => void): void {
  let leave: (() => void) | null = null;
  let asking = false;
  let heardAt = 0;
  let spoke = false;
  let onScreen = false;

  const shown = (): boolean => onScreen && document.visibilityState === 'visible';
  const ask = async (): Promise<void> => {
    asking = true;
    spoke = false;
    heardAt = Date.now();
    const following = await context.methods.subscribe<News>(context.applicationId, 'follow-wall', { surfaceId: context.currentSurface.id }, (news) => {
      heardAt = Date.now();
      spoke = true;
      heard(news);
    });
    asking = false;
    leave = following.ok ? () => following.value.unsubscribe() : null;
    if (!shown()) look();
  };
  const look = (): void => {
    if (asking) return;
    const quiet = Date.now() - heardAt > (spoke ? QUIET_MS : FIRST_WORD_MS);
    if (leave !== null && (quiet || !shown())) {
      leave();
      leave = null;
      if (quiet && shown()) lost();
    }
    if (leave === null && shown()) void ask();
  };

  // A panel behind another tab, or in a deck not shown, is still mounted and shows the wall to nobody.
  new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    look();
  }).observe(document.documentElement);
  document.addEventListener('visibilitychange', look);
  setInterval(look, LOOKED_AT_EVERY_MS);
}
