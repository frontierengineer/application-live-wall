import type { PanelContext } from '../../../application';
import { followTiles } from '../follow.ts';
import { notKept, text } from '../text.ts';
import { addTile, LONGEST_TEXT, TILES, type Change, type Maker, type Tile } from '../tiles.ts';
import { createBar, swatch } from './bar.ts';
import { h, icon, says } from './dom.ts';
import type { Screens } from './screens.ts';
import { advance, arrive, motionReduced, resting, type Spring } from './motion.ts';
import { EDGE } from './styles.ts';
import { createWriter } from './writer.ts';

interface Placed {
  id: string;
  tile: Tile;
  x: Spring;
  y: Spring;
  // Whether this screen's hand holds it.
  held: boolean;
  field: HTMLTextAreaElement | null;
  element: HTMLElement;
  words: HTMLElement;
  flag: HTMLElement;
  dimming: ReturnType<typeof setTimeout> | undefined;
}

const FOLLOWS = 13;
const FOLLOWS_A_HAND = 45;
const A_DRAG_PX = 5;
const A_STEP = 0.04;
const A_LEAP = 0.2;
const GLOWS_MS = 1_500;
const MOST_TILT = 5;
const SIZES = ['large', 'medium', 'small', 'least'];

const STEPS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const DID: Readonly<Record<Tile['did'], string>> = { added: 'news.added', moved: 'news.moved', colored: 'news.colored', wrote: 'news.wrote' };

const onWall = (value: number): number => Math.min(1, Math.max(0, value));
const inShort = (words: string): string => (words.length > 36 ? `${words.slice(0, 35).trimEnd()}…` : words);

// The wall itself: the tiles where the store has them, moved by this screen's hand and keys and by everyone else's.
// The panel's icon, as contributions.json draws it, all in outline.
const WALL_ICON = 'M4 4h7v9H4zM14 4h6v5h-6zM14 12h6v8h-6zM4 16h7v4H4z';

