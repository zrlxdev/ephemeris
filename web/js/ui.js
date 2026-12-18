// Small DOM helpers: elements, dialogs, menus, messages.
import { t } from './words.js';

export const $ = (selector, root = document) => root.querySelector(selector);

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else if (k === 'css') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'tip' || k === 'keys') el.dataset[k] = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  // A control that is only an icon shows its name when pointed at.
  if (tag === 'button' && props?.class?.split(' ').includes('icon') && !props.tip && props['aria-label']) el.dataset.tip = props['aria-label'];
  el.append(...kids.flat(3).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}

// Gives a control that is only an icon its name, for the ear and for the eye.
export function name(el, words) { el.setAttribute('aria-label', words); el.dataset.tip = words; }

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, props = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  el.append(...kids.flat().filter(Boolean));
  return el;
}
export const icon = (d, cls) => svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d, class: cls }));
export const ICONS = {
  more: 'M4 10h.01M10 10h.01M16 10h.01', close: 'M5 5l10 10M15 5L5 15', left: 'M12.5 4.5L7 10l5.5 5.5', right: 'M7.5 4.5L13 10l-5.5 5.5', undo: 'M4 8h8.5a4 4 0 0 1 0 8H8M7 4.5L3.5 8 7 11.5', redo: 'M16 8H7.5a4 4 0 0 0 0 8H12M13 4.5L16.5 8 13 11.5',
};

