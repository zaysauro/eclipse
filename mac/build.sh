#!/bin/sh
# Builds dist/Eclipse.app. Needs macOS with the Xcode command line tools, and Node.
set -e
cd "$(dirname "$0")/.."
[ -d node_modules ] || npm ci --no-audit --no-fund
npm run build
A=dist/Eclipse.app
rm -rf "$A" dist/Eclipse.iconset; mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources" dist/Eclipse.iconset
cp mac/Info.plist "$A/Contents/Info.plist"; cp dist/eclipse.html "$A/Contents/Resources/eclipse.html"
for s in 16 32 128 256 512; do
  sips -z $s $s mac/icon.png --out dist/Eclipse.iconset/icon_${s}x${s}.png >/dev/null
  sips -z $((s*2)) $((s*2)) mac/icon.png --out dist/Eclipse.iconset/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns dist/Eclipse.iconset -o "$A/Contents/Resources/Eclipse.icns"; rm -rf dist/Eclipse.iconset
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" mac/main.swift -o "$A/Contents/MacOS/Eclipse"
codesign --force --sign - "$A"
echo "built $A"
