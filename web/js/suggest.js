// A list of suggestions under a text field: arrows to choose, Enter to take, Escape to close. Any other text stays possible.
import { h } from './ui.js';
import { fuzzy } from './vault-index.js';
import { t } from './words.js';

// What makes the list go: the page moves under it, or something else is used.
const AWAY = ['scroll', 'resize', 'pointerdown', 'focusin'];
let count = 0;

// source() gives texts, or { value, label, detail }. take(value) is called with the one that was chosen.
// Returns what closes the list.
export function suggest(input, source, take = value => { input.value = value; }) {
  const id = `suggest-${++count}`;
  let list = null, found = [], at = -1;
  const close = () => {
    if (!list) return;
    list.remove();
    list = null;
    at = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    for (const type of AWAY) removeEventListener(type, away, true);
  };
  const away = e => { if (e.target !== input && !(e.target instanceof Node && list?.contains(e.target))) close(); };
  const mark = i => {
    at = i;
    [...list.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    list.children[i].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', list.children[i].id);
  };
  const pick = i => { const { value } = found[i]; close(); take(value); };
  // A click shows every choice, what is typed narrows them.
  const open = all => {
    close();
    const typed = input.value.trim(), rows = source().map(x => (typeof x === 'string' ? { value: x, label: x } : x));
    found = (all || !typed ? rows : rows.map(x => ({ x, s: fuzzy(typed, x.label) })).filter(r => r.s >= 0).sort((a, b) => a.s - b.s).map(r => r.x)).filter(x => x.label.toLowerCase() !== typed.toLowerCase()).slice(0, 8);
    if (!found.length) return;
    list = h('ul', { class: 'suggest', role: 'listbox', id, 'aria-label': t('Suggestions') }, found.map((x, i) => h('li', { role: 'option', id: `${id}-${i}`, 'aria-selected': 'false', onmousedown: e => { e.preventDefault(); pick(i); } }, h('span', { text: x.label }), x.detail && h('small', { text: x.detail }))));
    (input.closest('dialog') || document.body).append(list);
    const r = input.getBoundingClientRect();
    list.style.width = `${Math.max(180, r.width)}px`;
    list.style.left = `${Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8))}px`;
    list.style.top = `${r.bottom + list.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - list.offsetHeight - 4) : r.bottom + 4}px`;
    input.setAttribute('aria-expanded', 'true');
    for (const type of AWAY) addEventListener(type, away, true);
  };
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id })) input.setAttribute(k, v);
  input.addEventListener('input', () => open(false));
  input.addEventListener('click', () => { if (!list) open(true); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && !list) open(true);
    if (!list) return;
    if (step) mark(at < 0 ? (step > 0 ? 0 : found.length - 1) : (at + step + found.length) % found.length);
    else if (e.key === 'Enter' && at >= 0) pick(at);
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  return close;
}
