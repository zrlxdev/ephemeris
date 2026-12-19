// Search in the vault: words in any order, "a phrase", -words left out, #tags, and fields such as folder:Work or type:project.
// Every note that fits is found and ranked, and the result says where the words are so that they can be marked.
import { typeOf } from './types.js';

// Lower case without accents, so that "resume" finds "Résumé".
export const folded = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// The same, letter by letter, with where each letter came from: used to mark words in the text as it is written.
function foldMap(text) {
  let out = '';
  const from = [];
  for (let i = 0; i < text.length;) {
    const ch = String.fromCodePoint(text.codePointAt(i)), f = folded(ch);
    for (let k = 0; k < f.length; k++) from.push(i);
    out += f;
    i += ch.length;
  }
  from.push(text.length);
  return { text: out, from };
}

// Where the terms are in a text: [[start, end]] in the text as written, sorted and joined.
export function marks(text, terms) {
  if (!terms.length || !text) return [];
  const { text: f, from } = foldMap(text), found = [];
  for (const term of terms) for (let i = f.indexOf(term); i >= 0 && term; i = f.indexOf(term, i + term.length)) found.push([from[i], from[i + term.length]]);
  found.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const m of found) { const last = out.at(-1); if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]); else out.push([...m]); }
  return out;
}

// The words a person may type for a field, in both languages.
const KEYS = { folder: 'folder', in: 'folder', dossier: 'folder', type: 'type', tag: 'tag', 'étiquette': 'tag', status: 'status', statut: 'status', is: 'is', has: 'is', est: 'is', a: 'is' };
const TOKEN = /(-?)(?:([\p{L}_][\p{L}\p{N}_-]*):"([^"]*)"?|"([^"]*)"?|(\S+))/gu;

// { words, phrases, not, tags, notTags, fields: [{ key, value, not }] }. Everything is folded already.
export function parseQuery(input) {
  const q = { words: [], phrases: [], not: [], tags: [], notTags: [], fields: [] };
  for (const m of String(input || '').matchAll(TOKEN)) {
    const minus = m[1] === '-', [, , quotedKey, quotedValue, phrase, word] = m;
    if (quotedKey !== undefined) { q.fields.push(fieldOf(quotedKey, quotedValue, minus)); continue; }
    if (phrase !== undefined) { const f = folded(phrase).trim(); if (f) (minus ? q.not : q.phrases).push(f); continue; }
    if (/^#[^#\s]/.test(word)) { (minus ? q.notTags : q.tags).push(folded(word.slice(1))); continue; }
    const field = /^([\p{L}_][\p{L}\p{N}_-]*):(.+)$/u.exec(word);
    if (field && !/^https?$/i.test(field[1])) { q.fields.push(fieldOf(field[1], field[2], minus)); continue; }
    const f = folded(word);
    if (f && f !== '-') (minus ? q.not : q.words).push(f);
  }
  return q;
}

function fieldOf(key, value, not) {
  const k = folded(key);
  return { key: KEYS[k] || k, value: folded(value).trim(), not };
}

// Whether something was asked at all.
export const asked = q => !!(q.words.length || q.phrases.length || q.not.length || q.tags.length || q.notTags.length || q.fields.length);
// The words to look for and to mark.
export const termsOf = q => [...q.phrases, ...q.words];

// The folded text of each note, made again only when the note changes.
const cache = new Map();
function textOf(note) {
  const kept = cache.get(note.path);
  if (kept && kept.content === note.content) return kept.text;
  const text = folded(note.content);
  cache.set(note.path, { content: note.content, text });
  if (cache.size > 50000) cache.clear();
  return text;
}

const tagsOf = note => [...note.meta.tags].map(folded);
const hasTag = (note, tag) => tagsOf(note).some(x => x === tag || x.startsWith(`${tag}/`));
const valueText = v => (Array.isArray(v) ? v.join(' ') : v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function fits(note, f) {
  const { key, value } = f;
  if (key === 'folder') { const parts = folded(note.folder); return parts === value || parts.startsWith(`${value}/`) || parts.split('/').includes(value); }
  if (key === 'tag') return hasTag(note, value.replace(/^#/, ''));
  if (key === 'type') { const type = typeOf(note.meta.data); return !!type && (folded(type.id) === value || folded(type.name) === value); }
  if (key === 'is') return ['task', 'tasks', 'todo', 'tache', 'taches'].includes(value) ? note.meta.todo > 0 : false;
  const own = Object.keys(note.meta.data).find(k => folded(k) === key);
  if (own === undefined) return false;
  return !value || folded(valueText(note.meta.data[own])).includes(value);
}

function count(text, term, most = 10) {
  let n = 0;
  for (let i = text.indexOf(term); i >= 0 && n < most; i = text.indexOf(term, i + term.length)) n++;
  return n;
}

// How well a note answers, or -1. Higher is better.
export function scoreNote(note, q, now = Date.now()) {
  if (q.tags.some(tag => !hasTag(note, tag)) || q.notTags.some(tag => hasTag(note, tag))) return -1;
  if (q.fields.some(f => fits(note, f) === f.not)) return -1;
  const name = folded(note.name), aliases = note.meta.aliases.map(folded), body = textOf(note), all = `${name}\n${aliases.join('\n')}\n${body}`;
  if (q.not.some(word => all.includes(word))) return -1;
  const terms = termsOf(q);
  if (terms.some(term => !all.includes(term))) return -1;
  const heads = note.meta.headings.map(x => folded(x.text)), tags = tagsOf(note), whole = terms.join(' ');
  let score = 0;
  if (whole && name === whole) score += 100;
  else if (whole && name.startsWith(whole)) score += 40;
  for (const term of terms) {
    if (name.includes(term)) score += name.startsWith(term) ? 30 : 20;
    else if (aliases.some(a => a.includes(term))) score += 15;
    if (heads.some(x => x.includes(term))) score += 8;
    if (tags.some(x => x.includes(term))) score += 6;
    score += count(body, term);
  }
  if (terms.length > 1 && terms.every(term => name.includes(term))) score += 25;
  // A recent note comes first among equals.
  const days = (now - (note.mtime || 0)) / 86400000;
  return score + Math.max(0, 3 * (1 - days / 30));
}

// The line to show under a result: the first one of the text with a term, cut around it, with its marks.
export function snippet(note, terms, width = 140) {
  const lines = note.content.split('\n'), skip = note.meta.top ? note.meta.top.split('\n').length - 1 : 0;
  let line = -1, at = -1;
  for (const term of terms) {
    for (let i = skip; i < lines.length; i++) { const k = folded(lines[i]).indexOf(term); if (k >= 0) { line = i; at = k; break; } }
    if (line >= 0) break;
  }
  if (line < 0) {
    line = lines.findIndex((l, i) => i >= skip && l.trim());
    if (line < 0) return { line: 0, text: '', marks: [] };
    at = 0;
  }
  const row = lines[line], lead = Math.max(0, Math.min(at, row.length) - 40), piece = row.slice(lead, lead + width).trim(), before = lead ? '... ' : '';
  return { line, text: before + piece, marks: marks(piece, terms).map(([a, b]) => [a + before.length, b + before.length]) };
}

// Every note that fits, best first: { total, results: [{ path, name, folder, score, line, text, marks, nameMarks }] }.
export function searchNotes(notes, input, { limit = Infinity, now = Date.now() } = {}) {
  const q = typeof input === 'string' ? parseQuery(input) : input;
  if (!asked(q)) return { total: 0, results: [] };
  const terms = termsOf(q), found = [];
  for (const note of notes) { const score = scoreNote(note, q, now); if (score >= 0) found.push({ note, score }); }
  found.sort((a, b) => b.score - a.score || a.note.name.localeCompare(b.note.name, 'en', { numeric: true }));
  return {
    total: found.length,
    results: found.slice(0, limit).map(({ note, score }) => ({ path: note.path, name: note.name, folder: note.folder, score, ...snippet(note, terms), nameMarks: marks(note.name, terms) })),
  };
}
