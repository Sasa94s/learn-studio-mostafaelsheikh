#!/usr/bin/env bash
# Starts the Auth + Firestore emulators for local development, with the rules' owner set to
# OWNER_EMAIL (default owner@example.test). Pair with NEXT_PUBLIC_FIREBASE_USE_EMULATORS=1.
# Usage: OWNER_EMAIL=you@example.com npm run emulators
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OWNER="$(printf '%s' "${OWNER_EMAIL:-owner@example.test}" | tr '[:upper:]' '[:lower:]')"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
sed "s|\"<OWNER_EMAIL>\"|\"${OWNER}\"|g" "$HERE/firestore.rules" > "$TMP/firestore.rules"
cp "$HERE/firebase.json" "$TMP/firebase.json"
cd "$TMP"
"$HERE/node_modules/.bin/firebase" emulators:start --only auth,firestore --project demo-learn-studio
