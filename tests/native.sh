#!/bin/sh
# Runs the real app on a throwaway vault and settings folder. Usage: sh tests/native.sh <empty work folder>
set -eu
cd "$(dirname "$0")/.."
WORK="$1"; chmod -R u+w "$WORK/vault-root" 2>/dev/null || true; rm -rf "$WORK/vault-root" "$WORK/config" "$WORK/config-fr"; V="$WORK/vault-root/Test vault"
mkdir -p "$V/Work" "$V/Guide" "$WORK/config" "$WORK/elsewhere"
printf '# Home\n\nSee [[Long]] and [[Plan]]. ![[dot.png]]\n' > "$V/Home.md"
python3 - "$V" <<'PY'
import sys, zlib, struct
v = sys.argv[1]
words = 'A wider sentence with trailing spaces   and **bold**, [[Home]], `code` and averyveryveryverylongwordthatmustbreaksomewhereinthemiddleofthelineeventually. '
open(v + '/Work/Long.md', 'w').write('\n'.join(['# Title', ''] + [words * 3, '- item   ', '\tindented', ''] * 25))
for i in range(30): open(f'{v}/{"Work" if i % 2 else "Guide"}/Plan {i}.md', 'w').write(f'[[Plan {i // 3}]] [[Home]]' if i % 5 else 'alone')
chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
open(v + '/dot.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 2, 2, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress((b'\0' + b'\xff\0\0' * 2) * 2)) + chunk(b'IEND', b''))
PY
ln -s "$WORK/elsewhere" "$V/outside"
# Files a person could drop on a board: a document, a picture, a folder, and a script that a board must not open.
mkdir -p "$V/Boards" "$WORK/finder/Trip"; printf '#!/bin/sh\necho no\n' > "$V/Boards/run.command"; chmod +x "$V/Boards/run.command"
python3 - "$WORK/finder" "$V/dot.png" <<'PY2'
import sys, shutil
out, dot = sys.argv[1:]
shutil.copy(dot, out + '/photo.png')
page = b'BT /F1 48 Tf 72 700 Td (Quote) Tj ET'
parts = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
         b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
         b'<< /Length %d >>\nstream\n' % len(page) + page + b'\nendstream', b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
body, offsets = b'%PDF-1.4\n', []
for i, p in enumerate(parts, 1): offsets.append(len(body)); body += b'%d 0 obj\n' % i + p + b'\nendobj\n'
xref = len(body)
body += b'xref\n0 %d\n0000000000 65535 f \n' % (len(parts) + 1) + b''.join(b'%010d 00000 n \n' % o for o in offsets)
body += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(parts) + 1, xref)
open(out + '/Quote.pdf', 'wb').write(body)
PY2
EPHEMERIS_CONFIG_DIR="$WORK/config" EPHEMERIS_VAULT="$V" EPHEMERIS_FINDER="$WORK/finder" EPHEMERIS_SCRIPT="$PWD/dev/native-test.js" EPHEMERIS_OUT="$WORK/result" build/dev/Ephemeris.app/Contents/MacOS/Ephemeris
cat "$WORK/result.txt"; echo
ls "$WORK/elsewhere" | grep -q . && echo "FAIL a file escaped the vault"
stat -f '%Sp %N' "$WORK/config/config.json"

find "$WORK/config/Versions" -name '*.md' | grep -q . || echo "FAIL the earlier texts are not in the settings folder"
find "$V" -name '*-edit.md' | grep -q . && echo "FAIL an earlier text is inside the vault"

# The same app in French, on a vault with a folder that cannot be written to.
F="$WORK/vault-root/Coffre"; mkdir -p "$F/Verrou" "$WORK/config-fr"
printf 'Contrat\n' > "$F/Verrou/Contrat.md"; chmod 555 "$F/Verrou"
# Settings as version 1.1 left them, and a second vault opened before.
O="$WORK/vault-root/Autre"; mkdir -p "$O"; printf 'Seule ici.\n' > "$O/Seule.md"
python3 - "$F" "$O" "$WORK/config-fr/config.json" <<'PY'
import json, sys
first, other, file = sys.argv[1:]
json.dump({'vaultPath': first, 'feeds': [], 'prefs': {'language': 'fr', 'lastNote': 'Verrou/Contrat.md', 'boardCams': '{"a.canvas":{"x":1,"y":2,"k":0.5}}'},
           'vaults': {other.removeprefix('/private'): {'id': 'AUTRE-COFFRE', 'prefs': {}}}}, open(file, 'w'))
PY
# Its earlier texts, kept when it had another name.
mkdir -p "$WORK/config-fr/Versions/Ancien nom AUTRE-CO/Seule.md"
printf 'Avant.\n' > "$WORK/config-fr/Versions/Ancien nom AUTRE-CO/Seule.md/$(date +%s)000-edit.md"
EPHEMERIS_CONFIG_DIR="$WORK/config-fr" EPHEMERIS_VAULT="$F" EPHEMERIS_SCRIPT="$PWD/dev/native-french-test.js" EPHEMERIS_OUT="$WORK/french" build/dev/Ephemeris.app/Contents/MacOS/Ephemeris
cat "$WORK/french.txt"; echo
