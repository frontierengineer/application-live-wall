import type { PanelContext, Worker } from '../../../application';
import type { Load } from '../gathering.ts';
import { text } from '../text.ts';
import { h, says } from './dom.ts';

const percent = (value: number): string => `${Math.round(value * 100)}%`;
const gibibytes = (bytes: number): string => `${(bytes / 2 ** 30).toFixed(bytes < 10 * 2 ** 30 ? 1 : 0)} GB`;

interface Card { element: HTMLElement; title: HTMLElement; state: HTMLElement; chart: HTMLElement; processor: HTMLDataElement; memory: HTMLDataElement }

// A tile for each worker, with the processor and memory in use on it as it works.
export function createWorkers(context: PanelContext) {
  const t = (token: string, values?: Record<string, string | number>): string => text(context, token, values);
  const list = h('ul');
  const element = h('section', { class: 'workers', 'aria-label': t('workers.label') }, h('h2', {}, t('workers.label')), list);
  const cards = new Map<string, Card>();
  let workers: readonly Worker[] = [];
  let loads: readonly Load[] = [];

  const cardFor = (id: string): Card => {
    const there = cards.get(id);
    if (there) return there;
    const title = h('h3');
    const state = h('p', { class: 'state' });
    const processor = h('data', { value: '' });
    const memory = h('data', { value: '' });
    const chart = h('frontier-sparkline', {}, processor, memory);
    const card: Card = { title, state, chart, processor, memory, element: h('li', {}, h('frontier-card', {}, h('header', {}, title), chart, state)) };
    cards.set(id, card);
    return card;
  };

  const draw = (): void => {
    for (const [id, card] of cards) {
      if (workers.some((worker) => worker.id === id)) continue;
      card.element.remove();
      cards.delete(id);
    }
    for (const worker of workers) {
      const card = cardFor(worker.id);
      const load = worker.isConnected() ? loads.find((each) => each.workerId === worker.id) : undefined;
      card.title.textContent = worker.title();
      card.element.dataset.connected = String(worker.isConnected());
      card.chart.hidden = !load;
      card.state.textContent = load ? '' : t(worker.isConnected() ? 'workers.measuring' : 'workers.offline');
      for (const [name, value] of Object.entries(says(worker.title(), load ? t('info.worker', { memory: gibibytes(load.memoryBytes) }) : t('info.worker_quiet')))) card.element.setAttribute(name, String(value));
      if (load) {
        const now = { processor: percent(load.processor.at(-1)!), memory: percent(load.memory.at(-1)!) };
        card.processor.value = load.processor.map((value) => value.toFixed(3)).join(' ');
        card.memory.value = load.memory.map((value) => value.toFixed(3)).join(' ');
        card.processor.textContent = t('workers.processor', { percent: now.processor });
        card.memory.textContent = t('workers.memory', { percent: now.memory });
        card.chart.setAttribute('label', t('workers.chart', { worker: worker.title(), ...now }));
      }
      if (!card.element.isConnected) list.append(card.element);
    }
    element.hidden = workers.length === 0;
  };

  const readWorkers = async (): Promise<void> => {
    const listed = await context.workers.list();
    if (!listed.ok) return;
    workers = listed.value;
    draw();
  };
  context.workers.onChanged(() => { void readWorkers(); });
  void readWorkers();
  draw();

  return { element, show(now: readonly Load[]): void { loads = now; draw(); } };
}
