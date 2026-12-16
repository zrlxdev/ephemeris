// Markdown: analysis for the index, highlighting for the editor, HTML for the reader.
// Raw HTML in notes is shown as text, never executed.
import { t as say } from './words.js';
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const TAG = /(^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_][\p{L}\p{N}_/-]*)/gu;
const WIKI = /(!?)\[\[([^[\]|#^\n]*)([#^][^[\]|\n]*)?(\|[^[\]\n]*)?\]\]/g;
const MD_NOTE = /(^|[^!])\[([^\]\n]*)\]\(([^)\s:]+\.md)(#[^)\s]*)?\)/g;

const unquote = s => {
  const t = s.trim();
  if (/^"(.*)"$/.test(t)) return t.slice(1, -1).replace(/\\(["\\])/g, '$1');
  return /^'(.*)'$/.test(t) ? t.slice(1, -1).replace(/''/g, "'") : t;
};
export const quoteYaml = s => `"${String(s).replace(/\s+/g, ' ').replace(/(["\\])/g, '\\$1').trim()}"`;

export function frontmatter(text) {
  const m = /^---[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { data: {}, length: 0, lines: 0 };
  const data = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && key) { (Array.isArray(data[key]) ? data[key] : (data[key] = [])).push(unquote(item[1])); continue; }
    const pair = /^([^\s:#][^:]*):(?:\s+(.*))?$/.exec(line);
    if (!pair) continue;
    key = pair[1].trim();
    const value = (pair[2] || '').trim();
    data[key] = /^\[.*\]$/.test(value) && !value.startsWith('[[')
      ? value.slice(1, -1).split(',').map(unquote).filter(Boolean) : unquote(value);
  }
  return { data, length: m[0].length, lines: m[0].split('\n').length - 1 };
}

// Sets one property and leaves every other character of the note alone. An empty value removes it.
export function setProperty(text, key, value) {
  const fm = frontmatter(text), end = /^---[ \t]*\r\n/.test(text) ? '\r\n' : '\n', clean = String(value).replace(/\s+/g, ' ').trim();
  const line = `${key}: ${/^[\p{L}\p{N}][\p{L}\p{N} _./-]*$/u.test(clean) && !/^(true|false|null|yes|no)$/i.test(clean) ? clean : quoteYaml(clean)}`;
  if (!fm.length) return clean ? `---${end}${line}${end}---${end}${text}` : text;
  const lines = text.slice(0, fm.length).split(/\r?\n/), close = lines.findLastIndex(l => /^---[ \t]*$/.test(l));
  let at = lines.findIndex((l, i) => i > 0 && i < close && l.startsWith(key) && /^\s*:/.test(l.slice(key.length))), count = 0;
  if (at < 0) at = close; else for (count = 1; at + count < close && /^\s*-\s|^\s+\S/.test(lines[at + count]);) count++;
  lines.splice(at, count, ...(clean ? [line] : []));
  if (lines.filter(l => l.trim()).length === 2) return text.slice(fm.length);
  return lines.join(end) + text.slice(fm.length);
}

// The note with everything that is not prose replaced by spaces: same length, so positions still match.
export function prose(text) {
  const blank = m => m.replace(/[^\n]/g, ' '), fm = frontmatter(text);
  let fence = null;
  const body = text.slice(fm.length).split('\n').map(raw => {
    const f = FENCE.exec(raw);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null; return blank(raw); }
    if (f) { fence = f[1]; return blank(raw); }
    return raw.replace(/(`+)([^`]|[^`].*?[^`])\1(?!`)/g, blank).replace(/!?\[\[[^\]\n]*\]\]/g, blank).replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank).replace(/https?:\/\/\S+/g, blank);
  });
  return blank(text.slice(0, fm.length)) + body.join('\n');
}

// The first words of a note without its markup, for a card or a list.
export function excerpt(text, name = '', size = 180) {
  const rows = text.slice(frontmatter(text).length).slice(0, 4000).split('\n').filter(l => !FENCE.test(l) && !/^\s*\|?[\s:|-]+$/.test(l))
    .map(l => l.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)+/, '').replace(/[*`~|]|==/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (rows[0]?.toLowerCase() === name.trim().toLowerCase()) rows.shift();
  const all = rows.join(' ');
  return all.length > size ? `${all.slice(0, size).replace(/\s+\S*$/, '')}...` : all;
}

const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

export function analyse(text) {
  const fm = frontmatter(text);
  const out = { data: fm.data, links: [], headings: [], tags: new Set(), todo: 0, tasks: [] };
  for (const t of [].concat(fm.data.tags || [], fm.data.tag || [])) {
    for (const one of String(t).split(/[,\s]+/)) if (one) out.tags.add(one.replace(/^#/, ''));
  }
  let pos = fm.length, line = fm.lines, fence = null;
  for (const raw of text.slice(fm.length).split('\n')) {
    const f = FENCE.exec(raw);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
    } else if (f) fence = f[1];
    else {
      const clean = raw.replace(/(`+)([^`]|[^`].*?[^`])\1(?!`)/g, m => ' '.repeat(m.length));
      const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(clean);
      if (h) out.headings.push({ level: h[1].length, text: h[2].replace(/[*_=~`]|\[\[|\]\]/g, ''), line });
      if (/^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+\S/.test(clean)) { out.todo++; out.tasks.push(line); }
      for (const m of clean.matchAll(WIKI)) {
        const start = pos + m.index + m[1].length + 2;
        out.links.push({ target: m[2].trim(), line, start, end: start + m[2].length, embed: !!m[1], wiki: true, text: raw.trim() });
      }
      for (const m of clean.matchAll(MD_NOTE)) {
        const start = pos + m.index + m[1].length + m[2].length + 3;
        out.links.push({ target: decode(m[3]), line, start, end: start + m[3].length, wiki: false, text: raw.trim() });
      }
      for (const m of clean.matchAll(TAG)) out.tags.add(m[2]);
    }
    pos += raw.length + 1;
    line++;
  }
  out.links = out.links.filter(l => l.target);
  return out;
}

// --- Editor highlighting. The output text must match the input exactly. ---

const INLINE = /(`+[^`\n]+`+)|(!?\[\[[^\]\n]*\]\])|(!?\[[^\]\n]*\]\([^)\n]*\))|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(~~[^~\n]+~~)|(==[^=\n]+==)|(https?:\/\/[^\s<>)]+)|((?<![\w*])\*[^*\s][^*\n]*\*|(?<!\w)_[^_\s][^_\n]*_(?!\w))|((?<=^|[\s(])#[\p{L}\p{N}_/-]*[\p{L}_][\p{L}\p{N}_/-]*)/gu;
const KINDS = ['code', 'link', 'link', 'strong', 'strike', 'mark', 'link', 'em', 'tag'];

function highlightInline(s) {
  let out = '', last = 0;
  for (const m of s.matchAll(INLINE)) {
    out += esc(s.slice(last, m.index)) + `<span class="t-${KINDS[m.slice(1).findIndex(x => x !== undefined)]}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}

export function highlight(text) {
  if (text.length > 200000) return esc(text) + '\n';
  const fm = frontmatter(text);
  let fence = null;
  const html = text.split('\n').map((line, i) => {
    if (i < fm.lines) return `<span class="t-meta">${esc(line)}</span>`;
    const f = FENCE.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      return `<span class="t-code">${esc(line)}</span>`;
    }
    if (f) { fence = f[1]; return `<span class="t-code">${esc(line)}</span>`; }
    const h = /^(#{1,6}\s)(.*)$/.exec(line);
    if (h) return `<span class="t-mark-sign">${esc(h[1])}</span><span class="t-head">${esc(h[2])}</span>`;
    const l = /^(\s*(?:[-*+]|\d+[.)])\s(?:\[[ xX]\]\s)?|\s*>\s?)(.*)$/.exec(line);
    if (l) return `<span class="t-mark-sign">${esc(l[1])}</span>${highlightInline(l[2])}`;
    return highlightInline(line);
  });
  return html.join('\n') + '\n';
}

// --- Reader ---

export const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif|heic|bmp|tiff?)$/i;

function inline(src, ctx) {
  const stash = [];
  const keep = html => { stash.push(html); return `\u0000${stash.length - 1}\u0000`; };
  const emphasis = s => s
    .replace(/\*\*\*(?=\S)([\s\S]+?\S)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\p{L}\p{N}_])__(?=\S)([\s\S]*?\S)__(?![\p{L}\p{N}_])/gu, '$1<strong>$2</strong>')
    .replace(/(^|[^*])\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[^\p{L}\p{N}_])_(?=[^\s_])([^_]*?[^\s_])_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
    .replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>');
  const noteLink = (target, section, label) => {
    const path = target ? ctx.resolve(target) : ctx.path;
    return keep(`<a href="#" data-note="${esc(target)}" data-section="${esc((section || '').slice(1))}"${path ? '' : ` class="unwritten" data-tip="${esc(say('Not written yet. Click to create it.'))}"`}>${emphasis(esc(label))}</a>`);
  };
  const image = (target, alt, width) => {
    const url = /^https:\/\//i.test(target) ? target : ctx.asset(target);
    return url
      ? keep(`<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy"${width ? ` width="${width}"` : ''}>`)
      : keep(`<span class="missing">${esc(say`Image not found: ${target}`)}</span>`);
  };

  let s = src.replace(/\u0000/g, '');
  s = s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, t, code) => keep(`<code>${esc(code)}</code>`));
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!|~=<>])/g, (_, c) => keep(esc(c)));
  s = s.replace(WIKI, (_, bang, target, section, alias) => {
    const name = target.trim(), label = alias ? alias.slice(1).trim() : '';
    if (bang && IMAGE.test(name)) return image(name, /^\d+$/.test(label) ? name : label || name, /^\d+$/.test(label) ? label : '');
    return noteLink(name, section, label || (name ? name.split('/').pop() : '') + (section ? `${name ? ' > ' : ''}${section.slice(1)}` : ''));
  });
  s = s.replace(/!\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, alt, url) => image(/^https:/i.test(url) ? url : decode(url), alt, ''));
  s = s.replace(/\[([^\]\n]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (all, label, url) => {
    if (/^(https?:|mailto:)/i.test(url)) return keep(`<a href="${esc(url)}" data-external>${emphasis(esc(label))}</a>`);
    const m = /^([^#:]*?)(#.*)?$/.exec(url);
    if (m && (!m[1] || /\.md$/i.test(m[1]))) return noteLink(decode(m[1]), decode(m[2] || ''), label);
    return all;
  });
  s = s.replace(/<?(https?:\/\/[^\s<>\u0000]+[^\s<>\u0000.,;:!?'")\]])>?/g, (_, url) => keep(`<a href="${esc(url)}" data-external>${esc(url)}</a>`));
  s = esc(s).replace(TAG, (_, before, tag) => `${before}${keep(`<a href="#" class="tag" data-tag="${esc(tag)}">#${esc(tag)}</a>`)}`);
  s = emphasis(s).replace(/ {2,}\n|\n/g, '<br>');
  for (let i = 0; i < 6 && s.includes('\u0000'); i++) s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => stash[+n]);
  return s;
}

const LIST = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)(.*)$/;
const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const indentOf = s => s.replace(/\t/g, '    ').search(/\S|$/);
const cells = s => s.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));

const startsBlock = (line, next) => FENCE.test(line) || /^#{1,6}\s/.test(line) || HR.test(line) || /^\s{0,3}>/.test(line)
  || LIST.test(line) || (line.includes('|') && next !== undefined && next.includes('-') && TABLE_RULE.test(next));

function blocks(lines, ctx) {
  let html = '', i = 0;
  const at = k => lines[k]?.t;
  while (i < lines.length) {
    const line = at(i);
    if (!line.trim()) { i++; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length) {
        const close = FENCE.exec(at(i));
        if (close && close[1][0] === fence[1][0] && close[1].length >= fence[1].length && !close[2].trim()) break;
        body.push(at(i++));
      }
      i++;
      html += `<pre tabindex="0"><code>${esc(body.join('\n'))}</code></pre>`;
      continue;
    }
    const head = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (head) {
      const level = head[1].length;
      html += `<h${Math.min(6, level + 1)} class="h${level}" data-line="${lines[i].n}">${inline(head[2], ctx)}</h${Math.min(6, level + 1)}>`;
      i++;
      continue;
    }
    if (HR.test(line)) { html += '<hr>'; i++; continue; }
    if (/^\s{0,3}>/.test(line)) {
      const inner = [];
      while (i < lines.length && /^\s{0,3}>/.test(at(i))) { inner.push({ t: at(i).replace(/^\s{0,3}>\s?/, ''), n: lines[i].n }); i++; }
      const call = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(inner[0].t);
      html += call
        ? `<div class="callout"><p class="callout-title">${inline(call[2] || call[1][0].toUpperCase() + call[1].slice(1).toLowerCase(), ctx)}</p>${blocks(inner.slice(1), ctx)}</div>`
        : `<blockquote>${blocks(inner, ctx)}</blockquote>`;
      continue;
    }
    if (line.includes('|') && at(i + 1)?.includes('-') && TABLE_RULE.test(at(i + 1))) {
      const align = cells(at(i + 1)).map(c => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
      const row = (t, tag) => cells(t).map((c, k) => `<${tag}${align[k] ? ` class="${align[k]}"` : ''}>${inline(c, ctx)}</${tag}>`).join('');
      html += `<div class="table" tabindex="0"><table><thead><tr>${row(line, 'th')}</tr></thead><tbody>`;
      i += 2;
      while (i < lines.length && at(i).trim() && at(i).includes('|')) html += `<tr>${row(at(i++), 'td')}</tr>`;
      html += '</tbody></table></div>';
      continue;
    }
    const first = LIST.exec(line);
    if (first) {
      const base = indentOf(line), ordered = /\d/.test(first[2]);
      let items = '';
      while (i < lines.length) {
        const m = LIST.exec(at(i));
        if (!m || indentOf(at(i)) > base + 3 || indentOf(at(i)) < base || /\d/.test(m[2]) !== ordered || HR.test(at(i))) break;
        const n = lines[i].n, body = [{ t: m[4], n }];
        i++;
        while (i < lines.length) {
          const t = at(i);
          if (!t.trim()) {
            if (i + 1 < lines.length && at(i + 1).trim() && indentOf(at(i + 1)) > base + 1) { body.push({ t: '', n: lines[i].n }); i++; continue; }
            break;
          }
          if (indentOf(t) <= base + 1 && (LIST.test(t) || startsBlock(t, at(i + 1)))) break;
          if (indentOf(t) <= base + 1 && !body.at(-1).t.trim()) break;
          const cut = Math.min(indentOf(t), base + (indentOf(t) >= base + 4 ? 4 : 2));
          body.push({ t: t.replace(/\t/g, '    ').slice(cut), n: lines[i].n });
          i++;
        }
        const task = /^\[([ xX])\]\s+(.*)$/.exec(body[0].t);
        if (task) body[0].t = task[2];
        const lead = [];
        while (body.length && body[0].t.trim() && (!lead.length || !startsBlock(body[0].t, body[1]?.t))) lead.push(body.shift().t);
        const content = inline(lead.join('\n'), ctx), rest = body.length ? blocks(body, ctx) : '';
        items += task
          ? `<li class="task"><label><input type="checkbox" data-line="${n}"${task[1] === ' ' ? '' : ' checked'}><span>${content}</span></label>${rest}</li>`
          : `<li>${content}${rest}</li>`;
        while (i < lines.length && !at(i).trim() && i + 1 < lines.length && LIST.test(at(i + 1)) && indentOf(at(i + 1)) >= base && indentOf(at(i + 1)) <= base + 3) i++;
      }
      const start = ordered ? parseInt(first[2], 10) : 1;
      html += ordered ? `<ol${start !== 1 ? ` start="${start}"` : ''}>${items}</ol>` : `<ul>${items}</ul>`;
      continue;
    }
    const para = [line];
    i++;
    while (i < lines.length && at(i).trim() && !startsBlock(at(i), at(i + 1))) para.push(at(i++));
    html += `<p>${inline(para.map(p => p.trimStart()).join('\n'), ctx)}</p>`;
  }
  return html;
}

// ctx: { path, resolve(target) -> path or null, asset(name) -> url or null }
export function render(text, ctx) {
  const fm = frontmatter(text);
  const lines = text.slice(fm.length).split(/\r?\n/).map((t, k) => ({ t, n: k + fm.lines }));
  return blocks(lines, ctx);
}

// The tasks left to do in a note: [{ line, text }].
export function openTasks(note) {
  const lines = note.meta.tasks.length ? note.content.split('\n') : [];
  return note.meta.tasks.map(line => ({ line, text: plain(lines[line].replace(/^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+/, '')) }));
}

// A line as it reads, without the signs that style it.
export const plain = s => s.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|~~|==|`)(.+?)\1/g, '$2').replace(/(^|\s)[*_](\S[^*_]*)[*_](?=\s|[.,;:!?]|$)/g, '$1$2').trim();

export function toggleTask(text, line) {
  const lines = text.split('\n');
  if (lines[line] === undefined) return text;
  lines[line] = lines[line].replace(/^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/, (_, lead, c) => `${lead}[${c === ' ' ? 'x' : ' '}]`);
  return lines.join('\n');
}
