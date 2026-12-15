import type { PanelContext } from '../../../application';
import { followGathering } from '../follow.ts';
import { createBoard } from './board.ts';
import { h, icon, says } from './dom.ts';
import { createScreens } from './screens.ts';
import { css } from './styles.ts';
import { createWorkers } from './workers.ts';

export async function mountWall(context: PanelContext): Promise<void> {
  const t = context.translate;
  const screens = createScreens(context, () => { page.dataset.acts = String(screens.canAct()); });
  const board = createBoard(context, screens);
  const workers = createWorkers(context);
  const page = h('main', { 'data-acts': 'true' },
    h('header', {},
      h('h1', {}, t('title')),
      screens.list,
      h('button', { class: 'add', 'data-variant': 'primary', ...says(t('add'), t('info.add')), click: () => { void board.add(); } }, icon('M5 12h14M12 5v14'), h('span', {}, t('add'))),
      screens.hint,
      board.news),
    board.element,
    workers.element);
  document.head.append(h('style', {}, css));
  document.body.append(page);

  followGathering(context, (news) => {
    screens.showing(news.screens);
    workers.show(news.loads);
  }, () => { void board.readAll(); });
  await board.readAll();
}
