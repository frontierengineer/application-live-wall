import { COLORS, type Color } from '../tiles.ts';
import { dot, h, icon, says } from './dom.ts';

export const swatch = (color: Color): string => `var(--frontier-color-swatch-${color})`;

const NAMES: Readonly<Record<Color, string>> = {
  teal: 'color.teal', orange: 'color.orange', violet: 'color.violet', green: 'color.green',
  pink: 'color.pink', blue: 'color.blue', yellow: 'color.yellow', red: 'color.red',
};

export interface Bar { element: HTMLElement; show(color: Color, low: boolean): void; hide(): void }

// What can be done to the tile that was pressed: its color, its words, and taking it down.
export function createBar(t: (token: string) => string, does: { color(color: Color): void; write(): void; takeDown(): void }): Bar {
  const colors = COLORS.map((color) =>
    h('button', { 'aria-label': t(NAMES[color]), 'aria-pressed': 'false', ...says(t(NAMES[color]), t('info.color')), click: () => does.color(color) }, dot(swatch(color))));
  const element = h('div', { class: 'bar', role: 'toolbar', 'aria-label': t('bar.label'), hidden: true },
    ...colors,
    h('hr'),
    h('button', { 'aria-label': t('bar.write'), ...says(t('bar.write'), t('info.write')), click: does.write }, icon('M4 20h4L19 9l-4-4L4 16zM13 7l4 4'), h('span', {}, t('bar.write'))),
    h('button', { 'aria-label': t('bar.take_down'), ...says(t('bar.take_down'), t('info.take_down')), click: does.takeDown }, icon('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'), h('span', {}, t('bar.take_down'))));
  return {
    element,
    // At the top of the wall for a tile that hangs low, so it never covers the tile it is for.
    show(color, low) {
      element.hidden = false;
      element.dataset.at = low ? 'top' : 'bottom';
      for (const [index, button] of colors.entries()) button.setAttribute('aria-pressed', String(COLORS[index] === color));
    },
    hide() { element.hidden = true; },
  };
}
