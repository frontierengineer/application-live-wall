import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Contributions } from '../../application';
import { registration as host } from '../host.ts';
import { COLORS } from '../src/tiles.ts';
import { registration as surface } from '../surface.ts';
import { registration as worker } from '../worker.ts';

const read = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const contributions = JSON.parse(read('contributions.json')) as Contributions;
const ids = (list: readonly { id: string }[] | undefined): string[] => (list ?? []).map((item) => item.id).sort();

test('what contributions.json declares is what the bundles register', () => {
  assert.equal(contributions.id, 'github.com/frontierengineer/application-live-wall');
  assert.deepEqual(ids(contributions.surface?.panels), Object.keys(surface.panels).sort());
  assert.deepEqual(ids(contributions.surface?.actions), Object.keys(surface.actions).sort());
  assert.deepEqual(ids(contributions.host?.methods), Object.keys(host.methods).sort());
  assert.deepEqual(Object.keys(contributions.worker ?? {}), Object.keys(worker));
});

test('the wall asks for no input, so a touch screen and a display on a wall show it too', () => {
  assert.deepEqual(contributions.surface?.panels?.map((panel) => panel.inputs), [undefined]);
});

test('the colors offered for a message are the colors a tile can have', () => {
  const color = contributions.surface?.actions?.[0]?.input?.find((field) => field.key === 'color');
  assert.ok(color?.type === 'select' && Array.isArray(color.choices));
  assert.deepEqual((color.choices as { value: string }[]).map((choice) => choice.value), [...COLORS]);
});

test('every word the code asks for is in translations.json, and every word there is asked for', () => {
  const files = ['surface.ts', 'host.ts', 'worker.ts', ...['src', 'src/view'].flatMap((directory) => readdirSync(new URL(`../${directory}`, import.meta.url)).filter((file) => file.endsWith('.ts')).map((file) => `${directory}/${file}`))];
  const known = Object.keys((JSON.parse(read('translations.json')) as { en: Record<string, string> }).en);
  const groups = new Set(known.map((token) => token.split('.')[0]));
  const code = files.map(read).join('\n');
  const unnamed = ['workstation', 'touch', 'display'].map((type) => `screens.unnamed_${type}`);
  const quoted = new Set([...unnamed, ...[...code.matchAll(/'([a-z_]+(?:\.[a-z_]+)?)'/g)].map((match) => match[1]!)]);
  assert.deepEqual(known.filter((token) => !quoted.has(token)), [], 'in translations.json and never asked for');
  assert.deepEqual([...quoted].filter((token) => token.includes('.') && groups.has(token.split('.')[0]) && !known.includes(token)), [], 'asked for and not in translations.json');
});

test('package.json has its lock beside it, which Frontier needs to install an Application', () => {
  assert.ok(existsSync(new URL('../package-lock.json', import.meta.url)));
});