let toastTimer;
// action: { label, run }, a button after the message, such as Undo.
export function toast(message, kind = '', action = null) {
  const el = $('#toast');
  // A message must also be readable above an open dialog.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  if (el.parentNode !== host) host.append(el);
  const hide = () => { el.className = 'toast'; };
  el.replaceChildren(h('span', { text: message }), ...(action ? [h('button', { type: 'button', class: 'mini', text: action.label, onclick: () => { hide(); action.run(); } })] : []));
  el.className = `toast on ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, kind === 'bad' || action ? 8000 : 3500);
}

// The browser reports a closed dialog late. Removing it at once keeps stale copies off the page.
export function removeOnClose(box, then) {
  let gone = false;
  const clean = () => {
    if (gone) return;
    gone = true;
    const message = $('#toast');
    if (box.contains(message)) document.body.append(message);
    box.remove();
    then?.();
  };
  box.close = value => { HTMLDialogElement.prototype.close.call(box, value); clean(); };
  box.addEventListener('close', clean);
}

export function dialog(title, body, { wide = false, onclose } = {}) {
  const heading = `d${Math.random().toString(36).slice(2)}`;
  const box = h('dialog', { class: wide ? 'wide' : '', 'aria-labelledby': heading },
    h('div', { class: 'dialog-head' }, h('h2', { id: heading, text: title }),
      h('button', { class: 'icon', type: 'button', 'aria-label': t('Close'), onclick: () => box.close() }, icon(ICONS.close))),
    body);
  removeOnClose(box, onclose);
  box.addEventListener('mousedown', e => { if (e.target === box) box.close(); });
  document.body.append(box);
  box.showModal();
  return box;
}

// fields: [{ name, label, value, type, options, hint, required }]
export function form(title, fields, submit, action, note) {
  const error = h('p', { class: 'error', role: 'alert' });
  const inputs = {};
  const rows = fields.map(f => {
    const id = `f-${f.name}`;
    const input = f.type === 'select'
      ? h('select', { id, name: f.name }, f.options.map(o => h('option', { value: o.value, text: o.label, selected: o.value === f.value })))
      : h('input', { id, name: f.name, type: f.type || 'text', value: f.type === 'checkbox' ? null : f.value ?? '', checked: f.type === 'checkbox' && f.value, required: f.required, autocomplete: 'off', spellcheck: 'false', placeholder: f.placeholder });
    inputs[f.name] = input;
    if (f.type === 'checkbox') return h('label', { class: 'check', for: id }, input, h('span', { text: f.label }));
    return h('div', { class: `field ${f.half ? 'half' : ''}` }, h('label', { for: id, text: f.label }), input, f.hint && h('p', { class: 'hint', text: f.hint }));
  });
  const ok = h('button', { class: 'primary', type: 'submit', text: submit });
  const box = dialog(title, h('form', {
    novalidate: true,
    onsubmit: async e => {
      e.preventDefault();
      error.textContent = '';
      const values = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.type === 'checkbox' ? el.checked : el.value.trim()]));
      const missing = fields.find(f => f.required && !values[f.name]);
      if (missing) { error.textContent = t`${missing.label} is empty.`; inputs[missing.name].focus(); return; }
      ok.disabled = true;
      try { await action(values); box.close(); } catch (err) { error.textContent = err.message; } finally { ok.disabled = false; }
    },
  }, note && h('p', { class: 'hint', text: note }), h('div', { class: 'fields' }, rows), error,
  h('div', { class: 'actions' }, h('button', { type: 'button', text: t('Cancel'), onclick: () => box.close() }), ok)));
  const first = Object.values(inputs)[0];
  first?.focus();
  if (first?.select) first.select();
  return { box, inputs };
}

export function confirm(title, text, yes) {
  return new Promise(resolve => {
    let answer = false;
    const box = dialog(title, [h('p', { text }), h('div', { class: 'actions' },
      h('button', { type: 'button', text: t('Cancel'), onclick: () => box.close() }),
      h('button', { type: 'button', class: 'primary', text: yes, onclick: () => { answer = true; box.close(); } }))],
    { onclose: () => resolve(answer) });
    box.querySelector('.actions button').focus();
  });
}

// Two fingers on the trackpad. WebKit reports them as gestures, not as a wheel with Control held.
export function pinch(el, zoom) {
  let last = 1;
  el.addEventListener('gesturestart', e => { e.preventDefault(); last = 1; });
  el.addEventListener('gesturechange', e => { e.preventDefault(); if (e.scale > 0) zoom(e.scale / last, e.clientX, e.clientY); last = e.scale || 1; });
  el.addEventListener('gestureend', e => e.preventDefault());
}

// items: [{ label, run, keys, disabled, checked }], '-' for a line between two groups. Empty ones are left out.
// An item with `checked` is one choice of several, marked when it is the present one.
let closeMenu = null;
export function menu(anchor, items) {
  closeMenu?.();
  const back = document.activeElement, rows = items.filter(Boolean).filter((x, i, all) => x !== '-' || (i > 0 && i < all.length - 1 && all[i - 1] !== '-'));
  const el = h('div', { class: 'menu', role: 'menu' }, rows.map(i => (i === '-' ? h('div', { class: 'menu-line', role: 'separator' })
    : h('button', { type: 'button', role: i.checked === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': i.checked === undefined ? null : String(!!i.checked), tabindex: '-1', disabled: i.disabled, onclick: () => { close(true); i.run(); } },
      h('span', { text: i.label }), i.keys && h('kbd', { text: i.keys })))));
  const all = [...el.querySelectorAll('button:not(:disabled)')];
  const close = focusBack => {
    el.remove();
    removeEventListener('mousedown', outside, true);
    removeEventListener('blur', close);
    closeMenu = null;
    if (focusBack === true) back?.focus?.({ preventScroll: true });
  };
  const outside = e => { if (!el.contains(e.target)) close(); };
  el.addEventListener('keydown', e => {
    const i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') all[(i + 1) % all.length].focus();
    else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length].focus();
    else if (e.key === 'Home') all[0].focus();
    else if (e.key === 'End') all.at(-1).focus();
    else if (e.key === 'Escape' || e.key === 'Tab') close(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  document.body.append(el);
  const r = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, top: anchor.y };
  el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 4) : r.bottom + 4}px`;
  addEventListener('mousedown', outside, true);
  addEventListener('blur', close);
  all[0]?.focus();
  closeMenu = close;
}
