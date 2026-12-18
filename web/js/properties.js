// Properties: the lines between two --- at the top of a note, in the part of YAML that people write by hand.
// A text, a date, yes or no, a list. Anything more elaborate is of the kind 'other': shown as it is, never rewritten.

const HEAD = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n|$)/;
const ITEM = /^\s*-(?:\s+(.*))?$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
// A link alone is often written without quotes. For YAML it would be a list in a list; here it is the link.
export const LINK = /^\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/;

const unquote = s => {
  const v = s.trim();
  if (/^"(.*)"$/.test(v)) return v.slice(1, -1).replace(/\\(["\\])/g, '$1');
  return /^'(.*)'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v;
};
export const quoteYaml = s => `"${String(s).replace(/\s+/g, ' ').replace(/(["\\])/g, '\\$1').trim()}"`;

// Without quotes only when every YAML reader gives the same text back: 0612 would lose its zero, yes would become true, 1_000 would become 1000.
function scalar(value) {
  const clean = String(value).replace(/\s+/g, ' ').trim();
  const plain = /^[\p{L}\p{N}][\p{L}\p{N} _./-]*$/u.test(clean) && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(clean) && !/^\d.*_/.test(clean) && (Number.isNaN(Number(clean)) || String(Number(clean)) === clean);
  return plain ? clean : quoteYaml(clean);
}

// What is written after the colon, and the comment behind it. A # stuck to a word, as in "Issue #12", is part of the text.
function split(head) {
  if (/^#(\s|$)/.test(head)) return ['', ` ${head}`];
  const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(\s+#.*)?$/.exec(head) || /^(.*?)(\s+#(?:\s.*)?)?$/.exec(head);
  return [m[1], m[2] || ''];
}

// The pieces of `a, "b, c", [[d]]`, each as it is written.
function pieces(s) {
  const out = [];
  let quote = '', depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === '\\' && quote === '"') i++; else if (c === quote) quote = ''; }
    else if (/["']/.test(c) && !s.slice(from, i).trim()) quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  return [...out, s.slice(from)].map(x => x.trim()).filter(Boolean);
}

const quoted = s => /^["']/.test(s);
// One value and nothing else: no list in a list, no name with its own value, no sign that YAML keeps for itself.
const simple = s => quoted(s) || LINK.test(s) || (!/^[[{|>&*!]/.test(s) && !/:(\s|$)/.test(s));

function shape(row, odd) {
  const [raw, comment] = split(row.head), as = (kind, value) => Object.assign(row, { kind, value, raw, comment });
  for (const item of row.items) item.raw = split(item.raw)[0];
  if (odd || (raw && row.items.length)) return as('other', null);
  if (row.items.length) return row.items.every(x => simple(x.raw)) ? as('list', row.items.map(x => unquote(x.raw)).filter(Boolean)) : as('other', null);
  if (/^\[.*\]$/.test(raw) && !LINK.test(raw)) { const parts = pieces(raw.slice(1, -1)); return parts.every(simple) ? as('list', parts.map(unquote).filter(Boolean)) : as('other', null); }
  if (/^(true|false)$/i.test(raw)) return as('check', raw.toLowerCase() === 'true');
  if (DAY.test(raw)) return as('date', raw);
  return !raw || quoted(raw) || LINK.test(raw) || !/^[[{|>&*!]/.test(raw) ? as('text', unquote(raw)) : as('other', null);
}

// rows: [{ key, kind, value, raw, from, to }], in the order of the file; `from` and `to` are lines of the note.
// data: the same values by name, as texts and lists of texts. What is of the kind 'other' is left out of it.
export function frontmatter(text) {
  const m = HEAD.exec(text);
  if (!m) return { data: {}, rows: [], length: 0, lines: 0 };
  const rows = [], odd = new Set(), data = {};
  let row = null;
  (m[1] || '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line[0] === '#') return;
    const item = ITEM.exec(line);
    if (item || /^\s/.test(line)) {
      if (!row) return;
      row.to = i + 2;
      if (item) row.items.push({ raw: (item[1] || '').trim(), line: i + 1 }); else if (!/^\s*#/.test(line)) odd.add(row);
      return;
    }
    const pair = /^([^\s:#][^:]*):(?:\s+(.*))?$/.exec(line);
    row = pair && { key: pair[1].trim(), head: (pair[2] || '').trim(), items: [], from: i + 1, to: i + 2 };
    if (row && !rows.some(r => r.key === row.key)) rows.push(row);
  });
  for (const r of rows) { shape(r, odd.has(r)); if (r.kind !== 'other') data[r.key] = r.kind === 'check' ? String(r.value) : r.value; }
  return { data, rows, length: m[0].length, lines: m[0].split('\n').length - 1 };
}

// Some lists are written short: `tags: home, garden` or `aliases: Bob`.
export const wordsIn = (key, value) => (Array.isArray(value) ? value : /^tags?$/i.test(key) ? String(value ?? '').split(/[,\s]+/) : [value]).filter(x => typeof x === 'string' && x);

// The lines a property takes once it holds this value. What has not changed in a list keeps its own writing.
function written(lines, row, key, value) {
  if (!Array.isArray(value)) {
    if (typeof value !== 'boolean' && !String(value).trim()) return [];
    return [`${key}: ${typeof value === 'boolean' ? value : scalar(value)}${row && !row.items.length && row.kind !== 'other' ? row.comment : ''}`];
  }
  const left = [...new Set(value.map(v => String(v).replace(/\s+/g, ' ').trim()).filter(Boolean))];
  if (!left.length) return [];
  const keep = raw => { const at = left.indexOf(unquote(raw)); if (at < 0) return false; left.splice(at, 1); return true; };
  if (row?.kind === 'list' && row.items.length) {
    const lead = /^\s*/.exec(lines[row.items.at(-1).line])[0], kept = lines.slice(row.from, row.to).filter((_, i) => { const item = row.items.find(x => x.line === row.from + i); return !item || keep(item.raw); });
    return [...kept.map(l => l.replace(/\r?\n$/, '')), ...left.map(v => `${lead}- ${scalar(v)}`)];
  }
  if (row?.kind === 'list') { const kept = pieces(row.raw.slice(1, -1)).filter(keep); return [`${key}: [${[...kept, ...left.map(scalar)].join(', ')}]${row.comment}`]; }
  return [`${key}:`, ...left.map(v => `  - ${scalar(v)}`)];
}

// Sets one property and leaves every other character of the note alone. An empty value or an empty list removes it.
// `value` is a text, true or false, or a list of texts.
export function setProperty(text, key, value) {
  const fm = frontmatter(text), end = /^---[ \t]*\r\n/.test(text) ? '\r\n' : '\n', row = fm.rows.find(r => r.key === key);
  const lines = text.slice(0, fm.length).split(/(?<=\n)/), next = written(lines, row, key, value).map(l => l + end);
  if (!fm.length) return next.length ? `---${end}${next.join('')}---${end}${text}` : text;
  if (!row && !next.length) return text;
  lines.splice(row ? row.from : lines.length - 1, row ? row.to - row.from : 0, ...next);
  return (lines.slice(1, -1).some(l => l.trim()) ? lines.join('') : '') + text.slice(fm.length);
}

// Gives a property another name, at the same place and with the same value.
export function renameProperty(text, key, name) {
  const fm = frontmatter(text), row = fm.rows.find(r => r.key === key);
  if (!row || fm.rows.some(r => r.key === name)) return text;
  const lines = text.slice(0, fm.length).split(/(?<=\n)/);
  lines[row.from] = name + lines[row.from].slice(key.length);
  return lines.join('') + text.slice(fm.length);
}

// A name that can stand before the colon.
export const cleanKey = s => s.replace(/[:\n\r]|\s#/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-?#&*!|>%@`"'[\]{},]+/, '').trim().slice(0, 60).trim();
