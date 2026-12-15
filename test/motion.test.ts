import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, resting } from '../src/view/motion.ts';
import { colorsOf } from '../src/view/screens.ts';

test('a tile arrives where it goes within a second, and never swings past it', () => {
  const spring = resting(0);
  spring.to = 1;
  let seconds = 0;
  while (advance(spring, 13, 1 / 60)) {
    assert.ok(spring.at <= 1);
    seconds += 1 / 60;
  }
  assert.ok(seconds > 0.2 && seconds < 1, `it took ${seconds} seconds`);
  assert.deepEqual(spring, { at: 1, to: 1, speed: 0 });
});

test('a tile sent on before it has arrived keeps its speed', () => {
  const spring = resting(0);
  spring.to = 0.5;
  for (let frames = 0; frames < 6; frames += 1) advance(spring, 13, 1 / 60);
  const { speed } = spring;
  spring.to = 1;
  advance(spring, 13, 1 / 1000);
  assert.ok(spring.speed > speed && spring.speed < speed * 1.5);
});

test('every screen gives the screens the same colors, and the first eight are told apart', () => {
  const ids = ['h', 'b', 'a', 'd', 'c', 'g', 'f', 'e'];
  assert.deepEqual([...colorsOf(ids)].sort(), [...colorsOf([...ids].reverse())].sort());
  assert.equal(new Set(colorsOf(ids).values()).size, 8);
});
