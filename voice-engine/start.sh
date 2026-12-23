#!/bin/sh
# Runs the local voice engine in this window until Ctrl+C (docs/Voice-Engine.md). It listens on
# 127.0.0.1:8178 only, loads its model at the first line and frees it after each narration.
# It also starts the voice trainer (127.0.0.1:8179, docs/Voice-Creation.md#training) when Applio is
# installed. The trainer runs on its own: closing this window does not end a training.
# When it is already running, in another window or started by the Mac app, it says so and ends well.
set -eu
DIR="${LEARN_STUDIO_VOICE_DIR:-$HOME/Library/Application Support/Learn Studio Voice}"
SERVER="$(find "$DIR/engine" -name audiocpp_server -type f 2>/dev/null | head -1)"
if [ -z "$SERVER" ] || [ ! -f "$DIR/server.json" ]; then
  echo "The voice engine is not installed. Run voice-engine/setup.sh first." >&2
  exit 1
fi
TRAINER="$(cd "$(dirname "$0")" && pwd)/trainer.mjs"
if [ -z "${LEARN_STUDIO_NO_TRAINER:-}" ] && [ -d /Applications/Applio.app ] && command -v node >/dev/null 2>&1; then
  mkdir -p "$HOME/Library/Logs"
  nohup node "$TRAINER" >> "$HOME/Library/Logs/learn-studio-voice-trainer.log" 2>&1 < /dev/null &
fi
cd "$DIR"
PORT="$(sed -n 's/.*"port": *\([0-9][0-9]*\).*/\1/p' server.json | head -1)"
URL="http://127.0.0.1:${PORT:-8178}"
code=0
answer="$(curl -s --noproxy '*' --max-time 5 "$URL/v1/models")" || code=$?
case "$answer" in
  *'"narrator"'*)
    echo "The voice engine is already running at $URL. Nothing to do."
    exit 0
    ;;
esac
if [ "$code" -ne 7 ]; then # 7: nothing listens there
  echo "Another program is using $URL. To see which one: lsof -nP -iTCP:${PORT:-8178} -sTCP:LISTEN" >&2
  exit 1
fi
exec "$SERVER" --config server.json --no-ui
