#!/bin/sh
# Builds Ephemeris.app with the Swift compiler from Apple's Command Line Tools.
#   ./build.sh         release build, for Apple and Intel processors, and the zip to share in build/
#   ./build.sh --dev   test build in build/dev, with the script hook used by tests
set -eu
cd "$(dirname "$0")"
OUT=. ; FLAGS="-O"
if [ "${1:-}" = "--dev" ]; then OUT=build/dev; FLAGS="-Onone -D DEV_TOOLS"; fi
APP="$OUT/Ephemeris.app"
mkdir -p build "$OUT"
if [ ! -f build/Ephemeris.icns ] || [ tools/make-icon.swift -nt build/Ephemeris.icns ]; then
  rm -rf build/Ephemeris.iconset
  swift tools/make-icon.swift build/Ephemeris.iconset
  iconutil -c icns build/Ephemeris.iconset -o build/Ephemeris.icns
fi
if [ "$OUT" = . ]; then ARCHS="arm64 x86_64"; else ARCHS="$(uname -m)"; fi
PARTS=""
for arch in $ARCHS; do
  # shellcheck disable=SC2086
  swiftc $FLAGS -swift-version 5 -target "$arch-apple-macos14.0" native/*.swift -o "build/Ephemeris-$arch"
  PARTS="$PARTS build/Ephemeris-$arch"
done
# shellcheck disable=SC2086
lipo -create $PARTS -output build/Ephemeris
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp build/Ephemeris "$APP/Contents/MacOS/Ephemeris"
cp native/Info.plist "$APP/Contents/Info.plist"
cp -R native/en.lproj native/fr.lproj "$APP/Contents/Resources/"
cp build/Ephemeris.icns "$APP/Contents/Resources/Ephemeris.icns"
cp -R web "$APP/Contents/Resources/web"
codesign --force --sign - "$APP"
if [ "$OUT" = . ]; then
  # Without extended attributes: they belong to this Mac, not to the app.
  VERSION="$(plutil -extract CFBundleShortVersionString raw native/Info.plist)"
  rm -f build/Ephemeris-*.zip
  ditto -c -k --norsrc --noextattr --noacl --keepParent "$APP" "build/Ephemeris-$VERSION.zip"
fi
echo "Built $APP"
