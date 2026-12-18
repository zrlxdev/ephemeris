// Types, properties and other names, used as a person would: clicks, typing, Tab, Enter and Escape. What counts is the text of the file.
// In the browser console at /web/index.html?access=ask :  (await import('/dev/property-test.js')).run()
import { steady } from './click-test.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)];
const byText = (s, t, r = document) => all(s, r).find(e => e.textContent.trim().startsWith(t));

export async function run() {
  const stood = await steady(), out = [], { app } = window, { files } = window.mock, garden = 'Projects/Garden redesign.md', plants = 'Projects/Plant list.md';
  const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
  const step = async (name, fn) => { try { await fn(); } catch (e) { out.push(`FAIL ${name} threw ${e.message} after "${out.at(-1)}" ${e.stack.split('\n').slice(1, 4).map(l => l.trim().split('/').pop()).join(' < ')}`); dlg()?.close(); } };
  const dlg = () => all('dialog[open]').at(-1), click = async (el, ms = 60) => { if (!el) throw new Error('missing element'); el.focus?.(); el.click(); await wait(ms); };
  const row = key => all('.prop').find(x => x.dataset.prop === key), box = key => $('.prop-value input', row(key)), text = (p = garden) => files.get(p).content, saved = () => wait(700);
  const fill = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const press = async (el, key) => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await wait(40); };
  const keys = () => all('.props .prop').map(x => x.dataset.prop).join();
  const open = async p => { app.openNote(p); await wait(120); };
  if ($('#side').hidden) { app.panels.set('side', true); app.details.render(); }

  await step('type', async () => {
    await open(garden); check('the panel shows what the note holds', keys() === 'status,tags' && box('status').value === 'planning', keys());
    check('types offered', all('#prop-type option').map(o => o.textContent).join() === 'Note,Project,Person,Resource,Concept,Another type...', all('#prop-type option').map(o => o.textContent));
    set($('#prop-type'), 'project'); await saved(); check('one line for the type, the rest untouched', text().startsWith('---\nstatus: planning\ntags: [home]\ntype: project\n---\n# Garden'), text().slice(0, 90));
    check('its properties are offered empty', keys() === 'status,start,due,people,tags', keys()); check('and are not written', !/start|due|people/.test(text().slice(0, 80)));
  });
  await step('text', async () => {
    const i = box('status'); fill(i, 'doing'); check('nothing is written while typing', app.note.meta.data.status === 'planning'); await press(i, 'Enter'); check('Enter writes and stays', app.note.meta.data.status === 'doing' && document.activeElement === i);
    fill(i, 'other'); await press(i, 'Escape'); await press(i, 'Escape'); check('Escape gives back', i.value === 'doing', i.value);
    fill(i, ''); await press(i, 'ArrowDown'); check('arrows open the choices', !!$('.suggest[role=listbox]:not([hidden])') && i.getAttribute('aria-activedescendant'), i.outerHTML); const said = $('[aria-selected=true]', $('#' + i.getAttribute('aria-controls')))?.textContent;
    await press(i, 'Enter'); check('Enter takes the choice', app.note.meta.data.status === said && box('status') === i, [said, app.note.meta.data.status]); i.blur(); check('the list closes', !$('.suggest[role=listbox]:not([hidden])'));
  });
  await step('date', async () => {
    const i = box('due'); i.focus(); i.value = '0002-03-04'; i.dispatchEvent(new Event('change', { bubbles: true })); check('a year being typed is not written', !app.note.meta.data.due);
    i.value = '2027-03-04'; i.dispatchEvent(new Event('change', { bubbles: true })); await saved(); check('a date', text().includes('\ndue: 2027-03-04\n') && document.activeElement === i);
    i.value = ''; i.dispatchEvent(new Event('change', { bubbles: true })); check('emptied, still held while in the field', app.note.meta.data.due === '2027-03-04'); box('status').focus(); i.dispatchEvent(new Event('blur')); await wait(40); check('gone once left', !app.note.meta.data.due && !!row('due'));
    set(box('start'), '2026-12-20'); await saved();
  });
  await step('list', async () => {
    const i = box('people'); fill(i, 'Sam'); await press(i, 'Enter'); await saved(); check('a person is written as a link', text().includes('people:\n  - "[[Sam]]"\n'), text().slice(0, 160)); check('the field is empty and ready', i.value === '' && document.activeElement === i);
    fill(i, 'Ada'); i.blur(); i.dispatchEvent(new Event('change', { bubbles: true })); await saved(); check('two people', app.note.meta.data.people?.length === 2, app.note.meta.data);
    fill(i, 'sam'); await press(i, 'Enter'); check('nobody twice', app.note.meta.data.people.length === 2, app.note.meta.data.people);
    check('not written yet', all('.token .unwritten', row('people')).length === 2); const before = files.size; await click($('.token button', row('people')), 300); check('a click writes the person', files.size === before + 1 && app.note.name === 'Sam' && app.note.content === '---\ntype: person\n---\n', app.note.content);
    check('its own properties', keys() === 'role,organization,email,phone,aliases', keys()); set(box('email'), 'sam@example.com'); await wait(60); check('an address can be opened', $('.mini', row('email')) && !$('.mini', row('email')).hidden);
    set(box('aliases'), 'Samuel'); await saved(); check('another name', app.index.resolve('samuel') === app.note.path); const entry = byText('.side-body section:not(:first-child) li', 'Garden redesign'); check('the project is listed with the name of its property', entry?.textContent.includes('People'), entry?.textContent);
    await open(garden); await click($('.token .icon', row('people'))); await saved(); check('taken off the list', text().includes('people:\n  - "[[Ada]]"\n') && !text().includes('[[Sam]]'), text().slice(0, 160));
    const tags = box('tags'); fill(tags, '#big plans'); await press(tags, 'Enter'); await saved(); check('a tag, on the same line', text().includes('tags: [home, big-plans]'), text().slice(0, 160)); await click($('.token button', row('tags'))); check('a tag opens the search', dlg()?.matches('.palette')); dlg().close();
  });
  await step('leaving', async () => {
    const i = box('status'), was = i.value; i.focus(); i.value = 'left by a shortcut'; app.openNote(plants); await wait(60); check('what was typed is kept when the note is left', app.index.notes.get(garden).meta.data.status === 'left by a shortcut' && !/status/.test(app.note.content)); await open(garden);
    const m = box('status'); m.focus(); m.click(); await wait(40); const shown = !!$('.suggest[role=listbox]:not([hidden])'); app.show('library'); await wait(40); check('the choices go with the view', shown && !$('.suggest[role=listbox]:not([hidden])')); await open(garden);
    const said = []; addEventListener('error', e => said.push(e.message)); const z = box('status'); z.focus(); z.click(); await wait(40); dispatchEvent(new Event('resize')); await wait(40); check('and with a window that changes size', !$('.suggest[role=listbox]:not([hidden])') && !said.length, said);
    const j = box('status'); j.focus(); j.value = was; await window.ephemeris.flush(); check('and before quitting', text().includes(`status: ${was}`) || text().includes(`status: "${was}"`), text().slice(0, 60)); const l = box('people'); l.focus(); l.value = 'Zoe'; app.show('map'); await wait(60); check('in a list too', app.index.notes.get(garden).meta.data.people.includes('[[Zoe]]')); await open(garden); await click(all('.token .icon', row('people')).at(-1));
  });
  await step('add', async () => {
    const add = byText('.side-body button', 'Add a property'); await click(add); fill($('input', dlg()), 'Web address'); $('input', dlg()).dispatchEvent(new Event('input')); await click($('button.primary', dlg()), 120);
    check('a known name finds its property', !!row('url') && document.activeElement === box('url'), keys()); set(box('url'), 'https://example.com/a'); await saved(); check('an address is quoted', text().includes('\nurl: "https://example.com/a"\n'), text().slice(0, 220));
    await click(add); fill($('input', dlg()), 'Done: yet'); set($('select', dlg()), 'check'); await click($('button.primary', dlg()), 120); check('a name that can be written', !!row('Done yet')); box('Done yet').click(); await saved(); check('yes', text().includes('\nDone yet: true\n')); box('Done yet').click(); await saved(); check('no', text().includes('\nDone yet: false\n'));
    await click(add); fill($('input', dlg()), ' '); await click($('button.primary', dlg())); check('no empty name', !!$('.error', dlg())?.textContent); dlg().close();
    await click($(':scope > .icon', row('Done yet'))); await click(byText('.menu button', 'Rename')); set($('input', dlg()), 'url'); await click($('button.primary', dlg())); check('not a name that is taken', !!$('.error', dlg())?.textContent); set($('input', dlg()), 'ready'); await click($('button.primary', dlg())); await saved(); check('renamed', text().includes('\nready: false\n') && !!row('ready'));
    await click($(':scope > .icon', row('ready'))); await click(byText('.menu button', 'Remove')); await saved(); check('removed', !text().includes('ready') && !row('ready'));
    await click($(':scope > .icon', row('status'))); await click(byText('.menu button', 'Make it a list')); await saved(); check('a list of one', /status:\n {2}- /.test(text()), text().slice(0, 100)); await click($(':scope > .icon', row('status'))); await click(byText('.menu button', 'Make it a single value')); await saved(); check('and back', /status: \S/.test(text()) && row('status').classList.contains('text'));
  });
  await step('other editors', async () => {
    const by = `---\n# by hand\ntype: project\nmap:\n  a: 1\nstatus: open # ask Ada\npeople: [[Ada]]\n---\nBody\n`; files.set(plants, { content: by, mtime: Date.now() + 5000 }); await app.sync?.(); if (app.index.notes.get(plants).content !== by) { app.edit(plants, by); await saved(); }
    await open(plants); check('what is not simple is shown as it is', $('pre', row('map'))?.textContent.includes('a: 1')); check('a lone link in a list', !!$('.token', row('people')), keys());
    set(box('status'), 'closed'); await saved(); check('one line changes', text(plants) === by.replace('open', 'closed'), text(plants)); await click($('.mini', row('map')), 120); check('the way to its lines', app.state.mode === 'write'); app.setMode('read');
  });
  await step('own type', async () => {
    set($('#prop-type'), '+'); await wait(60); check('a new type has a name', dlg()?.textContent.includes('Name of the new type')); await click($('button.primary', dlg())); check('it is asked for', !!$('.error', dlg())?.textContent); set(dlg().querySelector('input'), 'Recipe'); await click($('button.primary', dlg())); await saved();
    check('written as typed', text(plants).includes('\ntype: Recipe\n')); check('and offered from now on', all('#prop-type option').some(o => o.value === 'recipe') && $('#prop-type').value === 'recipe');
    set($('#prop-type'), ''); await saved(); check('a plain note again', !text(plants).includes('type:')); check('the type is gone with its last note', !all('#prop-type option').some(o => o.value === 'recipe'));
  });
  await step('new', async () => {
    app.run('object.new'); await wait(60); const [type, , name, folder] = all('input, select', dlg()); check('the folder of the projects', folder.value === 'Projects', folder.value); set(type, 'person'); check('the folder of the people', folder.value === app.homeOf('person'), folder.value); check('no field for a new type', $('[name=own]', dlg()) ? $('[name=own]', dlg()).closest('.field').hidden : all('.field', dlg())[1].hidden);
    set(name, 'Marie'); set(type, 'project'); set(folder, 'Projects'); await click($('button.primary', dlg()), 400); check('made', text('Projects/Marie.md') === '---\ntype: project\n---\n' && app.state.mode === 'write' && !dlg()); check('with its properties beside it', keys().startsWith('status,start,due,people'), keys());
    app.setMode('read'); app.run('note.properties'); await wait(60); check('the command goes to the type', document.activeElement === $('#prop-type'));
  });
  await step('everywhere', async () => {
    app.openLibrary(); await wait(120); set($('#lib-type'), 'project'); await wait(60); check('library by type', all('.lib-name').length === 2, all('.lib-name').length); set($('#lib-type'), ''); set($('#lib-text'), 'samuel'); await wait(60); check('found by another name', all('.lib-name').length === 1); app.library.only({}); app.library.render();
    app.run('find'); await wait(60); fill($('input', dlg()), 'samuel'); await wait(80); check('search by another name', dlg().textContent.includes('also called Samuel'), dlg().textContent.slice(0, 120)); dlg().close();
    app.show('map'); app.panels.set('side', true); app.details.render(); await wait(300); const t = $('#map-type'); check('the galaxy knows the types', all('option', t).length === 3, all('option', t).map(o => o.textContent)); set(t, 'project'); await wait(300); check('and shows one alone', app.map.nodes ? app.map.nodes.length <= 3 : true); set($('#map-type'), ''); await wait(100);
    app.show('notes'); await open(garden); app.setMode('write'); await wait(80); const area = $('.sheet textarea'); area.focus(); area.setSelectionRange(area.value.length, area.value.length); document.execCommand('insertText', false, '[[Samue'); await wait(80); await press(area, 'Enter'); await saved(); check('a link by another name', text().endsWith('[[Sam|Samuel]]'), text().slice(-40)); app.setMode('read');
    app.panels.set('side', false); await wait(80); const facts = $('.reader .properties'); check('in the page when the panel is closed', facts && getComputedStyle(facts).display !== 'none' && facts.textContent.includes('Project') && !!$('a', facts), facts?.textContent); app.panels.set('side', true); app.details.render(); await wait(80); check('not twice on screen', innerWidth < 981 || getComputedStyle($('.reader .properties')).display === 'none');
  });
  return { passed: out.filter(x => x.startsWith('PASS')).length, failed: out.filter(x => x.startsWith('FAIL')), stood };
}
