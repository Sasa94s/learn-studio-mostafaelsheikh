#!/usr/bin/env bash
# Fill <OWNER_EMAIL> and deploy the Learn Studio Firestore rules.
# Usage: OWNER_EMAIL=you@example.com FIREBASE_PROJECT=your-project bash deploy-firestore-rules.sh
set -euo pipefail
: "${OWNER_EMAIL:?Set OWNER_EMAIL to the owner Google account email}"
: "${FIREBASE_PROJECT:?Set FIREBASE_PROJECT to the Firebase project id}"

EMAIL_RE='^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
if [[ ! "$OWNER_EMAIL" =~ $EMAIL_RE ]]; then
  echo "OWNER_EMAIL does not look like an email address." >&2
  exit 1
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
OWNER_LOWER="$(printf '%s' "$OWNER_EMAIL" | tr '[:upper:]' '[:lower:]')"
sed "s|\"<OWNER_EMAIL>\"|\"${OWNER_LOWER}\"|g" "$HERE/firestore.rules" > "$TMP/firestore.rules"
if grep -q '<OWNER_EMAIL>' "$TMP/firestore.rules"; then
  echo "Placeholder was not replaced; refusing to deploy." >&2
  exit 1
fi
printf '{ "firestore": { "rules": "firestore.rules" } }\n' > "$TMP/firebase.json"
cd "$TMP"
npx --yes firebase-tools@15.38.1 deploy --only firestore:rules --project "$FIREBASE_PROJECT"