export function createBoard(context: PanelContext, screens: Screens) {
  const t = (token: string, values?: Record<string, string | number>): string => text(context, token, values);
  const maker: Maker = { by: context.currentSurface.id, agent: false };
  const placed = new Map<string, Placed>();
  const news = h('p', { class: 'news', 'aria-live': 'polite' });
  const wall = h('section', { class: 'wall', 'aria-label': t('wall.label') });
  let chosen: Placed | null = null;
  let opened = false;

  // Hangs a new tile in free space, ready to be written on.
  const add = async (): Promise<void> => {
    const added = await addTile(context, '', null, maker);
    if (!added.ok) {
      await context.toasts.show({ text: added.message, tone: 'danger' });
      return;
    }
    const { id, tile } = added.value;
    if (!placed.has(id)) hear(id, tile);
    const each = placed.get(id)!;
    each.element.focus({ preventScroll: true });
    write(each, true);
  };
  // What a wall with every tile taken down shows in their place.
  const empty = h('frontier-empty', {},
    icon(WALL_ICON),
    h('h2', {}, t('wall.empty')),
    h('button', { class: 'add-first', 'data-variant': 'primary', ...says(t('add'), t('info.add')), click: () => { void add(); } }, icon('M5 12h14M12 5v14'), h('span', {}, t('add'))),
  );
  const drawEmpty = (): void => {
    if (opened && placed.size === 0) wall.append(empty);
    else empty.remove();
  };

  const tiles = followTiles(context.store, hear);
  const writer = createWriter(context.store, maker, (answer) => { void context.toasts.show(notKept(context, answer)); }, (id) => { void tiles.read(id); });
  const bar = createBar(t, {
    color: (color) => { if (chosen) change(chosen, { color }); },
    write: () => { if (chosen) write(chosen); },
    takeDown: () => { if (chosen) void takeDown(chosen); },
  });
  wall.append(bar.element);
  wall.addEventListener('pointerdown', (event) => { if (event.target === wall) choose(null); });

  // What the store has of a tile now. A change of this screen's own still on its way is newer, and is read back after.
  function hear(id: string, tile: Tile | null): void {
    const there = placed.get(id);
    if (tile === null) {
      if (there) remove(there);
      return;
    }
    if (!there) {
      const hung = hang(id, tile);
      if (opened) {
        hung.element.dataset.new = '';
        tell(hung);
      }
      return;
    }
    if (writer.isWriting(id)) return;
    const changed = there.tile.at !== tile.at || there.tile.by !== tile.by;
    there.tile = tile;
    if (!there.held) [there.x.to, there.y.to] = [tile.x, tile.y];
    draw(there);
    if (changed) tell(there);
  }

  function hang(id: string, tile: Tile): Placed {
    const words = h('p', { class: 'words' });
    const flag = h('span', { class: 'flag', 'aria-hidden': 'true' });
    const element = h('article', { class: 'tile', tabindex: '0' }, words, flag);
    const each: Placed = { id, tile, x: resting(tile.x), y: resting(tile.y), held: false, field: null, element, words, flag, dimming: undefined };
    element.addEventListener('pointerdown', (event) => grab(each, event));
    element.addEventListener('keydown', (event) => key(each, event));
    element.addEventListener('focus', () => choose(each));
    placed.set(id, each);
    drawEmpty();
    wall.append(element);
    draw(each);
    return each;
  }

  function remove(each: Placed): void {
    placed.delete(each.id);
    drawEmpty();
    if (chosen === each) choose(null);
    each.element.inert = true;
    each.element.dataset.gone = '';
    setTimeout(() => each.element.remove(), motionReduced() ? 0 : 300);
  }

  function draw(each: Placed): void {
    const { tile, element, words, field } = each;
    element.style.setProperty('--tint', swatch(tile.color));
    const title = tile.text === '' ? t('tile.unwritten') : tile.text;
    element.setAttribute('aria-label', title);
    element.setAttribute('data-info-title', title);
    element.setAttribute('data-info', t('info.tile'));
    if (words.textContent !== tile.text) {
      words.textContent = tile.text;
      fit(each);
    }
    if (field && field !== document.activeElement) field.value = tile.text;
    const order = [...placed.values()].sort((a, b) => Number(a.held) - Number(b.held) || a.tile.at - b.tile.at);
    for (const [index, other] of order.entries()) other.element.style.zIndex = String(index + 1);
    if (chosen === each) bar.show(tile.color, tile.y > 0.55);
    move();
  }

  // The largest size at which all the words are on the tile.
  function fit({ element, words }: Placed): void {
    for (const size of SIZES) {
      element.dataset.size = size;
      if (words.scrollHeight <= words.clientHeight) return;
    }
  }
  new ResizeObserver(() => { for (const each of placed.values()) fit(each); }).observe(wall);

  // Lights a tile in the color of the screen that changed it, and says which screen that was when it is not this one.
  function tell(each: Placed): void {
    const { tile, element, flag } = each;
    const maker = screens.by(tile.by);
    if (!maker) return;
    const name = tile.agent ? t('flag.agent', { screen: maker.title }) : maker.title;
    element.style.setProperty('--by', swatch(maker.color));
    element.dataset.glows = '';
    clearTimeout(each.dimming);
    each.dimming = setTimeout(() => { delete element.dataset.glows; }, GLOWS_MS);
    const elsewhere = !maker.mine || tile.agent;
    flag.textContent = elsewhere ? name : '';
    const said = t(DID[tile.did], { screen: name, tile: tile.text === '' ? t('tile.blank') : t('tile.quoted', { words: inShort(tile.text) }) });
    if (elsewhere && news.textContent !== said) news.textContent = said;
  }

  function change(each: Placed, to: Change): void {
    each.tile = { ...each.tile, ...to, ...maker, at: Date.now() };
    [each.x.to, each.y.to] = [each.tile.x, each.tile.y];
    draw(each);
    tell(each);
    writer.write(each.id, to);
  }

  function choose(each: Placed | null): void {
    if (chosen === each) return;
    if (chosen) delete chosen.element.dataset.chosen;
    chosen = each;
    if (!each) {
      bar.hide();
      return;
    }
    each.element.dataset.chosen = '';
    // The bar follows its tile in the document, so Tab goes from the tile to what can be done to it.
    each.element.after(bar.element);
    bar.show(each.tile.color, each.tile.y > 0.55);
  }

  // A press chooses a tile, a press on the chosen one writes on it, and a press that moves away drags it.
  function grab(each: Placed, down: PointerEvent): void {
    const { element } = each;
    if (each.field || !down.isPrimary || down.button !== 0) return;
    const wasChosen = chosen === each;
    choose(each);
    const from = { x: each.x.at, y: each.y.at };
    const across = Math.max(1, wall.clientWidth - element.offsetWidth - 2 * EDGE);
    const along = Math.max(1, wall.clientHeight - element.offsetHeight - 2 * EDGE);
    const drag = (event: PointerEvent): void => {
      const [right, below] = [event.clientX - down.clientX, event.clientY - down.clientY];
      if (!each.held && Math.hypot(right, below) < A_DRAG_PX) return;
      each.held = true;
      element.dataset.held = '';
      change(each, { x: onWall(from.x + right / across), y: onWall(from.y + below / along) });
    };
    const letGo = (event: PointerEvent): void => {
      element.removeEventListener('pointermove', drag);
      element.removeEventListener('pointerup', letGo);
      element.removeEventListener('pointercancel', letGo);
      if (!each.held) {
        if (wasChosen && event.type === 'pointerup') write(each);
        return;
      }
      each.held = false;
      delete element.dataset.held;
      draw(each);
    };
    element.setPointerCapture(down.pointerId);
    element.addEventListener('pointermove', drag);
    element.addEventListener('pointerup', letGo);
    element.addEventListener('pointercancel', letGo);
  }

  function key(each: Placed, event: KeyboardEvent): void {
    if (each.field || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = STEPS[event.key];
    if (step) {
      const far = event.shiftKey ? A_LEAP : A_STEP;
      change(each, { x: onWall(each.tile.x + step[0] * far), y: onWall(each.tile.y + step[1] * far) });
    } else if (event.key === 'Enter') write(each);
    else if (event.key === 'Delete' || event.key === 'Backspace') void takeDown(each);
    else return;
    event.preventDefault();
  }

  // Writes on a tile in its place, each letter on its way to the other screens as it is typed. A new tile left without
  // a word is taken down again.
  function write(each: Placed, isNew = false): void {
    if (each.field) return;
    const before = each.tile.text;
    const field = h('textarea', { maxlength: String(LONGEST_TEXT), 'aria-label': t('tile.words'), ...says(t('tile.words'), t('info.words')) });
    field.value = before;
    const finish = (): void => {
      if (each.field !== field) return;
      each.field = null;
      const hadFocus = field === document.activeElement;
      field.remove();
      delete each.element.dataset.writing;
      if (hadFocus) each.element.focus({ preventScroll: true });
      if (isNew && each.tile.text.trim() === '') void discard(each);
    };
    field.addEventListener('input', () => change(each, { text: field.value }));
    field.addEventListener('blur', finish);
    field.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Escape' && each.tile.text !== before) change(each, { text: before });
      if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return;
      event.preventDefault();
      finish();
    });
    each.field = field;
    each.element.dataset.writing = '';
    each.element.append(field);
    field.focus({ preventScroll: true });
    field.setSelectionRange(before.length, before.length);
  }

  // A tile with nothing written on it goes unasked.
  async function takeDown(each: Placed): Promise<void> {
    const sure = each.tile.text.trim() === '' || await confirmed(each.tile.text);
    if (sure) await discard(each);
    else each.element.focus({ preventScroll: true });
  }
  async function confirmed(words: string): Promise<boolean> {
    const message = t('take_down.message', { tile: t('tile.quoted', { words: inShort(words) }) });
    const answer = await context.modals.confirm({ title: t('take_down.title'), message, confirmLabel: t('take_down.confirm'), danger: true });
    return answer.ok && answer.value === true;
  }

  async function discard(each: Placed): Promise<void> {
    const gone = await context.store.delete(TILES + each.id);
    if (gone.ok) hear(each.id, null);
    else await context.toasts.show(notKept(context, gone));
  }

  let frame = 0;
  let last = 0;
  function move(): void {
    if (frame !== 0) return;
    last = performance.now();
    frame = requestAnimationFrame(moveOn);
  }
  function moveOn(time: number): void {
    const seconds = Math.min(0.05, Math.max(0, time - last) / 1000);
    const still = motionReduced();
    let moving = false;
    last = time;
    for (const each of placed.values()) {
      for (const spring of [each.x, each.y]) {
        if (still) arrive(spring);
        else if (advance(spring, each.held ? FOLLOWS_A_HAND : FOLLOWS, seconds)) moving = true;
      }
      // A tile leans into the way it goes.
      const tilt = Math.max(-MOST_TILT, Math.min(MOST_TILT, each.x.speed * 4));
      each.element.style.setProperty('--x', each.x.at.toFixed(5));
      each.element.style.setProperty('--y', each.y.at.toFixed(5));
      each.element.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`);
    }
    frame = moving ? requestAnimationFrame(moveOn) : 0;
  }

  return {
    element: wall,
    // What another screen did last, in words.
    news,
    readAll: async (): Promise<void> => {
      await tiles.readAll();
      opened = true;
      drawEmpty();
    },
    add,
  };
}
