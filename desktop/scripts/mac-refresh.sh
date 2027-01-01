#!/bin/sh
# Rebuilds both Mac apps into ~/Applications after the local web preview has pulled main.
# Call it from the same launchd job that keeps http://localhost:3100 up to date:
#   desktop/scripts/mac-refresh.sh <repo folder> [<last built commit file>]
# It does nothing when neither frontend/ nor desktop/ changed since the last build, and it tries a
# failing commit only once (the next commit on main tries again), so a broken build cannot loop.
# When the apps are installed it checks this commit (npm run check: the unit tests and the
# end-to-end tests of the real app, without a window or sound) and writes the result to last-check
# beside the last built commit. A failed check shows a macOS notification; the new apps stay.
# Tests that already passed on this code are not run again (scripts/e2e.js). When main has moved on
# during the build, the check is left to the newer commit, so merges in a row are checked once.
# Only one run works at a time. The lock belongs to this process and counts while it lives, so a long
# check is never taken for a dead one, whatever the job that calls this script thinks. A run that
# finds another one leaves at once, and the running one goes on to the newer commit when it is done.
# The web export is built in desktop/.web-build, never in frontend/, so the running preview's
# .next folder is never touched.
set -eu

REPO="${1:-$HOME/workspace/lcms.mostafaelsheikh.com}"
STAMP="${2:-$HOME/Library/Application Support/Learn Studio Build/last-commit}"
APPS="$HOME/Applications"
LOG_PREFIX="[learn-studio-mac]"
SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
LOCK="$(dirname "$STAMP")/mac-refresh.lock"

STATUS=0
HOLDER="$(node "$SCRIPTS/lock.js" take "$LOCK" $$)" || STATUS=$?
if [ "$STATUS" = 3 ]; then
  echo "$LOG_PREFIX already running ($HOLDER); leaving the work to it"
  exit 0
fi
[ "$STATUS" = 0 ] || exit "$STATUS"
unlock() { node "$SCRIPTS/lock.js" free "$LOCK" $$; }
trap unlock EXIT
trap 'exit 1' HUP INT TERM

cd "$REPO"
HEAD="$(git rev-parse HEAD)"
LAST="$(cat "$STAMP" 2>/dev/null || true)"
FAILED_STAMP="$STAMP.failed"

CHECK="$(dirname "$STAMP")/last-check"
CHECK_LOG="$HOME/Library/Logs/learn-studio-check.log"

check_apps() {
  NEWEST="$(git ls-remote origin refs/heads/main 2>/dev/null | cut -f1 || true)"
  if [ -n "$NEWEST" ] && [ "$NEWEST" != "$HEAD" ]; then
    echo "skipped $HEAD $(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$CHECK"
    echo "$LOG_PREFIX check of $HEAD left to the newer commit $NEWEST"
    return 0
  fi
  mkdir -p "$(dirname "$CHECK_LOG")"
  echo "$LOG_PREFIX checking $HEAD"
  if (cd "$REPO/desktop" && npm run check) > "$CHECK_LOG" 2>&1; then RESULT=passed; else RESULT=failed; fi
  echo "$RESULT $HEAD $(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$CHECK"
  echo "$LOG_PREFIX check $RESULT for $HEAD (log: $CHECK_LOG)"
  if [ "$RESULT" = failed ]; then
    /usr/bin/osascript -e 'display notification "The checks after the last build failed. See ~/Library/Logs/learn-studio-check.log" with title "Learn Studio"' || true
  fi
}

# The preview may have pulled a newer commit while this one was built and checked.
next_commit() {
  [ "$(git -C "$REPO" rev-parse HEAD)" != "$HEAD" ] || return 0
  echo "$LOG_PREFIX going on to the newer commit"
  trap - EXIT
  unlock
  exec sh "$SCRIPTS/mac-refresh.sh" "$REPO" "$STAMP"
}

if [ "$(cat "$FAILED_STAMP" 2>/dev/null || true)" = "$HEAD" ]; then
  echo "$LOG_PREFIX $HEAD failed before; waiting for the next commit"
  exit 0
fi

if [ -n "$LAST" ] && git cat-file -e "$LAST" 2>/dev/null && git diff --quiet "$LAST" "$HEAD" -- frontend desktop; then
  echo "$LOG_PREFIX no app changes since $LAST"
  # The commit before left its check to this one.
  case "$(cat "$CHECK" 2>/dev/null || true)" in skipped*) check_apps; next_commit ;; esac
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

check_apps
next_commit
