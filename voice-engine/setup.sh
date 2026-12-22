#!/bin/sh
# Installs the local voice engine on an Apple Silicon Mac (docs/Voice-Engine.md):
#   voice-engine/setup.sh                    the engine, the Egyptian voice model, draft voices
#   voice-engine/setup.sh --with-word-times  also Whisper, which times every word (934 MB more)
# Then start it with voice-engine/start.sh. Everything goes in one folder and nothing in the repo;
# delete the folder to remove it. Every download is checked against the SHA-256 written here.
set -eu

VERSION="v0.9.9"
# From the release's macOS arm64 Metal package on github.com/0xShug0/audio.cpp.
ENGINE_SHA256="${ENGINE_SHA256:-}"
ENGINE_FILE="audio-$VERSION-bin-macos-arm64-metal.tar.gz"
HF="https://huggingface.co"
DIR="${LEARN_STUDIO_VOICE_DIR:-$HOME/Library/Application Support/Learn Studio Voice}"

WORD_TIMES=0
for arg in "$@"; do
  case "$arg" in
    --with-word-times) WORD_TIMES=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ "$(uname -s)-$(uname -m)" != "Darwin-arm64" ]; then
  echo "This setup is for Macs with Apple Silicon." >&2
  exit 1
fi
if [ -z "$ENGINE_SHA256" ]; then
  echo "The engine's SHA-256 is not set, so its download cannot be checked." >&2
  exit 1
fi

mkdir -p "$DIR/models" "$DIR/voices" "$DIR/engine"

# Room for the files and 2 GB to spare.
NEED_MB=$((1600 + WORD_TIMES * 950 + 2048))
FREE_MB="$(df -m "$DIR" | awk 'NR==2 {print $4}')"
if [ ! -f "$DIR/models/voicetut-tts-q8_0.gguf" ] && [ "$FREE_MB" -lt "$NEED_MB" ]; then
  echo "Not enough free disk space: $FREE_MB MB free, $NEED_MB MB needed." >&2
  exit 1
fi

# fetch <url> <file> <sha256>: downloads once, keeps the file only when its hash is right.
fetch() {
  if [ -f "$2" ] && [ "$(shasum -a 256 "$2" | cut -c1-64)" = "$3" ]; then
    echo "ok       $(basename "$2")"
    return
  fi
  echo "download $(basename "$2")"
  curl -fL --retry 3 -C - -o "$2.part" "$1"
  if [ "$(shasum -a 256 "$2.part" | cut -c1-64)" != "$3" ]; then
    rm -f "$2.part"
    echo "The download of $(basename "$2") does not match its SHA-256; it was not kept." >&2
    exit 1
  fi
  mv "$2.part" "$2"
}

fetch "https://github.com/0xShug0/audio.cpp/releases/download/$VERSION/$ENGINE_FILE" "$DIR/$ENGINE_FILE" "$ENGINE_SHA256"
tar -xzf "$DIR/$ENGINE_FILE" -C "$DIR/engine"
SERVER="$(find "$DIR/engine" -name audiocpp_server -type f | head -1)"
[ -n "$SERVER" ] || { echo "The engine package has no audiocpp_server." >&2; exit 1; }

fetch "$HF/mohammedaly22/VoiceTut-TTS-GGUF/resolve/main/voicetut-tts-q8_0.gguf" "$DIR/models/voicetut-tts-q8_0.gguf" \
  995a1fc8973cf376b490231aa107bd22ab1f5da003e89d11ada48f6d5058f67a

# Draft voices: clips VoiceTut ships as references. Not for published lessons (docs/AI-Media-Plan.md).
VOICES="$HF/mohammedaly22/VoiceTut-TTS/resolve/main/reference_speakers"
fetch "$VOICES/karim.wav" "$DIR/voices/Karim.wav" 087938ddf114f5639031adfd591e79f00b2a1998f3d8eea5503a01d89dedcf02
fetch "$VOICES/ahmed.wav" "$DIR/voices/Ahmed.wav" e332e3b7cfea0082014a18073145c52cb58cce755b3c403e62cda882b60d7a53
fetch "$VOICES/mohammed.wav" "$DIR/voices/Mohammed.wav" eb34272def6285cd7ed6cb112af39a7146f0cacf366a5e8bf9ae5c406d986f9b
cat > "$DIR/voices/prompt_text" <<'TXT'
Ahmed|يعني كل ما تيجي تفكر ان الدنيا بايظة و ان الحياة مش قد كدة، اِفتكر ان ربنا موجود و انه قادر على كل شئ.
Karim|بص، يعني انا شايف انك متستعجلش في القرار، خد وقتك و فكر فيه بهدوء الأول.
Mohammed|أنا كنت رايح البيت بعد ما خلصت شغل، بس اكتشفت ان كان عندي meeting مهم بخصوص ال budget بس نسيته خالص
TXT

ALIGNER=""
if [ "$WORD_TIMES" = 1 ]; then
  fetch "$HF/amx-community/whisper-large-v3-turbo-GGUF/resolve/f9fa6fb36f38952b8d7fcce6e2272ae7429c78ea/whisper-large-v3-turbo-q8_0.gguf" \
    "$DIR/models/whisper-large-v3-turbo-q8_0.gguf" 434011140e91986a1964ca43bbab8568db40f7d53ffe7928daca94fb651c82b3
fi
if [ -f "$DIR/models/whisper-large-v3-turbo-q8_0.gguf" ]; then
  # The language must be set here: the engine ignores the one in the request and would listen for English.
  ALIGNER=',
    { "id": "aligner", "family": "crisperwhisper", "path": "models/whisper-large-v3-turbo-q8_0.gguf", "task": "align", "mode": "offline",
      "default_request_options": { "language": "ar" } }'
fi

# Loopback only, one model in memory at a time, and only the local studio may call it from a page.
cat > "$DIR/server.json" <<JSON
{
  "host": "127.0.0.1",
  "port": 8178,
  "backend": "metal",
  "lazy_load": true,
  "max_loaded_models": 1,
  "voice_dir": "voices",
  "cors_origins": ["http://localhost:3100"],
  "models": [
    { "id": "narrator", "family": "omnivoice", "path": "models/voicetut-tts-q8_0.gguf", "task": "tts", "mode": "offline" }$ALIGNER
  ]
}
JSON
echo "The voice engine is in $DIR. Start it with voice-engine/start.sh"
