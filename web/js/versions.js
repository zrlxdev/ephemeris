// Earlier versions of a note or a board: when each one was written, what differs from the present text, and a way back.
// The copies are made by the Mac side before it writes over a file (native/Versions.swift).
import { h, dialog, toast } from './ui.js';
import { call } from './bridge.js';
import { changes, folded } from './diff.js';
import { parseBoard } from './board.js';
import { plain } from './markdown.js';
import { baseName, isBoard } from './vault-index.js';
import { count, t } from './words.js';
import { longDay, sameDay, time } from './dates.js';

// A board is compared by its cards, because its file says little to a reader.
const readable = (path, text) => {
  if (!isBoard(path)) return text;
  try {
    const { nodes, edges } = parseBoard(text), name = n => n.type === 'file' ? baseName(n.file) : n.type === 'link' ? n.url : n.type === 'group' ? t`Group: ${n.label || t('Group')}` : plain((n.text || '').split('\n').find(l => l.trim()) || t('Empty card'));
    return [...nodes.map(name).sort((a, b) => a.localeCompare(b)), count(edges.length, 'connection')].join('\n');
  } catch { return text; }
};

const REASONS = { edit: t('Before a change'), conflict: t('Set aside after a conflict'), restore: t('Replaced by an earlier version') };

export async function versionsDialog(app, path) {
  const name = baseName(path), list = h('ul', { class: 'version-list' }), view = h('div', { class: 'version-view', tabindex: '0', role: 'region', 'aria-label': t('What changes') });
  const said = h('p', { class: 'version-say', role: 'status' }), error = h('p', { class: 'error', role: 'alert' });
  const back = h('button', { type: 'button', class: 'primary', text: t('Restore this version'), disabled: true, onclick: () => restore() });
  const body = h('div', { class: 'versions' }, h('p', { class: 'hint', role: 'status', text: t('Reading the earlier versions.') }));
  const box = dialog(t`Previous versions of "${name}"`, body, { wide: true });
  box.classList.add('roomy');
  let picked = null;

  let copies;
  try { copies = await call('versions.list', { path }); } catch (e) { body.replaceChildren(h('p', { class: 'error', role: 'alert', text: t`The earlier versions could not be read: ${e.message}` })); return; }
  if (!box.isConnected) return;
  if (!copies.length) {
    body.replaceChildren(h('p', { text: t('There is no earlier version yet.') }), h('p', { class: 'hint', text: t('Ephemeris keeps one before it writes over a file, at most every 5 minutes while you write. Each is kept for 90 days.') }));
    return;
  }

  const restore = async () => {
    error.textContent = '';
    back.disabled = true;
    try {
      await app.restore(path, picked.text);
      box.close();
      toast(t`The version of ${when(picked.time)} is back. The text it replaced is in the previous versions.`);
    } catch (e) { error.textContent = e.message; back.disabled = false; }
  };
  const when = ms => { const d = new Date(ms); return sameDay(d, new Date()) ? t`today at ${time(d)}` : t`${longDay(d)} at ${time(d)}`; };

  const pick = async (copy, button) => {
    for (const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === button));
    error.textContent = '';
    back.disabled = true;
    try { copy.text ??= await call('versions.read', { path, id: copy.id }); } catch (e) { view.replaceChildren(); said.textContent = ''; error.textContent = e.message; return; }
    if (button.getAttribute('aria-pressed') !== 'true') return;
    picked = copy;
    const now = app.file(path)?.content ?? '', rows = changes(readable(path, now), readable(path, copy.text)), plus = rows.filter(r => r.sign === '+').length, minus = rows.filter(r => r.sign === '-').length;
    back.disabled = now === copy.text;
    said.textContent = now === copy.text ? t('Same as the present text.') : !plus && !minus ? t('Same cards and connections. Their places or colours differ.')
      : t`Restoring brings back ${count(plus, 'line')} and takes away ${count(minus, 'line')}.`;
    const sign = { '+': t('Comes back:'), '-': t('Goes away:') };
    view.replaceChildren(...folded(rows).map(r => (r.skipped ? h('p', { class: 'same', text: t`${r.skipped} lines without a change` })
      : h(r.sign === '+' ? 'ins' : r.sign === '-' ? 'del' : 'p', {}, r.sign !== ' ' && [h('span', { class: 'sr', text: sign[r.sign] }), h('span', { class: 'sign', 'aria-hidden': 'true', text: r.sign === '+' ? '+' : '−' })], h('span', { text: r.text || ' ' })))));
    view.scrollTop = 0;
    view.querySelector('ins, del')?.scrollIntoView({ block: 'center' });
  };

  list.replaceChildren(...copies.map(copy => {
    const d = new Date(copy.time), button = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => pick(copy, button) },
      h('strong', { text: sameDay(d, new Date()) ? t`Today, ${time(d)}` : `${longDay(d)}, ${time(d)}` }), h('small', { text: REASONS[copy.reason] }));
    return h('li', {}, button);
  }));
  list.addEventListener('keydown', e => {
    const all = [...list.querySelectorAll('button')], to = all[all.indexOf(document.activeElement) + ({ ArrowDown: 1, ArrowUp: -1 }[e.key] || NaN)];
    if (to) { e.preventDefault(); to.focus(); to.click(); }
  });
  body.replaceChildren(list, h('div', { class: 'version-page' }, said, view, error, h('div', { class: 'actions' }, back)));
  const first = list.querySelector('button');
  first.focus();
  first.click();
}
