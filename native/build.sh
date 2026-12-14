#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .build
id=${SHAZAM_APP_ID:-vn.devt.music}
case "$id" in *[!A-Za-z0-9.-]*) exit 1;; esac
cat > .build/Info.plist <<PLIST
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleName</key><string>LiveRecorder</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>
PLIST
MACOSX_DEPLOYMENT_TARGET=13.0 xcrun swiftc -parse-as-library native/Identify.swift \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker .build/Info.plist \
  -o .build/identify
codesign --force --sign "${SHAZAM_SIGN_ID:-Apple Development}" --identifier "$id" .build/identify
