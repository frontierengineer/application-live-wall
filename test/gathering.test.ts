import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Result } from '../../application';
import { BEAT_MS, createGathering, type News } from '../src/gathering.ts';
import { FakeInstallation } from './fake.ts';

const taken: Result = { ok: true, value: undefined };
const load = (workerId: string, processor: number) => ({ workerId, processor, memory: 0.5, memoryBytes: 8e9 });

test('every screen hears at once who joins and who leaves', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const gathering = createGathering(() => 0);
  const heard: string[][] = [];
  const leave = gathering.join('laptop', async (news) => { heard.push(news.screens); return taken; });
  await Promise.resolve();
  const tabletLeaves = gathering.join('tablet', async () => taken);
  await new Promise((done) => setImmediate(done));
  tabletLeaves();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(heard[0], ['laptop']);
  assert.deepEqual(heard.at(-1), ['laptop']);
  assert.ok(heard.some((screens) => screens.join() === 'laptop,tablet'));
  leave();
});

test('a screen that takes nothing any more is gone, though its subscription never ended', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let now = 0;
  const gathering = createGathering(() => now);
  let screens: string[] = [];
  const leave = gathering.join('laptop', async (news) => { screens = news.screens; return taken; });
  const leaveToo = gathering.join('tablet', () => new Promise<Result>(() => {}));
  for (let beats = 0; beats < 5; beats += 1) {
    now += BEAT_MS;
    t.mock.timers.tick(BEAT_MS);
    await new Promise((done) => setImmediate(done));
  }
  assert.deepEqual(screens, ['laptop']);
  leave();
  leaveToo();
});

test('a slow screen has one message on its way at a time, and then the newest', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const gathering = createGathering(() => 0);
  const given: News[] = [];
  let take: (() => void) | undefined;
  const leave = gathering.join('laptop', (news) => { given.push(news); return new Promise((done) => { take = () => done(taken); }); });
  for (let beats = 0; beats < 4; beats += 1) {
    gathering.report(load('studio', beats / 10));
    t.mock.timers.tick(BEAT_MS);
  }
  assert.equal(given.length, 1);
  take!();
  await new Promise((done) => setImmediate(done));
  assert.equal(given.length, 2);
  assert.deepEqual(given[1]!.loads[0]!.processor, [0, 0.1, 0.2, 0.3]);
  leave();
});

test('a worker is told whether anyone looks, its measurements are few, and one that went quiet is left out', () => {
  let now = 0;
  const gathering = createGathering(() => now);
  assert.equal(gathering.report(load('studio', 0.1)), false);
  for (let count = 0; count < 100; count += 1) gathering.report(load('studio', 0.2));
  let news: News | undefined;
  const hear = async (said: News) => { news = said; return taken; };
  gathering.join('laptop', hear)();
  assert.equal(news!.loads[0]!.processor.length, 60);
  now += 31_000;
  const leave = gathering.join('laptop', hear);
  assert.deepEqual(news!.loads, []);
  assert.equal(gathering.report(load('studio', 0.1)), true);
  leave();
});

test('the methods refuse what they cannot take, naming the field, and describe says it is installed', async () => {
  const held = new FakeInstallation().surface('laptop', 'Laptop');
  assert.deepEqual(await held.call('describe', {}), { installed: true, title: 'Live Wall' });
  const refusedFor = async (input: Record<string, unknown>) => { const answer = await held.call('report-load', input) as { field?: string }; return answer.field; };
  assert.equal(await refusedFor({}), 'workerId');
  assert.equal(await refusedFor({ ...load('studio', 2) }), 'processor');
  assert.equal(await refusedFor({ ...load('studio', 0), memory: Number.NaN }), 'memory');
  assert.equal(await refusedFor({ ...load('studio', 0), memoryBytes: 0 }), 'memoryBytes');
  assert.deepEqual(await held.call('report-load', load('studio', 0.5)), { showing: false });
  const following = await held.follow({}, () => {}) as { field?: string };
  assert.equal(following.field, 'surfaceId');
});
