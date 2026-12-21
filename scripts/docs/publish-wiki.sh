#!/usr/bin/env bash
# Publishes docs/ to the repository's GitHub Wiki. See docs/Documentation.md.
# The wiki must exist: enable it in the repository settings and save its first page once.
# Usage: scripts/docs/publish-wiki.sh [--dry-run]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REMOTE="$(git -C "$ROOT" remote get-url origin)"
WIKI_REMOTE="${REMOTE%.git}.wiki.git"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git clone --quiet --depth 1 "$WIKI_REMOTE" "$TMP/wiki"
find "$TMP/wiki" -maxdepth 1 -name '*.md' -delete

for src in "$ROOT"/docs/*.md; do
  name="$(basename "$src")"
  [ "$name" = "README.md" ] && name="Home.md"
  # Wiki links have no .md extension, and the home page is Home.
  sed -E \
    -e 's/\]\(README\.md(#[^)]*)?\)/](Home\1)/g' \
    -e 's/\]\(([A-Za-z0-9_.-]+)\.md(#[^)]*)?\)/](\1\2)/g' \
    "$src" > "$TMP/wiki/$name"
done

cd "$TMP/wiki"
git add -A
if git diff --cached --quiet; then
  echo "The wiki is already up to date."
  exit 0
fi
git diff --cached --stat
if [ "${1:-}" = "--dry-run" ]; then
  echo "Dry run: nothing pushed."
  exit 0
fi
git commit --quiet -m "Publish docs from $COMMIT"
git push --quiet
echo "Published docs from $COMMIT to the wiki."
