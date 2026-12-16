// The small label that names a control when it is pointed at or reached with the keyboard.
// A control asks for one with data-tip, and data-keys adds its shortcut: h('button', { tip: t('Undo'), keys: '⌘Z' })
import { h } from './ui.js';

const WAIT = 450;
let box = null, on = null, timer = 0, left = 0;

function hide() {
  clearTimeout(timer);
  if (on) left = performance.now();
  on = null;
  box?.remove();
}

function show(el) {
  clearTimeout(timer);
  const text = el.dataset.tip, { keys } = el.dataset;
  if (!text || !el.isConnected) return;
  // A cut name is worth repeating; a whole one is already on screen.
  if (el.dataset.tipWhen === 'cut' && ![el, ...el.querySelectorAll('span')].some(x => x.scrollWidth > x.clientWidth + 1)) return;
  on = el;
  box ??= h('div', { class: 'tip', role: 'tooltip', id: 'tip' });
  box.replaceChildren(...text.split('\n').map(line => h('span', { text: line })), ...(keys ? [h('kbd', { text: keys })] : []));
  // An open dialog covers the page, so the label goes inside it.
  ([...document.querySelectorAll('dialog[open]')].at(-1) || document.body).append(box);
  const r = el.getBoundingClientRect(), under = r.bottom + 6;
  box.style.left = `${Math.max(6, Math.min(r.left + r.width / 2 - box.offsetWidth / 2, innerWidth - box.offsetWidth - 6))}px`;
  box.style.top = `${under + box.offsetHeight > innerHeight - 6 ? Math.max(6, r.top - box.offsetHeight - 6) : under}px`;
}

const asks = e => e.target.closest?.('[data-tip]');
export function startTips() {
  addEventListener('pointerover', e => {
    const el = asks(e);
    if (el === on || e.pointerType === 'touch') return;
    hide();
    // Going from one control to the next shows the next label at once.
    if (el) timer = setTimeout(show, performance.now() - left < 300 ? 0 : WAIT, el);
  });
  addEventListener('focusin', e => { const el = asks(e); hide(); if (el?.matches(':focus-visible')) timer = setTimeout(show, WAIT, el); });
  for (const type of ['pointerdown', 'focusout', 'blur', 'dragstart']) addEventListener(type, hide, true);
  addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('keydown', e => { if (on && e.key === 'Escape') hide(); }, true);
  document.addEventListener('pointerleave', hide);
}
