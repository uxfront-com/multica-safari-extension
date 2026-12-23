#!/bin/bash
# Builds the app from dist/, into build/. Its arguments go to xcodebuild.
set -euo pipefail
cd "$(dirname "$0")/.."

xcodebuild -quiet -project "app/Multica Review.xcodeproj" -scheme "Multica Review" \
  -destination "generic/platform=macOS" -configuration Release -derivedDataPath build "$@" build

# Xcode registers the build folder's copy, and Safari would then see the extension twice.
lsregister="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
"$lsregister" -u "$PWD/build/Build/Products/Release/Multica Review.app" || true
