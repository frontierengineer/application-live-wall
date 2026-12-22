import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { frameDocument, loadDesignSystem, type DesignSystemPage } from './view/design-system.ts';

// Two screens of one installation side by side, drawn in a browser with the Frontier checkout's own Design System.
// WALL_SHOTS names a directory to keep screenshots of them in.
const root = new URL('..', import.meta.url).pathname;
const frontier = process.env.FRONTIER_REPO || join(root, '..', '..', 'frontier');
const shots = process.env.WALL_SHOTS;

interface Box { x: number; y: number; width: number; height: number }
interface Locator {
  first(): Locator;
  locator(selector: string): Locator;
  waitFor(options?: { state: string }): Promise<void>;
  boundingBox(): Promise<Box | null>;
  click(): Promise<void>;
  focus(): Promise<void>;
  count(): Promise<number>;
  evaluate<T>(code: (element: HTMLElement) => T): Promise<T>;
}
interface Frame { locator(selector: string): Locator; evaluate<T>(code: string): Promise<T> }
interface Page {
  setContent(html: string): Promise<void>;
  addScriptTag(options: { content: string }): Promise<unknown>;
  evaluate<T>(code: string): Promise<T>;
  evaluate<T, A>(code: (argument: A) => T, argument: A): Promise<T>;
  waitForFunction(code: string, argument?: undefined, options?: { timeout: number }): Promise<unknown>;
  frames(): Frame[];
  on(event: 'pageerror', handler: (error: Error) => void): void;
  screenshot(options: { path: string }): Promise<unknown>;
  mouse: { move(x: number, y: number, options?: { steps: number }): Promise<void>; down(): Promise<void>; up(): Promise<void> };
  keyboard: { press(key: string): Promise<void>; type(words: string): Promise<void> };
  context(): { newCDPSession(page: Page): Promise<{ send(method: string, parameters: object): Promise<unknown> }> };
  close(): Promise<void>;
}

let browser: { newPage(options: Record<string, unknown>): Promise<Page>; close(): Promise<void> };
let designSystem: DesignSystemPage;
let bundle = '';
// Frontier's own check of a view: every control that does not say what it does.
let undescribed = '';

before(async () => {
  const { buildSync } = await import(join(frontier, 'node_modules', 'esbuild', 'lib', 'main.js'));
  designSystem = await loadDesignSystem(frontier, buildSync);
  bundle = buildSync({ entryPoints: [join(root, 'test', 'view', 'page.ts')], bundle: true, format: 'iife', platform: 'browser', write: false, absWorkingDir: root }).outputFiles[0].text;
  const { undescribedIn } = await import(join(frontier, 'scripts', 'tools', 'ui', 'undescribed.ts'));
  undescribed = `(${undescribedIn})(document)`;
  const { chromium } = await import(join(frontier, 'node_modules', 'playwright', 'index.mjs'));
  browser = await chromium.launch();
});
after(() => browser?.close());

interface Looks { mode?: 'dark' | 'light'; laptop?: number; tablet?: number; height?: number; reduced?: boolean; arrange?: string }

