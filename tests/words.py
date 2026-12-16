#!/usr/bin/env python3
"""Every sentence of the interface has its French, and no French is left over. Run by tests/run.sh.

Reads t('...'), t`...` and count(n, '...') in web/js, the data-name of web/index.html, and compares them with web/js/fr.js.
A sentence kept in a table and translated later is only checked one way: its French must match a text of the code."""
import glob
import re
import sys

CALL = re.compile(r'(?<![\w.$])(t|say|count|some)(?=[(`])')
REGEX = re.compile(r'/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n\[])+/[gimsuy]*')
QUOTES = '\'"`'


def literal(s, i):
    """The string that starts at s[i]: (its text with {0} for each hole, the holes, where it ends)."""
    quote, out, holes, i = s[i], [], [], i + 1
    while s[i] != quote:
        if s[i] == '\\':
            out.append({'n': '\n', 't': '\t'}.get(s[i + 1], s[i + 1]))
            i += 2
        elif quote == '`' and s.startswith('${', i):
            end = closing(s, i + 1)
            out.append('{%d}' % len(holes))
            holes.append(s[i + 2:end])
            i = end + 1
        else:
            out.append(s[i])
            i += 1
    return ''.join(out), holes, i + 1


def silent(s, i):
    """Where the comment or the regular expression that starts at s[i] ends, or i when there is none."""
    if s[i] != '/':
        return i
    if s.startswith('//', i):
        return (s.find('\n', i) + len(s) + 1) % (len(s) + 1)
    if s.startswith('/*', i):
        return s.index('*/', i) + 2
    before = s[:i].rstrip()
    if not before or before[-1] in '(,=:?&|![{};>+' or before.endswith(('return', 'typeof')):
        m = REGEX.match(s, i)
        return m.end() if m else i
    return i


def pieces(s):
    """Walks the code: (where, kind, what) for each string ('text') and each other character ('code')."""
    i = 0
    while i < len(s):
        if s[i] in QUOTES:
            found = literal(s, i)
            yield i, 'text', found
            i = found[2]
        elif (after := silent(s, i)) > i:
            i = after
        else:
            yield i, 'code', s[i]
            i += 1


def closing(s, start):
    """The bracket that closes the one at s[start]."""
    depth, i = 0, start
    while True:
        if s[i] in QUOTES:
            i = literal(s, i)[2]
            continue
        after = silent(s, i)
        if after > i:
            i = after
            continue
        depth += (s[i] in '([{') - (s[i] in ')]}')
        if not depth:
            return i
        i += 1


def arguments(s, i):
    """The arguments of the call whose bracket is at s[i]."""
    end = closing(s, i)
    inside, depth, cuts = s[i + 1:end], 0, [-1]
    for at, kind, c in pieces(inside):
        if kind == 'code':
            depth += (c in '([{') - (c in ')]}')
            if c == ',' and not depth:
                cuts.append(at)
    return [inside[a + 1:b] for a, b in zip(cuts, cuts[1:] + [len(inside)])]


def answers(s):
    """The strings an expression may give: those that are compared with something are left out."""
    return [what[0] for at, kind, what in pieces(s) if kind == 'text' and not re.search(r'[!=]==?\s*$', s[:at]) and not re.match(r'\s*[!=]==', s[what[2]:])]


def walk(s):
    """Every string of a piece of code and every key it asks for, holes of the templates included."""
    texts, keys = [], []
    for at, kind, what in pieces(s):
        if kind == 'text':
            texts.append(what[0])
            for hole in what[1]:
                more = walk(hole)
                texts += more[0]
                keys += more[1]
        elif m := CALL.match(s, at):
            words = m[1] in ('t', 'say')
            if s[m.end()] == '`':
                keys += [literal(s, m.end())[0]] if words else []
            else:
                args = arguments(s, m.end())
                keys += answers(args[0]) if words else ['#' + text for text in answers(args[1])] if len(args) > 1 else []
    return texts, keys


def french():
    """The table of fr.js, and the keys written twice."""
    source, table, doubles = open('web/js/fr.js').read(), {}, []
    texts = [(at, what[0]) for at, kind, what in pieces(source) if kind == 'text']
    for (_, key), (_, value) in zip(texts[::2], texts[1::2]):
        if key in table:
            doubles.append(key)
        table[key] = value
    return table, doubles


def main():
    table, doubles = french()
    wanted, texts = {}, set()
    for path in sorted(glob.glob('web/js/*.js')):
        if path.endswith(('/fr.js', '/words.js')):
            continue
        some, keys = walk(open(path).read())
        texts.update(some)
        for key in keys:
            wanted.setdefault(key, path)
    for name in re.findall(r'data-name="([^"]+)"', open('web/index.html').read()):
        wanted.setdefault(name, 'web/index.html')

    holes = lambda text: set(re.findall(r'\{\d\}', text))
    faults = [f'No French for: {key!r} ({path})' for key, path in wanted.items() if key and key not in table]
    faults += [f'Not used any more: {key}' for key in table if key[0] != '=' and key not in wanted and key not in texts]
    faults += [f'Written twice: {key}' for key in doubles]
    # A hole that does not come back would lose a name or a number.
    faults += [f'Holes that differ: {key}' for key, value in table.items() if holes(key) != holes(value)]
    if faults:
        sys.exit('\n'.join(faults))
    print(f'Words: {len(table)} entries in French, none missing and none left over')


if __name__ == '__main__':
    main()
