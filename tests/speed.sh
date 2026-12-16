#!/bin/sh
# Times the real app on a made-up vault. Usage: sh tests/speed.sh <empty work folder> [number of notes]
set -eu
cd "$(dirname "$0")/.."
WORK="$1"; COUNT="${2:-10000}"; V="$WORK/speed-$COUNT"
rm -rf "$V" "$WORK/speed-config"; mkdir -p "$V" "$WORK/speed-config"
python3 - "$V" "$COUNT" <<'PY'
import os, sys
v, many = sys.argv[1], int(sys.argv[2])
places = ['Journal', 'Research', 'Clients', 'Reading', 'Recipes']
for p in places: os.makedirs(f'{v}/{p}')
for i in range(many):
    up = i % 5 + 5 * (i // 5 // 7)
    other = i % 5 + 5 * ((i // 5 * 13) % (many // 5)) if i % 6 else (i * 13) % many
    todo = '' if i % 40 else '- [ ] Check this again\n\n'
    open(f'{v}/{places[i % 5]}/Entry {i}.md', 'w').write(f'# Entry {i}\n\n{todo}About [[Entry {up}]] and [[Entry {other}]].\n\n' + 'Some plain text to read. ' * 40 + '\n')
PY
printf '{"feeds":[],"prefs":{"setupOffered":"1"}}' > "$WORK/speed-config/config.json"
EPHEMERIS_CONFIG_DIR="$WORK/speed-config" EPHEMERIS_VAULT="$V" EPHEMERIS_SCRIPT="$PWD/dev/speed.js" EPHEMERIS_OUT="$WORK/speed" build/dev/Ephemeris.app/Contents/MacOS/Ephemeris
cat "$WORK/speed.txt"; echo
