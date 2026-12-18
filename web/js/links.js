// Links made and taken away from the galaxy. Both change the text of a note in the plainest way:
// a new link is a line of its own at the end, and a link taken away leaves its words in place.

// The text with `[[text]]` on a line of its own at the end, after an empty line.
export function addLink(content, text) {
  const body = content.replace(/\s+$/, ''), link = `[[${text}]]`;
  if (!body) return `${link}\n`;
  return `${content.slice(0, body.length)}\n\n${link}\n`;
}

// Where a link found by `analyse` starts and ends, brackets included, and the words it shows.
export function span(content, l) {
  if (l.wiki) {
    const from = l.start - 2 - (l.embed ? 1 : 0), close = content.indexOf(']]', l.end), inside = content.slice(l.start, close), bar = inside.indexOf('|');
    if (close < 0 || content.slice(from, l.start) !== `${l.embed ? '!' : ''}[[`) return null;
    return { from, to: close + 2, words: bar >= 0 ? inside.slice(bar + 1) : inside.replace(/[#^].*$/, '').trim() };
  }
  const open = content.lastIndexOf('](', l.start), first = content.lastIndexOf('[', open), close = content.indexOf(')', l.end);
  if (open < 0 || first < 0 || close < 0 || content.slice(open + 2, l.start) !== '') return null;
  const words = content.slice(first + 1, open);
  return { from: first, to: close + 1, words: words || content.slice(l.start, l.end).split('/').pop().replace(/\.md$/i, '') };
}

// The text without the links listed, each one replaced by the words it showed. links: as found by `analyse`.
export function unlink(content, links) {
  let out = content;
  for (const l of [...links].sort((a, b) => b.start - a.start)) {
    const s = span(out, l);
    if (s) out = out.slice(0, s.from) + s.words + out.slice(s.to);
  }
  return out;
}
