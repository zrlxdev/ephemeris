// One screen to set everything up: calendars on this Mac, calendars from the browser, public holidays, notes.
import { $, h, toast, dialog, confirm, form } from './ui.js';
import { count, current, t } from './words.js';
import { homeOf } from './orbits.js';
import { baseName, folderOf } from './vault-index.js';
import { time } from './dates.js';

// The steps name the labels in the language of the app. Each service shows them in the language of the account.
const SERVICES = [
  { id: 'google', name: 'Google', open: t('Open Google Calendar'), page: 'https://calendar.google.com/calendar/r/settings',
    other: [t('Use another Google account'), 'https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fcalendar.google.com%2Fcalendar%2Fr%2Fsettings'],
    steps: [t('In the left column, under "Settings for my calendars", pick your calendar.'), t('Open "Integrate calendar" in the same column.'), t('Next to "Secret address in iCal format", click the copy icon.')],
    note: t('Calendars shared with you, such as classes, have no secret address: add the account to this Mac to see them. Use one way per account, or events appear twice.') },
  { id: 'outlook', name: 'Outlook', open: t('Open Outlook'), page: 'https://outlook.live.com/calendar/0/options/calendar/SharedCalendars',
    steps: [t('Sign in if asked. You should land on Settings, Calendar, Shared calendars.'), t('Under "Publish a calendar", pick the calendar, choose "Can view all details", then Publish.'), t('Click the ICS link and copy it.')],
    note: t('A work or school account may not allow publishing. Then add the account to this Mac instead.') },
  { id: 'icloud', name: 'iCloud', open: t('Open iCloud Calendar'), page: 'https://www.icloud.com/calendar',
    steps: [t('In the left column, click the share icon next to your calendar.'), t('Turn on "Public Calendar".'), t('Copy the link.')],
    note: t('Anyone who has this link can read the calendar. To keep it private, use "Calendars on this Mac".') },
  { id: 'other', name: t('Other'), steps: [t('Open your calendar service in the browser.'), t('Look for "iCal", "ICS" or "Subscribe" in its sharing options.'), t('Copy the address.')] },
];

// Google's public holiday calendars, in English and in French. Every address here was checked on 2026-12-15.
const HOLIDAYS = [['DZ', 'dz', 'Algeria'], ['AU', 'australian', 'Australia'], ['BE', 'be', 'Belgium'], ['BR', 'brazilian', 'Brazil'], ['CA', 'canadian', 'Canada'], ['CI', 'ci', 'Côte d’Ivoire'], ['FR', 'french', 'France'], ['DE', 'german', 'Germany'], ['IN', 'indian', 'India'], ['IE', 'irish', 'Ireland'], ['IT', 'italian', 'Italy'], ['JP', 'japanese', 'Japan'], ['LU', 'lu', 'Luxembourg'], ['MX', 'mexican', 'Mexico'], ['MC', 'mc', 'Monaco'], ['MA', 'ma', 'Morocco'], ['NL', 'dutch', 'Netherlands'], ['PT', 'portuguese', 'Portugal'], ['SN', 'sn', 'Senegal'], ['ES', 'spain', 'Spain'], ['CH', 'ch', 'Switzerland'], ['TN', 'tn', 'Tunisia'], ['GB', 'uk', 'United Kingdom'], ['US', 'usa', 'United States']];
const holidayAddress = slug => `https://calendar.google.com/calendar/ical/${current()}.${slug}%23holiday%40group.v.calendar.google.com/public/basic.ics`;

const looksLikeAddress = text => /^(https|webcals?):\/\/\S+$/i.test(text.trim());
const COUNTRIES = HOLIDAYS.map(([code, slug, name]) => [code, slug, t(name)]).sort((a, b) => a[2].localeCompare(b[2], current()));

