# Checks web/style.css against the scales written at its top: text sizes, spaces and colours.
import re, sys
text = open('web/style.css').read()
text = re.sub(r'/\*.*?\*/', lambda m: '\n' * m.group().count('\n'), text, flags=re.S)
start, end = text.index(':root {'), text.index('}')
SPACES, bad = {0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 48}, []
def say(at, why): bad.append(f'style.css:{text.count(chr(10), 0, at) + 1}: {why}')
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', text):
    if m.start() <= start < m.end(): continue
    rule, body = m.group(1).strip(), re.sub(r'url\("[^"]*"\)', 'url()', m.group(2))
    for d in body.split(';'):
        name, _, value = d.partition(':')
        name, value = name.strip(), value.strip()
        if name in ('font', 'font-size') and '.dial' not in rule and '.start h1' not in rule and re.search(r'\d(\.\d+)?px', value): say(m.start(2), f'{rule}: text size outside the scale ({value})')
        if re.match(r'(padding|margin|gap|row-gap|column-gap)', name):
            for n in re.findall(r'(-?\d*\.?\d+)px', value):
                if abs(float(n)) not in SPACES: say(m.start(2), f'{rule}: space outside the scale ({name}: {value})')
        if not name.startswith('--') and re.search(r'#[0-9a-fA-F]{3,8}\b', value): say(m.start(2), f'{rule}: colour without a role ({value})')
used, defined = set(re.findall(r'var\((--[\w-]+)', text)), set(re.findall(r'(--[\w-]+)\s*:', text))
for name in sorted(used - defined - {'--tint', '--tone', '--far', '--deep'}): bad.append(f'style.css: {name} is used and never set')
for name in sorted(defined - used - {'--row'}): bad.append(f'style.css: {name} is set and never used')
print('\n'.join(bad) if bad else 'Style: every size, space and colour is on the scales')
sys.exit(bool(bad))
