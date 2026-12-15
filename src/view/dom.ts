type Child = Node | string;
type Attributes = Record<string, string | boolean | ((event: never) => void)>;

const build = <E extends Element>(element: E, attributes: Attributes, children: Child[]): E => {
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') element.addEventListener(name, value as (event: Event) => void);
    else if (value !== false) element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children);
  return element;
};

// An element of HTML or of the Design System, with its attributes, its event listeners by event name, and what it holds.
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attributes?: Attributes, ...children: Child[]): HTMLElementTagNameMap[K];
export function h(tag: `frontier-${string}`, attributes?: Attributes, ...children: Child[]): HTMLElement;
export function h(tag: string, attributes: Attributes = {}, ...children: Child[]): HTMLElement {
  return build(document.createElement(tag), attributes, children);
}

// What a control does, for the info bar, and its name.
export const says = (title: string, info: string): Attributes => ({ 'data-info-title': title, 'data-info': info });

const svg = (tag: string, attributes: Attributes, ...children: Child[]): SVGElement => build(document.createElementNS('http://www.w3.org/2000/svg', tag) as SVGElement, attributes, children);

// An outline icon on the Design System's 24 by 24 grid, which sizes and strokes it.
export const icon = (path: string): SVGElement => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: path }));
export const dot = (color: string): SVGElement => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: color, stroke: 'none' }, svg('circle', { cx: '12', cy: '12', r: '10' }));
