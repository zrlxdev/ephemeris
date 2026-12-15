#!/bin/sh
# Core logic tests. No install needed: jsc is part of macOS.
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
for zone in Europe/Paris America/Los_Angeles Asia/Tokyo; do
  printf '%s: ' "$zone"
  TZ=$zone "$JSC" -m tests/core.test.js || exit 1
done