export function setupDialog(app) {
  if ($('.setup')) return;
  const { cal } = app;
  const button = (text, onclick, cls) => h('button', { type: 'button', class: cls, text, onclick });
  const head = (text, state) => h('div', { class: 'setup-head' }, h('h3', { text }), state && h('small', { text: state }));
  const toggle = c => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !cal.hidden.has(c.id), onchange: e => cal.toggle(c.id, e.target.checked) }), h('i', { class: 'swatch', css: { '--tint': c.color } }), h('span', { text: c.name }));
  const mac = h('section'), links = h('section'), notes = h('section');

  const drawMac = () => {
    const accounts = cal.mac.reduce((m, c) => m.set(c.account, [...(m.get(c.account) || []), c]), new Map());
    if (cal.access === 'granted') {
      mac.replaceChildren(head(t('Calendars on this Mac'), count(cal.mac.length, 'calendar')),
        ...[...accounts].map(([account, list]) => h('fieldset', {}, h('legend', { text: account }), list.map(toggle))),
        h('p', { class: cal.mac.length ? 'hint' : '', text: cal.mac.length ? t('Google, Outlook or Exchange missing? Add the account to this Mac and turn on Calendars for it.') : t('This Mac has no calendar yet. Add an account to see it here.') }),
        button(t('Open Internet Accounts'), () => app.ask('open.settings', { pane: 'accounts' })));
    } else if (cal.access === 'ask') {
      const connect = button(t('Connect calendars on this Mac'), async () => {
        connect.disabled = true;
        try { if ((await cal.connectMac()) === 'ask') toast(t('macOS did not ask. Quit Ephemeris, open it again, then retry.'), 'bad'); } catch (e) { toast(e.message, 'bad'); }
        drawMac();
      }, 'primary');
      mac.replaceChildren(head(t('Calendars on this Mac'), t('Not connected')),
        h('p', { text: t('Shows the iCloud, Google, Outlook and Exchange calendars already added to macOS, and lets you create events. macOS asks for your permission.') }), connect);
    } else {
      mac.replaceChildren(head(t('Calendars on this Mac'), t('Blocked by macOS')),
        h('p', { text: t('Turn on full calendar access for Ephemeris in Privacy & Security, then come back here.') }),
        h('div', { class: 'actions start-row' }, button(t('Open Privacy & Security'), () => app.ask('open.settings', { pane: 'privacy' }), 'primary'),
          button(t('Check again'), async () => { await cal.loadMac(); if (cal.access !== 'granted') toast(t('Access is still off.'), 'bad'); })));
    }
  };

  const drawLinks = () => {
    const { feeds, synced } = cal;
    links.hidden = !feeds.length;
    if (links.hidden) { links.replaceChildren(); return; }
    links.replaceChildren(head(t('Connected by address'), count(feeds.length, 'calendar')), ...feeds.map(f => h('div', { class: 'feed' }, toggle(f),
      h('span', { class: f.state === 'error' ? 'feed-state error' : 'feed-state', text: f.state === 'loading' ? t('Reading') : f.state === 'error' ? f.error : f.host }),
      h('div', { class: 'feed-actions' },
        h('button', { type: 'button', text: t('Rename'), 'aria-label': t`Rename ${f.name}`, onclick: () => form(t('Rename this calendar'), [{ name: 'name', label: t('Name'), value: f.name, required: true, hint: t('Only here. The calendar itself keeps its name.') }], t('Rename'), v => cal.renameFeed(f.id, v.name)) }),
        h('button', { type: 'button', text: t('Remove'), 'aria-label': t`Remove ${f.name}`, onclick: async () => {
          if (await confirm(t`Remove "${f.name}"?`, t('Its events disappear from Ephemeris. The calendar itself is not changed, and notes about its events stay.'), t('Remove'))) await cal.removeFeed(f.id);
        } })))),
    h('div', { class: 'actions start-row' }, h('button', { type: 'button', text: t('Refresh now'), onclick: async e => { e.target.disabled = true; await cal.refreshFeeds(); drawLinks(); } }),
      synced && h('span', { class: 'hint', text: t`Last refresh at ${time(synced)}. Next one within 15 minutes.` })));
  };

  // --- From the browser ---

  const url = h('input', { id: 'feed-url', type: 'url', placeholder: t('https:// or webcal://'), autocomplete: 'off', spellcheck: 'false' });
  const error = h('p', { class: 'error', role: 'alert' }), add = h('button', { type: 'submit', text: t('Connect this address') });
  const guide = h('div'), choices = new Map();
  const status = h('p', { class: 'setup-status', role: 'status' });
  const say = (text, good) => { status.textContent = text; status.classList.toggle('good', !!good); };
  const here = () => url.focus({ preventScroll: true });
  const browse = async page => { if (await app.ask('open.url', { url: page })) { say(t('Waiting for the address. Copy it in the browser, come back, press ⌘V.')); here(); } };
  const pick = service => {
    for (const [s, b] of choices) b.setAttribute('aria-pressed', String(s === service));
    say('');
    error.textContent = '';
    guide.replaceChildren(
      service.page ? h('div', { class: 'actions start-row' }, button(service.open, () => browse(service.page)), service.other && button(service.other[0], () => browse(service.other[1]))) : '',
      h('ol', { class: 'steps' }, service.steps.map(text => h('li', { text })), h('li', { text: t('Come back here and press ⌘V. The calendar connects by itself.') })),
      service.note ? h('p', { class: 'hint', text: service.note }) : '');
  };
  for (const s of SERVICES) choices.set(s, h('button', { type: 'button', text: s.name, onclick: () => pick(s) }));
  const connect = async e => {
    e?.preventDefault();
    if (add.disabled) return;
    error.textContent = '';
    say('');
    const address = url.value.trim();
    if (!address) { error.textContent = t('Paste a calendar address first.'); here(); return; }
    if (!looksLikeAddress(address)) { error.textContent = t('This is not a calendar address. It starts with https:// or webcal://, and you get it with the copy icon.'); here(); return; }
    add.disabled = true;
    add.textContent = t('Connecting');
    say(t('Connecting. A long calendar can take a few seconds.'));
    try {
      const f = await cal.addFeed(address, '');
      url.value = '';
      say(t`Connected: ${f.name}, ${count(f.data.events.length, 'event')}. Copy another address to add one more.`, true);
    } catch (err) {
      say('');
      // Google shows both addresses, one above the other, and the public one does not work for a private calendar.
      error.textContent = /^\w+:\/\/calendar\.google\.com\/.*\/public\//.test(address) ? t('This is the public address, and the calendar is private. In Google, copy the secret address just below it.') : err.message;
    } finally { add.disabled = false; add.textContent = t('Connect this address'); }
  };
  // WebKit turns Paste off when no field has the keyboard, unless the page says it wants it.
  const allow = e => e.preventDefault();
  // A paste anywhere on this screen goes to the address field, so it never gets lost.
  const paste = e => {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1), text = e.clipboardData?.getData('text/plain').trim();
    if (top !== box) return;
    e.preventDefault();
    if (!text) { error.textContent = t('There is no text to paste. Click the copy icon in the browser first.'); return; }
    url.value = text;
    here();
    connect();
  };
  const browser = h('section', {}, head(t('Calendars from your browser')),
    h('div', { class: 'switch', role: 'group', 'aria-label': t('Calendar service') }, [...choices.values()]), guide,
    h('form', { novalidate: true, onsubmit: connect },
      h('div', { class: 'field' }, h('label', { for: 'feed-url', text: t('iCal address') }),
        h('div', { class: 'paste' }, url, button(t('Paste'), () => { here(); app.ask('edit.paste'); }))),
      error, status, h('div', { class: 'actions start-row' }, add),
      h('p', { class: 'hint', text: t('Read only. Treat the address like a password: it stays on this Mac, outside your vault.') })));
  pick(SERVICES[0]);

  // --- Public holidays ---

  const country = h('select', { id: 'holiday-country' }, COUNTRIES.map(([code, slug, name]) => h('option', { value: slug, text: name, selected: code === app.region })));
  const holidayError = h('p', { class: 'error', role: 'alert' });
  const addHolidays = button(t('Add holidays'), async () => {
    holidayError.textContent = '';
    addHolidays.disabled = true;
    try { toast(t`"${(await cal.addFeed(holidayAddress(country.value), '')).name}" is connected.`); } catch (e) { holidayError.textContent = e.message; } finally { addHolidays.disabled = false; }
  });
  const holidays = h('section', {}, head(t('Public holidays')),
    h('div', { class: 'field' }, h('label', { for: 'holiday-country', text: t('Country') }), h('div', { class: 'paste' }, country, addHolidays)), holidayError,
    h('p', { class: 'hint', text: t('From the public holiday calendars of Google. No account needed.') }));

  // --- Notes ---

  const drawNotes = () => {
    const all = [...app.index.notes.keys()], home = homeOf(all.map(p => ({ id: p, name: baseName(p), folder: folderOf(p), written: true })));
    const go = path => { box.close(); app.openNote(path); app.show('notes'); };
    notes.replaceChildren(head(t('Notes'), count(all.length, 'note')),
      h('div', { class: 'setting' }, h('div', {}, h('strong', { text: app.vaultName }), h('span', { text: app.vaultPath })), button(t('Open another vault'), () => { box.close(); app.run('vault.open'); })),
      h('div', { class: 'setting' }, h('div', {}, h('strong', { text: home ? baseName(home) : t('No home note yet') }), h('span', { text: home ? t('Home note, at the centre of the galaxy') : t('It sits at the centre of the galaxy') })),
        home ? button(t('Open it'), () => go(home)) : button(t('Create a home note'), async () => {
          if (await app.createHome()) box.close();
        })),
      h('div', { class: 'setting' }, h('div', {}, h('strong', { text: t('Previous versions') }), h('span', { text: t('Before a note or a board is written over, its text is kept on this Mac: at most every 5 minutes, then one a day, for 90 days.') })), button(t('Show in Finder'), () => app.ask('versions.reveal'))));
  };

  // --- Language ---

  const choice = h('select', { id: 'language', onchange: () => app.setLanguage(choice.value) }, [['auto', t('Same as this Mac')], ['en', 'English'], ['fr', 'Français']].map(([value, text]) => h('option', { value, text, selected: (app.prefs.language || 'auto') === value })));
  const language = h('section', {}, head(t('Language')), h('div', { class: 'field' }, h('label', { for: 'language', text: t('Language of Ephemeris') }), choice),
    h('p', { class: 'hint', text: t('The app starts again in the new language. Your notes are not changed.') }));

  const draw = () => { drawMac(); drawLinks(); };
  const back = () => { if (!box.contains(document.activeElement) || !document.activeElement.matches('select, input')) here(); };
  draw();
  cal.addEventListener('change', draw);
  addEventListener('focus', back);
  const box = dialog(t('Setup'), h('div', { class: 'calendars setup' }, mac, browser, links, holidays, notes, language),
    { wide: true, onclose: () => { cal.removeEventListener('change', draw); removeEventListener('focus', back); removeEventListener('paste', paste, true); removeEventListener('beforepaste', allow, true); } });
  addEventListener('paste', paste, true);
  addEventListener('beforepaste', allow, true);
  // A click leaves the keyboard on the address field, ready for ⌘V. Keyboard users keep their place.
  box.addEventListener('click', e => { if (e.detail && box.isConnected && !e.target.closest('input, select, label, .dialog-head')) here(); });
  drawNotes();
  here();
}
