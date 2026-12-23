#!/bin/sh
# Installs the local voice engine on an Apple Silicon Mac (docs/Voice-Engine.md):
#   voice-engine/setup.sh                    the engine, the Egyptian voice model, its voices
#   voice-engine/setup.sh --with-word-times  also Whisper, which times every word and writes what a
#                                            recording says (934 MB more)
#   voice-engine/setup.sh --whisper <folder>  the same with a Whisper that is already on this Mac: a
#                                            Hugging Face folder with model.safetensors; no download
# Then start it with voice-engine/start.sh. Everything goes in one folder and nothing in the repo;
# delete the folder to remove it. Every download is checked against the SHA-256 written here.
set -eu

VERSION="v0.9.9"
# The release's macOS arm64 Metal package, as published on github.com/0xShug0/audio.cpp.
ENGINE_SHA256="bf02f66333e74a22cf30423e9780e4a00f6de9c61ca3236073895c3ef4098e25"
ENGINE_FILE="audio-$VERSION-bin-macos-arm64-metal.tar.gz"
HF="https://huggingface.co"
DIR="${LEARN_STUDIO_VOICE_DIR:-$HOME/Library/Application Support/Learn Studio Voice}"

WORD_TIMES=0
WHISPER=""
while [ $# -gt 0 ]; do
  case "$1" in
    --with-word-times) WORD_TIMES=1 ;;
    --whisper) WHISPER="${2:-}"; [ -n "$WHISPER" ] || { echo "--whisper needs a folder." >&2; exit 2; }; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
if [ -n "$WHISPER" ]; then
  for f in model.safetensors config.json generation_config.json tokenizer.json tokenizer_config.json; do
    [ -f "$WHISPER/$f" ] || { echo "$WHISPER has no $f." >&2; exit 1; }
  done
fi

if [ "$(uname -s)-$(uname -m)" != "Darwin-arm64" ]; then
  echo "This setup is for Macs with Apple Silicon." >&2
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
# The studio's default voice, chosen by Mostafa (docs/Voice-Engine.md#the-default-voice). The speaker's
# name is Mostafa too, so the file says whose clip it is.
fetch "$VOICES/mostafa.wav" "$DIR/voices/VoiceTut-Mostafa.wav" 51127435454a4bb965d9f773bccd983159f023e9e9fdaff884e7126bd20a57fb
fetch "$VOICES/karim.wav" "$DIR/voices/Karim.wav" 087938ddf114f5639031adfd591e79f00b2a1998f3d8eea5503a01d89dedcf02
fetch "$VOICES/ahmed.wav" "$DIR/voices/Ahmed.wav" e332e3b7cfea0082014a18073145c52cb58cce755b3c403e62cda882b60d7a53
fetch "$VOICES/mohammed.wav" "$DIR/voices/Mohammed.wav" eb34272def6285cd7ed6cb112af39a7146f0cacf366a5e8bf9ae5c406d986f9b
cat > "$DIR/voices/prompt_text" <<'TXT'
VoiceTut-Mostafa|ممكن تبعتلي ال location على WhatsApp عشان أوصل للمكان من غير ما ألفّ كتير؟
Ahmed|يعني كل ما تيجي تفكر ان الدنيا بايظة و ان الحياة مش قد كدة، اِفتكر ان ربنا موجود و انه قادر على كل شئ.
Karim|بص، يعني انا شايف انك متستعجلش في القرار، خد وقتك و فكر فيه بهدوء الأول.
Mohammed|أنا كنت رايح البيت بعد ما خلصت شغل، بس اكتشفت ان كان عندي meeting مهم بخصوص ال budget بس نسيته خالص
TXT

if [ "$WORD_TIMES" = 1 ]; then
  fetch "$HF/amx-community/whisper-large-v3-turbo-GGUF/resolve/f9fa6fb36f38952b8d7fcce6e2272ae7429c78ea/whisper-large-v3-turbo-q8_0.gguf" \
    "$DIR/models/whisper-large-v3-turbo-q8_0.gguf" 434011140e91986a1964ca43bbab8568db40f7d53ffe7928daca94fb651c82b3
fi
if [ -n "$WHISPER" ]; then
  mkdir -p "$DIR/models/whisper"
  # A second name for the same file takes no space and stays when the first one goes.
  ln -f "$WHISPER/model.safetensors" "$DIR/models/whisper/model.safetensors" 2>/dev/null || ln -sf "$WHISPER/model.safetensors" "$DIR/models/whisper/model.safetensors"
  for f in config.json generation_config.json tokenizer.json tokenizer_config.json; do cp "$WHISPER/$f" "$DIR/models/whisper/$f"; done
  # The engine wants the vocabulary in the two older files too; tokenizer.json holds both.
  node -e '
    const fs = require("fs"), dir = process.argv[1];
    const { vocab, merges } = JSON.parse(fs.readFileSync(dir + "/tokenizer.json", "utf8")).model;
    fs.writeFileSync(dir + "/vocab.json", JSON.stringify(vocab));
    fs.writeFileSync(dir + "/merges.txt", "#version: 0.2\n" + merges.map((m) => (Array.isArray(m) ? m.join(" ") : m)).join("\n") + "\n");
  ' "$DIR/models/whisper"
fi

LISTEN=""
if [ -f "$DIR/models/whisper/model.safetensors" ]; then
  LISTEN="models/whisper"
elif [ -f "$DIR/models/whisper-large-v3-turbo-q8_0.gguf" ]; then
  LISTEN="models/whisper-large-v3-turbo-q8_0.gguf"
fi
WHISPER_MODELS=""
if [ -n "$LISTEN" ]; then
  # The language must be set here: the engine ignores the one in the request and would listen for English.
  WHISPER_MODELS=",
    { \"id\": \"aligner\", \"family\": \"crisperwhisper\", \"path\": \"$LISTEN\", \"task\": \"align\", \"mode\": \"offline\",
      \"default_request_options\": { \"language\": \"ar\" } },
    { \"id\": \"listener\", \"family\": \"crisperwhisper\", \"path\": \"$LISTEN\", \"task\": \"asr\", \"mode\": \"offline\",
      \"default_request_options\": { \"language\": \"ar\" } }"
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
    { "id": "narrator", "family": "omnivoice", "path": "models/voicetut-tts-q8_0.gguf", "task": "tts", "mode": "offline" }$WHISPER_MODELS
  ]
}
JSON
echo "The voice engine is in $DIR. Start it with voice-engine/start.sh"
