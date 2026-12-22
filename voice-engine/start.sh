#!/bin/sh
# Runs the local voice engine in this window until Ctrl+C (docs/Voice-Engine.md). It listens on
# 127.0.0.1:8178 only, loads its model at the first line and frees it after each narration.
set -eu
DIR="${LEARN_STUDIO_VOICE_DIR:-$HOME/Library/Application Support/Learn Studio Voice}"
SERVER="$(find "$DIR/engine" -name audiocpp_server -type f 2>/dev/null | head -1)"
if [ -z "$SERVER" ] || [ ! -f "$DIR/server.json" ]; then
  echo "The voice engine is not installed. Run voice-engine/setup.sh first." >&2
  exit 1
fi
cd "$DIR"
exec "$SERVER" --config server.json --no-ui
