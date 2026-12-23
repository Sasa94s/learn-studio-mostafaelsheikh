#!/bin/sh
# Rebuilds both Mac apps into ~/Applications after the local web preview has pulled main.
# Call it from the same launchd job that keeps http://localhost:3100 up to date:
#   desktop/scripts/mac-refresh.sh <repo folder> [<last built commit file>]
# It does nothing when neither frontend/ nor desktop/ changed since the last build, and it tries a
# failing commit only once (the next commit on main tries again), so a broken build cannot loop.
# When the apps are installed it checks this commit (npm run check: the unit tests and the
# end-to-end tests of the real app, without a window or sound) and writes the result to last-check
# beside the last built commit. A failed check shows a macOS notification; the new apps stay.
# The web export is built in desktop/.web-build, never in frontend/, so the running preview's
# .next folder is never touched.
set -eu

REPO="${1:-$HOME/workspace/lcms.mostafaelsheikh.com}"
STAMP="${2:-$HOME/Library/Application Support/Learn Studio Build/last-commit}"
APPS="$HOME/Applications"
LOG_PREFIX="[learn-studio-mac]"

cd "$REPO"
HEAD="$(git rev-parse HEAD)"
LAST="$(cat "$STAMP" 2>/dev/null || true)"
FAILED_STAMP="$STAMP.failed"

if [ "$(cat "$FAILED_STAMP" 2>/dev/null || true)" = "$HEAD" ]; then
  echo "$LOG_PREFIX $HEAD failed before; waiting for the next commit"
  exit 0
fi

if [ -n "$LAST" ] && git cat-file -e "$LAST" 2>/dev/null && git diff --quiet "$LAST" "$HEAD" -- frontend desktop; then
  echo "$LOG_PREFIX no app changes since $LAST"
  exit 0
fi

echo "$LOG_PREFIX building $HEAD"
mkdir -p "$(dirname "$STAMP")"
echo "$HEAD" > "$FAILED_STAMP"   # cleared below once the build succeeds
cd "$REPO/desktop"
# Until Google sign-in is set up for the Mac app, Learn Studio is the experimental demo app
# (role switcher, data on this Mac). Set LEARN_STUDIO_DEMO=0 to build the Firebase sign-in app.
export LEARN_STUDIO_DEMO="${LEARN_STUDIO_DEMO:-1}"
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
echo "$HEAD" > "$STAMP"
rm -f "$FAILED_STAMP"

CHECK="$(dirname "$STAMP")/last-check"
CHECK_LOG="$HOME/Library/Logs/learn-studio-check.log"
mkdir -p "$(dirname "$CHECK_LOG")"
echo "$LOG_PREFIX checking $HEAD"
if npm run check > "$CHECK_LOG" 2>&1; then RESULT=passed; else RESULT=failed; fi
echo "$RESULT $HEAD $(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$CHECK"
echo "$LOG_PREFIX check $RESULT for $HEAD (log: $CHECK_LOG)"
if [ "$RESULT" = failed ]; then
  /usr/bin/osascript -e 'display notification "The checks after the last build failed. See ~/Library/Logs/learn-studio-check.log" with title "Learn Studio"' || true
fi
