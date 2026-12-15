import type { PanelContext, Surface } from '../../../application';
import { text } from '../text.ts';
import { COLORS, type Color } from '../tiles.ts';
import { swatch } from './bar.ts';
import { h, says } from './dom.ts';

export interface Maker { title: string; color: Color; mine: boolean }

// Each screen's color, the same on every screen: they are counted in the order of their ids, and the first eight differ.
export const colorsOf = (surfaceIds: readonly string[]): Map<string, Color> => new Map([...surfaceIds].sort().map((id, index) => [id, COLORS[index % COLORS.length]!]));

export interface Screens {
  // The names of the screens showing the wall, and a line that says what to do with it.
  list: HTMLElement;
  hint: HTMLElement;
  by(surfaceId: string): Maker | null;
  showing(surfaceIds: readonly string[]): void;
  // Whether this screen can be touched, pointed at or typed on; a display on a wall can not, and only shows.
  canAct(): boolean;
}

export function createScreens(context: PanelContext, changed: () => void): Screens {
  const t = (token: string, values?: Record<string, string | number>): string => text(context, token, values);
  const me = context.currentSurface;
  const list = h('ul', { class: 'screens', 'aria-label': t('screens.label') });
  const hint = h('p', { class: 'hint' });
  let surfaces = new Map<string, Surface>([[me.id, me]]);
  let colors = colorsOf([me.id]);
  let here: readonly string[] = [me.id];
  let acts = true;
  // A screen nobody has named yet answers its id for a title.
  const titleOf = (surface: Surface): string => (surface.title() === surface.id ? t(`screens.unnamed_${surface.type}`) : surface.title());

  const draw = (): void => {
    const others = here.filter((id) => id !== me.id && surfaces.has(id));
    const shown = [me.id, ...others];
    for (const item of [...list.children] as HTMLElement[]) if (!shown.includes(item.dataset.screen!)) item.remove();
    for (const id of shown) {
      const title = titleOf(surfaces.get(id)!);
      const name = id === me.id ? t('screens.this') : title;
      let item = [...list.children].find((each) => (each as HTMLElement).dataset.screen === id) as HTMLElement | undefined;
      if (!item) {
        item = h('li', { 'data-screen': id }, h('span', { class: 'name' }));
        list.append(item);
      }
      item.style.setProperty('--by', swatch(colors.get(id)!));
      item.firstElementChild!.textContent = name;
      for (const [attribute, value] of Object.entries(says(title, t(id === me.id ? 'info.this_screen' : 'info.screen')))) item.setAttribute(attribute, String(value));
    }
    const said = others.length === 0 ? t('hint.alone') : others.length === 1 ? t('hint.one') : t('hint.many', { count: others.length });
    if (hint.textContent !== said) hint.textContent = said;
  };

  const readSurfaces = async (): Promise<void> => {
    // The list does not say what inputs a screen has; asking for the one screen does.
    const [listed, mine] = await Promise.all([context.surfaces.list(), context.surfaces.get(me.id).then((got) => (got.ok ? got.value.inputs().length > 0 : acts))]);
    acts = mine;
    if (!listed.ok) return changed();
    surfaces = new Map([[me.id, me], ...listed.value.map((surface) => [surface.id, surface] as const)]);
    colors = colorsOf([...surfaces.keys()]);
    draw();
    changed();
  };
  context.surfaces.onChanged(() => { void readSurfaces(); });
  void readSurfaces();
  draw();

  return {
    list,
    hint,
    by(surfaceId) {
      const surface = surfaces.get(surfaceId);
      return surface ? { title: titleOf(surface), color: colors.get(surfaceId)!, mine: surfaceId === me.id } : null;
    },
    showing(surfaceIds) {
      here = surfaceIds;
      draw();
    },
    canAct: () => acts,
  };
}
