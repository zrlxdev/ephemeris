// Runs inside the real app (build.sh --dev), started in French on an empty vault. See tests/native.sh
const out = [], wait = ms => new Promise(r => setTimeout(r, ms));
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
const call = (action, args = {}) => window.webkit.messageHandlers.ephemeris.postMessage({ action, args });
const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
const refuses = async (name, action, args, words) => { try { const r = await call(action, args); check(name, false, r); } catch (e) { check(name, String(e.message ?? e).includes(words), String(e.message ?? e)); } };
const scan = () => call('vault.scan', { known: '{}' });
const body = async () => { try {
  const app = window.app, boot = await call('boot');
  check('the app starts in French', boot.language === 'fr' && document.documentElement.lang === 'fr' && $('[data-view=library]').textContent === 'Bibliothèque', [boot.language, document.documentElement.lang]);
  // tests/native.sh starts this app with the settings file of version 1.1, where the last note was shared by every vault.
  check('the last note of version 1.1 is found again', boot.vault.prefs.lastNote === 'Verrou/Contrat.md' && app.state.current === 'Verrou/Contrat.md', [boot.vault.prefs, app.state.current]);
  check('and the view of its boards', JSON.parse(boot.vault.prefs.boardCams || '{}')['a.canvas']?.k === 0.5, boot.vault.prefs.boardCams);
  const menus = await call('dev.menus'), english = menus.filter(m => /\b(Note|File|Show|Hide|Open|Window|Zoom In|Undo|Copy|Setup|Find|Back|Quit)\b(?!r)/.test(m.replace(/^[^>]+> (Nouvelle|Renommer|Déplacer|Placer) .*/, '').replace('Note du jour', '')));
  check('the menus are in French', menus.length > 35 && menus.some(m => m.startsWith('Fichier > Nouvelle note [n]')) && english.length === 0, english.length ? english : menus.slice(0, 6));
  check('each menu key is used once', new Set(menus.map(m => m.split(' [')[1])).size > 15);
  $('dialog[open] .dialog-head button')?.click();

  await app.days.open(new Date(2026, 11, 14)); await wait(900);
  const day = (await scan()).notes.find(n => n.path.endsWith('2026-12-14.md')); check('a day note goes to Journal', day?.path === 'Journal/2026-12-14.md', (await scan()).notes.map(n => n.path));
  check('a board goes to Tableaux', (await app.createBoard('Été à l\'école'), await wait(700), (await scan()).boards.some(b => b.path.normalize('NFC') === 'Tableaux/Été à l\'école.canvas')), (await scan()).boards.map(b => b.path));
  await call('note.create', { path: 'Événements/2026-12-14 Dîner.md', content: '# Dîner\n\n[[2026-12-14]]\n' }); await wait(200);
  const dinner = (await scan()).notes.find(n => n.path.normalize('NFC').startsWith('Événements/')); check('a folder with accents is read back', !!dinner && dinner.content.startsWith('# Dîner'), (await scan()).notes.map(n => n.path));
  const again = await call('note.write', { path: 'Événements/2026-12-14 Dîner.md', content: '# Dîner\n\nDeux.\n', expected: dinner?.mtime }); check('and written again at the same place', !again.conflict && (await scan()).notes.filter(n => n.path.normalize('NFC').startsWith('Événements/')).length === 1, again);

  await refuses('messages of the Mac side are in French', 'note.create', { path: 'Journal/2026-12-14.md', content: 'x' }, 'existe déjà');
  await refuses('with their values', 'shell', {}, 'Action inconnue : shell');

  // A folder that refuses to be written to. tests/native.sh makes it read only.
  app.refresh(); await wait(400);
  app.setProperty('Verrou/Contrat.md', 'status', 'En cours'); await wait(1400); const bar = $('#unsaved');
  check('a refused save is shown', !bar.hidden && bar.textContent.includes('Non enregistré') && bar.textContent.includes('Contrat'), bar.textContent);
  check('quitting is held back', (await window.ephemeris.flush()) === false);
  check('the file is as it was', (await scan()).notes.find(n => n.path === 'Verrou/Contrat.md').content === 'Contrat\n');
  await call('dev.unlock', { path: 'Verrou' }); all('#unsaved button').find(b => b.textContent === 'Enregistrer à nouveau')?.click(); await wait(900);
  check('and saved once the folder accepts', bar.hidden && (await scan()).notes.find(n => n.path === 'Verrou/Contrat.md').content.includes('status: En cours'), bar.textContent);

  await refuses('an unknown language is refused', 'language.set', { language: 'xx' }, 'Langue inconnue');
  await call('language.set', { language: 'en' }); const after = await call('dev.menus');
  check('the menus change at once', after.some(m => m.startsWith('File > New Note [n]')) && (await call('boot')).language === 'en', after.slice(0, 4));
  await call('language.set', { language: 'fr' }); check('and back', (await call('dev.menus')).some(m => m.startsWith('Fichier > Nouvelle note')));
  window.ephemeris.receive('command', 'calendars'); await wait(500); check('setup is in French', $('dialog[open]').textContent.includes('Langue') && $('#language').value === 'fr', $('#language')?.value);
  all('dialog[open]').forEach(d => d.close());
  const id = boot.vault.others[0]?.id; check('the other vault is offered', boot.vault.others.length === 1 && boot.vault.others[0].name === 'Autre', boot.vault.others);
  const left = app.own.lastNote; await app.switchVault(id); await wait(700); check('and opens', $('#vault-name').textContent === 'Autre' && app.index.notes.has('Seule.md') && !app.index.notes.has('Verrou/Contrat.md'), [...app.index.notes.keys()]);
  app.openNote('Seule.md'); await wait(300); const now = (await call('boot')).vault; check('each vault keeps its own last note', now.prefs.lastNote === 'Seule.md' && now.others[0]?.name === 'Coffre', now);
  check('a vault that got a new name keeps its earlier texts', (await call('versions.list', { path: 'Seule.md' })).length === 1, await call('versions.list', { path: 'Seule.md' }));
  await app.switchVault(now.others[0].id); await wait(700); check('the first one comes back as it was', app.own.lastNote === left && left !== 'Seule.md' && app.index.notes.has('Verrou/Contrat.md'), [left, app.own.lastNote]);
  await wait(300);
} catch (e) { out.push(`FAIL stopped: ${e.message ?? e} ${e.stack ?? ''}`); } };
await Promise.race([body(), wait(60000).then(() => out.push('FAIL stopped: no answer after 60 s'))]);
return out.join('\n');
