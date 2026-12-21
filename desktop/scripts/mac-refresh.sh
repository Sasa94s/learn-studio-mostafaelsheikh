#!/bin/sh
# Rebuilds both Mac apps into ~/Applications after the local web preview has pulled main.
# Call it from the same launchd job that keeps http://localhost:3100 up to date:
#   desktop/scripts/mac-refresh.sh <repo folder> [<last built commit file>]
# It does nothing when neither frontend/ nor desktop/ changed since the last build.
set -eu

REPO="${1:-$HOME/workspace/lcms.mostafaelsheikh.com}"
STAMP="${2:-$HOME/Library/Application Support/Learn Studio Build/last-commit}"
APPS="$HOME/Applications"
LOG_PREFIX="[learn-studio-mac]"

cd "$REPO"
HEAD="$(git rev-parse HEAD)"
LAST="$(cat "$STAMP" 2>/dev/null || true)"

if [ -n "$LAST" ] && git cat-file -e "$LAST" 2>/dev/null && git diff --quiet "$LAST" "$HEAD" -- frontend desktop; then
  echo "$LOG_PREFIX no app changes since $LAST"
  exit 0
fi

echo "$LOG_PREFIX building $HEAD"
cd "$REPO/desktop"
npm ci --no-audit --no-fund
if [ "$(uname -m)" = "arm64" ]; then ARCH="--arm64"; ARCH_DIR="mac-arm64"; else ARCH="--x64"; ARCH_DIR="mac"; fi
npm run dist:mac -- --dir "$ARCH"
LEARN_STUDIO_MODE=preview npm run config
LEARN_STUDIO_MODE=preview npx electron-builder --mac --dir "$ARCH" --config electron-builder.config.js

mkdir -p "$APPS"
for pair in "dist/app/$ARCH_DIR/Learn Studio.app" "dist/preview/$ARCH_DIR/Learn Studio Preview.app"; do
  name="$(basename "$pair")"
  rm -rf "$APPS/$name"
  /usr/bin/ditto "$pair" "$APPS/$name"
  echo "$LOG_PREFIX installed $APPS/$name"
done

# Put the bundled app's config back for the next manual build.
npm run config
mkdir -p "$(dirname "$STAMP")"
echo "$HEAD" > "$STAMP"
