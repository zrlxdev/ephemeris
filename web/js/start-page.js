// The first page, shown while no vault is open.
import { $, h } from './ui.js';
import { dial } from './dial.js';
import { Sky, rotation } from './sky.js';
import { current, t } from './words.js';

export function startPage(app, problem) {
  $('#app').hidden = true;
  const page = $('#start');
  page.hidden = false;
  const back = h('canvas', { class: 'sky', 'aria-hidden': 'true' }), sky = new Sky(back);
  const paint = () => { if (back.isConnected) sky.draw(innerWidth, innerHeight, rotation(2.2, 0.42), Math.max(innerWidth, innerHeight) * 0.85); };
  sky.redraw = paint;
  addEventListener('resize', paint);
  page.replaceChildren(back, h('main', { class: 'start-inner' },
    h('div', { class: 'start-dial', 'aria-hidden': 'true' }, dial(new Date(), [])),
    h('div', { class: 'start-text' },
      h('h1', { text: 'Ephemeris' }),
      h('p', { class: 'lead', text: t('Your notes and your calendar, in one sky.') }),
      problem && h('p', { class: 'error', role: 'alert', text: problem }),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', text: t('Create a vault'), onclick: () => app.pickVault('vault.create') }),
        h('button', { type: 'button', text: t('Open an existing folder'), onclick: () => app.pickVault('vault.open') })),
      h('p', { class: 'hint', text: t('A vault is a folder of Markdown files on this Mac. An Obsidian vault opens as it is, without its plugins.') }),
      h('button', { type: 'button', class: 'link', lang: current() === 'fr' ? 'en' : 'fr', text: app.commands.find(c => c.id === 'language').label, onclick: () => app.run('language') }))));
  paint();
}
