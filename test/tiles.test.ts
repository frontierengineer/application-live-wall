import { test } from 'node:test';
import assert from 'node:assert/strict';
import { putMessage } from '../src/action.ts';
import { addTile, changeTile, freeSpot, hangFirstTiles, MOST_TILES, readTiles, type Tile } from '../src/tiles.ts';
import { FakeInstallation } from './fake.ts';

const laptop = { by: 'laptop', agent: false };
const tablet = { by: 'tablet', agent: false };
const installation = () => new FakeInstallation().surface('laptop', 'Laptop').surface('tablet', 'Tablet');
const wallOf = (held: FakeInstallation) => held.action('laptop');
const tilesOf = async (held: FakeInstallation): Promise<Map<string, Tile>> => {
  const read = await readTiles(wallOf(held).store);
  assert.ok(read.ok);
  return read.value;
};
const hung = async (held: FakeInstallation, words: string): Promise<string> => {
  const added = await addTile(wallOf(held), words, 'teal', laptop);
  assert.ok(added.ok);
  return added.value.id;
};

test('two screens that change one tile at the same moment both keep what they did', async () => {
  const held = installation();
  const id = await hung(held, 'Hello');
  const { store } = wallOf(held);
  const both = await Promise.all([changeTile(store, id, { x: 0.25, y: 0.75 }, laptop), changeTile(store, id, { text: 'Hello there' }, tablet), changeTile(store, id, { color: 'red' }, laptop)]);
  assert.ok(both.every((each) => each.ok));
  const { x, y, text, color } = (await tilesOf(held)).get(id)!;
  assert.deepEqual({ x, y, text, color }, { x: 0.25, y: 0.75, text: 'Hello there', color: 'red' });
});

test('a tile says what was last done to it and on which screen', async () => {
  const held = installation();
  const id = await hung(held, 'Hello');
  await changeTile(wallOf(held).store, id, { x: 1 }, tablet);
  const { did, by } = (await tilesOf(held)).get(id)!;
  assert.deepEqual({ did, by }, { did: 'moved', by: 'tablet' });
});

test('a change to a tile that was taken down writes nothing', async () => {
  const held = installation();
  assert.deepEqual(await changeTile(wallOf(held).store, 'gone', { x: 1 }, laptop), { ok: true, value: null });
  assert.deepEqual(held.writes, []);
});

test('the first tiles are hung once, and one that was taken down stays down', async () => {
  const held = installation();
  assert.ok((await hangFirstTiles(wallOf(held))).ok);
  assert.equal((await tilesOf(held)).size, 5);
  const said = [...(await tilesOf(held)).values()].map((tile) => tile.text).sort();
  assert.deepEqual(said, ['A device joins with a code. No account needed.', 'A pressed tile takes a color.', 'A tile dragged here moves on every screen.', 'A tile pressed twice takes words.', 'An agent can hang a tile here.'], 'each says what is, with no order and nobody speaking');
  await wallOf(held).store.delete('tiles/first-1');
  assert.ok((await hangFirstTiles(wallOf(held))).ok);
  assert.equal((await tilesOf(held)).size, 4);
});

test('a new tile goes to the free place, and the wall takes no more than it holds', async () => {
  assert.deepEqual(freeSpot([]), { x: 0.5, y: 0.5 });
  assert.deepEqual(freeSpot([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }]), { x: 1, y: 1 });
  const held = installation();
  for (let count = 0; count < MOST_TILES; count += 1) await hung(held, 'Hello');
  const places = new Set([...(await tilesOf(held)).values()].map(({ x, y }) => `${x} ${y}`));
  assert.equal(places.size, MOST_TILES, 'no tile hangs exactly on another');
  assert.deepEqual(await addTile(wallOf(held), 'One more', null, laptop), { ok: false, message: 'The wall is full.', retriable: false });
});

test('an agent puts a message on the wall, said to be an agent\'s, and a person elsewhere is told theirs is there', async () => {
  const held = installation();
  assert.equal(await putMessage(held.action('laptop', 'session-1'), { message: '  The build is green  ', color: 'green' }), undefined);
  const [tile] = [...(await tilesOf(held)).values()];
  assert.deepEqual({ text: tile!.text, color: tile!.color, by: tile!.by, agent: tile!.agent }, { text: 'The build is green', color: 'green', by: 'laptop', agent: true });
  assert.deepEqual(held.toasts, [{ text: 'Your message is on the wall.', tone: 'success' }]);
  held.inDeck = 1;
  await putMessage(held.action('laptop'), { message: 'Hello' });
  assert.equal(held.toasts.length, 1, 'a deck that shows the wall shows the message itself');
});

test('a message that says nothing, or too much, is refused by its field', async () => {
  const held = installation();
  assert.deepEqual(await putMessage(held.action('laptop'), { message: ' ' }), { ok: false, message: 'No message is given.', retriable: false, field: 'message' });
  const long = await putMessage(held.action('laptop'), { message: 'x'.repeat(141) });
  assert.ok(long && !long.ok && !long.unavailable && long.field === 'message');
  assert.deepEqual(held.writes, []);
});
