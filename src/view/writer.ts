import type { Failure, Store, Unavailable } from '../../../application';
import { changeTile, type Change, type Maker } from '../tiles.ts';

// At most five writes a second for one tile, however fast the hand.
const BETWEEN_WRITES_MS = 200;

// Writes what a person does to tiles, for each tile one write at a time: what comes in while one is on its way is
// gathered into the next, so the last place a hand left a tile is always written.
export function createWriter(store: Store, maker: Maker, failed: (answer: Failure | Unavailable) => void, settled: (id: string) => void) {
  const waiting = new Map<string, Change>();
  const writing = new Set<string>();

  const writeAll = async (id: string): Promise<void> => {
    writing.add(id);
    for (let next = waiting.get(id); next !== undefined; next = waiting.get(id)) {
      waiting.delete(id);
      const written = await changeTile(store, id, next, maker);
      if (!written.ok) failed(written);
      await new Promise((done) => { setTimeout(done, BETWEEN_WRITES_MS); });
    }
    writing.delete(id);
    settled(id);
  };

  return {
    write(id: string, change: Change): void {
      waiting.set(id, { ...waiting.get(id), ...change });
      if (!writing.has(id)) void writeAll(id);
    },
    // While true, what the store says of the tile is older than what this screen shows.
    isWriting: (id: string): boolean => writing.has(id),
  };
}