async function twoScreens({ mode = 'dark', laptop = 1000, tablet = 420, height = 700, reduced = false, arrange = '' }: Looks = {}) {
  const page = await browser.newPage({ viewport: { width: laptop + tablet + 12, height }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent('<!doctype html><body style="margin: 0; display: flex; gap: 12px; background: #777"></body>');
  await page.addScriptTag({ content: bundle });
  await page.evaluate(`
    held.latency = 15;
    held.surface('laptop', 'Work laptop').surface('tablet', 'Kitchen tablet', ['touch']);
    held.worker('laptop', 'Work laptop').worker('studio', 'Studio').worker('old', 'Old server', false);
    for (let count = 0; count < 40; count += 1) {
      held.call('report-load', { workerId: 'laptop', processor: 0.15 + 0.1 * Math.sin(count / 3), memory: 0.46, memoryBytes: 17179869184 });
      held.call('report-load', { workerId: 'studio', processor: 0.5 + 0.35 * Math.sin(count / 5), memory: 0.3 + count / 200, memoryBytes: 68719476736 });
    }
    ${arrange}`);
  await page.evaluate(async ({ screens, html, scripts }) => {
    for (const [surfaceId, width] of screens) {
      const frame = document.createElement('iframe');
      frame.style.cssText = `border: 0; block-size: 100vh; inline-size: ${width}px; flex: none`;
      frame.srcdoc = html;
      await new Promise((done) => { frame.onload = done; document.body.append(frame); });
      const inside = frame.contentWindow as unknown as { eval(code: string): void; mount(surfaceId: string): void };
      for (const script of scripts) inside.eval(script);
      inside.mount(surfaceId as string);
    }
  }, { screens: [['laptop', laptop], ['tablet', tablet]], html: frameDocument(designSystem, mode), scripts: [designSystem.behaviorsScript, bundle] });
  const [, onLaptop, onTablet] = page.frames() as [Frame, Frame, Frame];
  await onLaptop.locator('.tile').first().waitFor();
  await page.waitForFunction('[...document.querySelectorAll("iframe")].every((frame) => frame.contentDocument.querySelectorAll(".tile").length === 5 && frame.contentDocument.querySelectorAll(".screens li").length === 2)');
  // Until everything has arrived where it goes.
  await page.evaluate('new Promise((done) => setTimeout(done, 900))');
  return { page, onLaptop, onTablet, errors };
}

const tile = (words: string): string => `.tile:has(.words:text-is("${words}"))`;
const place = (frame: Frame, words: string) => frame.evaluate<{ x: number; y: number; glows: boolean; flag: string }>(`(() => {
  const each = [...document.querySelectorAll('.tile')].find((tile) => tile.querySelector('.words').textContent === ${JSON.stringify(words)});
  return { x: Number(each.style.getPropertyValue('--x')), y: Number(each.style.getPropertyValue('--y')), glows: each.hasAttribute('data-glows'), flag: each.querySelector('.flag').textContent };
})()`);
const placed = (words: string, within: string): string => `[...document.querySelectorAll('iframe')].every((frame) => [...frame.contentDocument.querySelectorAll('.tile')].some((tile) => { const [x, y] = ['--x', '--y'].map((name) => Number(tile.style.getPropertyValue(name))); return tile.querySelector('.words').textContent === ${JSON.stringify(words)} && ${within}; }))`;
const DRAG_ME = 'A tile dragged here moves on every screen.';

async function drag(page: Page, held: Locator, right: number, down: number, let_go = true): Promise<void> {
  const box = (await held.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + right, y + down, { steps: 25 });
  if (let_go) await page.mouse.up();
}

for (const mode of ['dark', 'light'] as const) {
  test(`a tile dragged on one screen moves on the other while it is held, lit and named by the screen that holds it (${mode})`, async () => {
    const { page, onLaptop, onTablet, errors } = await twoScreens({ mode, laptop: 700, tablet: 900 });
    if (shots) await page.screenshot({ path: join(shots, `wall-${mode}.png`) });
    const before = await place(onTablet, DRAG_ME);
    await drag(page, onLaptop.locator(tile(DRAG_ME)), 250, 150, false);
    await page.waitForFunction(`[...document.querySelectorAll('iframe')[1].contentDocument.querySelectorAll('.tile')].some((tile) => tile.hasAttribute('data-glows') && Number(tile.style.getPropertyValue('--x')) > ${before.x + 0.3})`);
    const during = await place(onTablet, DRAG_ME);
    assert.ok((await onTablet.locator('.add').boundingBox())!.width < 120, 'the news beside it leaves the button its size');
    assert.ok(during.glows);
    assert.equal(during.flag, 'Work laptop');
    assert.equal((await place(onLaptop, DRAG_ME)).flag, '', 'the screen at hand is not told who it is');
    assert.equal(await onTablet.evaluate('document.querySelector(".news").textContent'), 'Work laptop moved \u201cA tile dragged here moves on every\u2026\u201d', 'long words are cut short in the news');
    if (shots) await page.screenshot({ path: join(shots, `wall-${mode}-dragging.png`) });
    await page.mouse.up();
    const there = await place(onLaptop, DRAG_ME);
    await page.waitForFunction(placed(DRAG_ME, `Math.abs(x - ${there.x}) < 0.02 && Math.abs(y - ${there.y}) < 0.02`));
    await page.waitForFunction(`![...document.querySelectorAll('iframe')].some((frame) => frame.contentDocument.querySelector('[data-glows]'))`);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test(`every control says what it does, a chosen tile's among them (${mode})`, async () => {
    const { page, onLaptop, onTablet } = await twoScreens({ mode });
    for (const frame of [onLaptop, onTablet]) {
      await frame.locator('.tile').first().click();
      await frame.locator('.bar').waitFor();
      assert.deepEqual(await frame.evaluate<string[]>(undescribed), []);
      assert.deepEqual(await frame.evaluate<string[]>(`[...document.querySelectorAll('[data-info]')].map((each) => each.getAttribute('data-info') ?? '').filter((info) => /[.!?]\\s+\\S/.test(info))`), [], 'each in one sentence');
      assert.equal(await frame.locator('.hint').count(), 0, 'and no paragraph explains the wall');
    }
    if (shots) await page.screenshot({ path: join(shots, `wall-${mode}-chosen.png`) });
    await page.close();
  });
}

test('by keyboard a tile is moved, colored, written on and taken down, and each shows on the other screen', async () => {
  const { page, onLaptop, onTablet } = await twoScreens();
  await onLaptop.locator(tile(DRAG_ME)).focus();
  const before = await place(onLaptop, DRAG_ME);
  for (let presses = 0; presses < 3; presses += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await page.waitForFunction(placed(DRAG_ME, `Math.abs(x - ${before.x + 0.12}) < 0.001 && Math.abs(y - ${before.y + 0.2}) < 0.001`));
  await page.keyboard.press('Tab');
  assert.equal(await onLaptop.evaluate('document.activeElement.getAttribute("aria-label")'), 'Teal', 'Tab goes from the tile to what can be done to it');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const tint = `[...document.querySelectorAll('iframe')[1].contentDocument.querySelectorAll('.tile')].some((tile) => tile.querySelector('.words').textContent === ${JSON.stringify(DRAG_ME)} && tile.style.getPropertyValue('--tint').includes('orange'))`;
  await page.waitForFunction(tint);
  await onLaptop.locator(tile(DRAG_ME)).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Dinner at seven');
  await onTablet.locator(tile('Dinner at seven')).waitFor();
  await page.keyboard.press('Enter');
  assert.equal(await onLaptop.locator('textarea').count(), 0);
  await page.keyboard.press('Delete');
  await onTablet.locator(tile('Dinner at seven')).waitFor({ state: 'detached' });
  assert.equal(await page.evaluate('[...held.kept.keys()].filter((key) => key.startsWith("tiles/")).length'), 4);
  await page.close();
});

test('a finger drags a tile as a mouse does', async () => {
  const { page, onLaptop } = await twoScreens();
  const before = await place(onLaptop, DRAG_ME);
  const box = (await onLaptop.locator(tile(DRAG_ME)).boundingBox())!;
  const finger = await page.context().newCDPSession(page);
  const touch = (type: string, moved: number) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 40 + moved, y: box.y + 40 + moved }] });
  await touch('touchStart', 0);
  for (let moved = 10; moved <= 150; moved += 10) await touch('touchMove', moved);
  await touch('touchEnd', 0);
  await page.waitForFunction(placed(DRAG_ME, `x > ${before.x + 0.15} && y > ${before.y + 0.15}`));
  await page.close();
});

test('Escape puts the old words back on every screen', async () => {
  const { page, onLaptop, onTablet } = await twoScreens();
  await onLaptop.locator(tile(DRAG_ME)).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type(' Or not');
  await onTablet.locator(tile(`${DRAG_ME} Or not`)).waitFor();
  await page.keyboard.press('Escape');
  await onTablet.locator(tile(DRAG_ME)).waitFor();
  await page.close();
});

test('a new tile is written on at once, and one left blank is taken down again', async () => {
  const { page, onLaptop, onTablet } = await twoScreens();
  await onLaptop.locator('.add').click();
  await onLaptop.locator('textarea').waitFor();
  await page.keyboard.type('Milk');
  await onTablet.locator(tile('Milk')).waitFor();
  await page.keyboard.press('Enter');
  await onLaptop.locator('.add').click();
  await onLaptop.locator('textarea').waitFor();
  await page.waitForFunction('document.querySelectorAll("iframe")[1].contentDocument.querySelectorAll(".tile").length === 7');
  await page.keyboard.press('Enter');
  await page.waitForFunction('[...document.querySelectorAll("iframe")].every((frame) => frame.contentDocument.querySelectorAll(".tile").length === 6)');
  await page.close();
});

test('what the store missed saying is read again, and a change the wall did not keep is put back and said', async () => {
  const { page, onLaptop } = await twoScreens();
  await page.evaluate(`held.writing = { ok: false, message: 'the host could not write it', retriable: false }`);
  const before = await place(onLaptop, DRAG_ME);
  await drag(page, onLaptop.locator(tile(DRAG_ME)), 200, 100);
  await page.waitForFunction('held.toasts.length > 0');
  await page.waitForFunction(placed(DRAG_ME, `Math.abs(x - ${before.x}) < 0.001 && Math.abs(y - ${before.y}) < 0.001`));
  assert.deepEqual(await page.evaluate('held.toasts[0]'), { text: 'The wall did not keep that change. the host could not write it.', tone: 'danger' });
  await page.close();
});

test('a screen that is hidden is no longer said to show the wall, and is again once it does', async () => {
  const { page } = await twoScreens();
  const shown = (count: number): string => `document.querySelector('iframe').contentDocument.querySelectorAll('.screens li').length === ${count}`;
  await page.evaluate(`document.querySelectorAll('iframe')[1].style.display = 'none'`);
  await page.waitForFunction(shown(1));
  await page.evaluate(`document.querySelectorAll('iframe')[1].style.display = ''`);
  await page.waitForFunction(shown(2));
  await page.close();
});

test('while the host is starting it is asked again about once a second, until it answers', async () => {
  const { page } = await twoScreens();
  const hide = (display: string): string => `for (const frame of document.querySelectorAll('iframe')) frame.style.display = '${display}'`;
  await page.evaluate(`held.starting = true; ${hide('none')}`);
  await page.evaluate('new Promise((done) => setTimeout(done, 300))');
  await page.evaluate(`held.asked = 0; ${hide('')}`);
  await page.evaluate('new Promise((done) => setTimeout(done, 2500))');
  const asked = await page.evaluate<number>('held.asked');
  assert.ok(asked >= 3 && asked <= 9, `two screens asked ${asked} times in two and a half seconds`);
  await page.evaluate('held.starting = false; held.asked = 0');
  await page.waitForFunction('held.asked === 2');
  await page.close();
});

test('a screen told that its subscription to the host is lost asks again at once and reads the tiles again', async () => {
  const { page } = await twoScreens();
  const tiles = (count: number): string => `[...document.querySelectorAll('iframe')].every((frame) => frame.contentDocument.querySelectorAll('.tile').length === ${count})`;
  const before = await page.evaluate<number>(`document.querySelector('iframe').contentDocument.querySelectorAll('.tile').length`);
  await page.evaluate(`held.kept.delete([...held.kept.keys()].find((key) => key.startsWith('tiles/'))); held.asked = 0; held.lose()`);
  await page.waitForFunction('held.asked === 2', undefined, { timeout: 900 });
  await page.waitForFunction(tiles(before - 1), undefined, { timeout: 900 });
  await page.waitForFunction(`[...document.querySelectorAll('iframe')].every((frame) => frame.contentDocument.querySelectorAll('.screens li').length === 2)`);
  await page.close();
});

test('with motion reduced a tile is at once where it goes', async () => {
  const { page, onTablet } = await twoScreens({ reduced: true });
  await page.evaluate(`(() => { const tile = JSON.parse(held.kept.get('tiles/first-1').value); held.put('tiles/first-1', { ...tile, x: 0.8, did: 'moved', by: 'laptop', at: Date.now() }); })()`);
  const seen = await onTablet.evaluate<number[]>(`new Promise((done) => {
    const seen = new Set();
    const tile = [...document.querySelectorAll('.tile')].find((each) => each.querySelector('.words').textContent === ${JSON.stringify(DRAG_ME)});
    const until = performance.now() + 600;
    const look = () => { seen.add(Number(tile.style.getPropertyValue('--x'))); if (performance.now() < until) requestAnimationFrame(look); else done([...seen]); };
    look();
  })`);
  assert.deepEqual(seen.filter((x) => x !== 0.03 && x !== 0.8), [], 'it was never in between');
  assert.equal(seen.at(-1), 0.8);
  await page.close();
});

test('a wall with every tile taken down is an icon, a heading and Add a tile, with no line, and a tile hung takes their place', async () => {
  const { page, onLaptop, onTablet } = await twoScreens();
  await onLaptop.locator('.tile').first().waitFor();
  await page.evaluate(`for (const key of [...held.kept.keys()].filter((each) => each.startsWith('tiles/'))) { held.kept.delete(key); held.changed(key, 'deleted'); }`);
  const emptyOf = `(() => { const empty = document.querySelector('.wall frontier-empty'); return empty === null ? null : [empty.querySelectorAll('svg').length, [...empty.querySelectorAll('h2')].map((each) => each.textContent), [...empty.querySelectorAll('p')].map((each) => each.textContent), [...empty.querySelectorAll('button')].map((each) => each.textContent)]; })()`;
  for (const frame of [onLaptop, onTablet]) {
    await frame.locator('.wall frontier-empty').waitFor();
    assert.deepEqual(await frame.evaluate(emptyOf), [2, ['No tiles'], [], ['Add a tile']]);
    assert.deepEqual(await frame.evaluate<string[]>(undescribed), []);
  }
  if (shots) await page.screenshot({ path: join(shots, 'wall-empty.png') });
  await onLaptop.locator('.wall frontier-empty button').click();
  await onTablet.locator('.tile').first().waitFor();
  for (const frame of [onLaptop, onTablet]) await frame.locator('.wall frontier-empty').waitFor({ state: 'detached' });
  await page.close();
});

test('a display with no input shows the wall and offers nothing to press', async () => {
  const { page, onTablet } = await twoScreens({ arrange: `held.surfaces[1].inputs = [];`, tablet: 900 });
  await page.waitForFunction(`document.querySelectorAll('iframe')[1].contentDocument.querySelector('main').dataset.acts === 'false'`);
  assert.equal(await onTablet.evaluate('document.querySelector(".add").checkVisibility()'), false);
  await page.evaluate(`for (const key of [...held.kept.keys()].filter((each) => each.startsWith('tiles/'))) { held.kept.delete(key); held.changed(key, 'deleted'); }`);
  await onTablet.locator('.wall frontier-empty').waitFor();
  assert.equal(await onTablet.evaluate('document.querySelector(".wall frontier-empty button").checkVisibility()'), false, 'nor on an emptied wall');
  await page.close();
});

test('a screen nobody has named is not shown by its id', async () => {
  const { page, onLaptop } = await twoScreens({ arrange: `held.surfaces[1].title = 'tablet';` });
  assert.equal(await onLaptop.evaluate('document.querySelector(".screens").lastElementChild.textContent'), 'Another computer');
  await page.close();
});

test('in the smallest panel it fits, every tile the wall came with is on the wall with all its words', async () => {
  const { page, onTablet } = await twoScreens({ tablet: 280, height: 380 });
  if (shots) await page.screenshot({ path: join(shots, 'wall-smallest.png') });
  const outside = await onTablet.evaluate<string[]>(`(() => {
    const wall = document.querySelector('.wall').getBoundingClientRect();
    return [...document.querySelectorAll('.tile')].filter((tile) => { const box = tile.getBoundingClientRect(); return box.left < wall.left || box.right > wall.right || box.top < wall.top || box.bottom > wall.bottom; }).map((tile) => tile.textContent);
  })()`);
  assert.deepEqual(outside, []);
  const cut = await onTablet.evaluate<string[]>('[...document.querySelectorAll(".words")].filter((words) => words.scrollHeight > words.clientHeight).map((words) => words.textContent)');
  assert.deepEqual(cut, [], 'and every word is on its tile');
  await page.close();
});
