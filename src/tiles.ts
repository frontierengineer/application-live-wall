import type { Failure, Result, Store } from '../../application';

// The wall is its tiles, each kept in the store at tiles/<id>, which every screen reads and watches.

export const COLORS = ['teal', 'orange', 'violet', 'green', 'pink', 'blue', 'yellow', 'red'] as const;
export type Color = (typeof COLORS)[number];

export interface Tile {
  // How far along the wall it sits, from 0 to 1, so it is in the same place on a wide screen and on a narrow one.
  x: number;
  y: number;
  color: Color;
  text: string;
  // What was last done to it, when, on which surface ('' for the tiles the wall came with), and whether an agent did it.
  did: 'added' | 'moved' | 'colored' | 'wrote';
  at: number;
  by: string;
  agent: boolean;
}

export type Change = Partial<Pick<Tile, 'x' | 'y' | 'color' | 'text'>>;
export type Maker = Pick<Tile, 'by' | 'agent'>;

export const TILES = 'tiles/';
export const LONGEST_TEXT = 140;
export const MOST_TILES = 30;
const TRIES = 6;

interface Wall { store: Store; translate(token: string): string }

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const refused = (message: string, field?: string): Failure => ({ ok: false, message, retriable: false, ...(field === undefined ? {} : { field }) });

// Changes part of a tile and nothing else of it. The write is refused when another screen wrote the tile since it was
// read; the tile is then read again and the same change made to what is there now, so neither screen's work is lost.
// Answers null for a tile that was taken down.
export async function changeTile(store: Store, id: string, change: Change, maker: Maker): Promise<Result<Tile | null>> {
  const key = TILES + id;
  for (let tries = 1; ; tries += 1) {
    const read = await store.getJsonEntry<Tile>(key);
    if (!read.ok) return read;
    if (read.value === null) return ok(null);
    const did = change.text !== undefined ? 'wrote' : change.color !== undefined ? 'colored' : 'moved';
    const tile: Tile = { ...read.value.value, ...change, ...maker, did, at: Date.now() };
    const written = await store.putJsonEntry({ key, value: tile, revision: read.value.revision });
    if (written.ok) return ok(tile);
    if (written.unavailable || !written.retriable || tries === TRIES) return written;
  }
}

export async function addTile({ store, translate }: Wall, text: string, color: Color | null, maker: Maker): Promise<Result<{ id: string; tile: Tile }>> {
  const read = await readTiles(store);
  if (!read.ok) return read;
  const there = [...read.value.values()];
  if (there.length >= MOST_TILES) return refused(translate('wall.full'));
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tile: Tile = { ...freeSpot(there), color: color ?? leastUsed(there), text, did: 'added', at: Date.now(), ...maker };
  const written = await store.putJsonEntry({ key: TILES + id, value: tile, revision: null });
  return written.ok ? ok({ id, tile }) : written;
}

export async function readTiles(store: Store): Promise<Result<Map<string, Tile>>> {
  const keys = await store.list(TILES);
  if (!keys.ok) return keys;
  const read = await Promise.all(keys.value.map((key) => store.getJson<Tile>(key)));
  const tiles = new Map<string, Tile>();
  for (const [index, tile] of read.entries()) {
    if (!tile.ok) return tile;
    if (tile.value !== null) tiles.set(keys.value[index]!.slice(TILES.length), tile.value);
  }
  return ok(tiles);
}

// The tiles a wall starts with, hung once for the whole installation: one that was taken down stays down.
export async function hangFirstTiles({ store, translate }: Wall): Promise<Result> {
  const hung = await store.getString('hung');
  if (!hung.ok) return hung;
  if (hung.value !== null) return ok(undefined);
  const first: [Color, number, number, string][] = [
    ['teal', 0.03, 0.04, translate('first.move')],
    ['yellow', 0.95, 0.12, translate('first.write')],
    ['pink', 0.42, 0.5, translate('first.color')],
    ['blue', 0, 0.95, translate('first.join')],
    ['green', 1, 0.98, translate('first.agent')],
  ];
  for (const [index, [color, x, y, text]] of first.entries()) {
    const value: Tile = { x, y, color, text, did: 'added', at: Date.now() + index, by: '', agent: false };
    const written = await store.putJsonEntry({ key: `${TILES}first-${index + 1}`, value, revision: null });
    if (!written.ok && (written.unavailable || !written.retriable)) return written;
  }
  return store.putString({ key: 'hung', value: 'once' });
}

// The place farthest from every tile there is.
export function freeSpot(tiles: readonly Pick<Tile, 'x' | 'y'>[]): { x: number; y: number } {
  const STEPS = 8;
  let best = { x: 0.5, y: 0.5 };
  let farthest = -1;
  for (let row = 0; row <= STEPS; row += 1) {
    for (let column = 0; column <= STEPS; column += 1) {
      const spot = { x: column / STEPS, y: row / STEPS };
      const nearest = Math.min(2, ...tiles.map((tile) => Math.hypot(tile.x - spot.x, tile.y - spot.y)));
      const fromMiddle = Math.hypot(spot.x - 0.5, spot.y - 0.5);
      if (nearest - fromMiddle / 100 > farthest) {
        farthest = nearest - fromMiddle / 100;
        best = spot;
      }
    }
  }
  return best;
}

const leastUsed = (tiles: readonly Tile[]): Color => {
  const uses = (color: Color): number => tiles.filter((tile) => tile.color === color).length;
  return [...COLORS].sort((a, b) => uses(a) - uses(b))[0]!;
};

export const isColor = (value: unknown): value is Color => COLORS.includes(value as Color);
