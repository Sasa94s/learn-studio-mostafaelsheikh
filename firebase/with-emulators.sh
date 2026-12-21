#!/usr/bin/env bash
# Runs a command against the Auth + Firestore emulators, with the rules' owner set to owner@example.test.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
sed 's/<OWNER_EMAIL>/owner@example.test/' "$HERE/firestore.rules" > "$TMP/firestore.rules"
cp "$HERE/firebase.json" "$TMP/firebase.json"
cd "$TMP"
"$HERE/node_modules/.bin/firebase" emulators:exec --only auth,firestore --project demo-learn-studio "cd '$HERE' && $1"
