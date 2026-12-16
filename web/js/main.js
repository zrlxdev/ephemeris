// Starts the app. The language is set before anything else loads, because many files hold their words from the start.
import { call } from './bridge.js';
import { current, setKeys, setLanguage, t } from './words.js';

let boot = null, problem = null;
try { boot = await call('boot'); } catch (e) { problem = e; }
setLanguage(boot?.language || (navigator.language || '').slice(0, 2));
setKeys(boot?.keys);
document.documentElement.lang = current();
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
for (const el of document.querySelectorAll('[data-name]')) { el.setAttribute('aria-label', t(el.dataset.name)); if (el.dataset.tip) el.dataset.tip = t(el.dataset.name); }

const { start, failed } = await import('./app.js');
if (problem) failed(problem); else start(boot).catch(failed);
