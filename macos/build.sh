#!/bin/zsh
# Construit Almuraja3a.app (macOS, Apple Silicon) et l'installe dans /Applications.
set -euo pipefail
cd "${0:A:h}"
OUT=build.nosync/Almuraja3a.app
rm -rf build.nosync && mkdir -p $OUT/Contents/{MacOS,Resources}

swiftc -O -parse-as-library -target arm64-apple-macos14 \
  -framework AppKit -framework WebKit Almuraja3aMac.swift -o $OUT/Contents/MacOS/Almuraja3a

# Icône depuis l'icône de l'app iOS
SET=build.nosync/Almuraja3a.iconset; mkdir -p $SET
for s in 16 32 128 256 512; do
  sips -z $s $s ../iconeAPP.png --out $SET/icon_${s}x${s}.png >/dev/null
  sips -z $((s*2)) $((s*2)) ../iconeAPP.png --out $SET/icon_${s}x${s}@2x.png >/dev/null
done
iconutil -c icns $SET -o $OUT/Contents/Resources/Almuraja3a.icns

cat > $OUT/Contents/Info.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Almuraja3a</string>
  <key>CFBundleDisplayName</key><string>Almuraja3a</string>
  <key>CFBundleIdentifier</key><string>com.almuraja3a.mac</string>
  <key>CFBundleExecutable</key><string>Almuraja3a</string>
  <key>CFBundleIconFile</key><string>Almuraja3a</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>$(date +%Y%m%d%H%M)</string>
  <key>CFBundleDevelopmentRegion</key><string>fr</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.education</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>Le micro sert à enregistrer ta récitation.</string>
  <key>NSHumanReadableCopyright</key><string>Almuraja3a</string>
</dict></plist>
PLIST

xattr -cr $OUT
codesign --force --deep -s - $OUT
pkill -x Almuraja3a 2>/dev/null || true
rm -rf /Applications/Almuraja3a.app && cp -R $OUT /Applications/
echo "Installé : /Applications/Almuraja3a.app"
