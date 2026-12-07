#!/bin/bash
# Puts together what tennis-id.ru serves: the site's pages and assets, the built cabinet beside them, minified, with
# nothing of the sources, scripts, notes or dotfiles. Used by deploy.sh (what goes to the server) and stage.sh (the
# same files served locally), so the two never differ.
#
#   scripts/assemble-site.sh <out-dir> head       the site as committed (git archive HEAD)
#   scripts/assemble-site.sh <out-dir> worktree   the site as it is in the working copy
#
# The cabinet is taken from ../cabinet as the last `npm run build` in cabinet-src left it.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
site=$1
from=${2:-head}
cd "$root"

mkdir -p "$site"
if [[ $from == worktree ]]; then
  # Tracked and new files, minus .gitignore'd ones and tracked files deleted in the working tree.
  git ls-files -z --cached --others --exclude-standard |
    while IFS= read -r -d '' f; do if [[ -f $f || -L $f ]]; then printf '%s\0' "$f"; fi; done |
    tar --null -T - -cf - | tar -xf - -C "$site"
else
  git archive --format=tar HEAD | tar -xf - -C "$site"
fi
rm -rf "$site/cabinet-src" "$site/scripts" "$site/cabinet"
find "$site" -mindepth 1 -name '.*' -prune -exec rm -rf {} +
find "$site" -type f -name '*.md' -delete
rm -rf "$site/docs"
cp -R cabinet "$site/cabinet"
find "$site/cabinet" -name '.*' -prune -exec rm -rf {} +
test -f "$site/index.html"
test -f "$site/404.html"
test -f "$site/cabinet/index.html"
test -f "$site/cabinet/sw.js"
node scripts/minify-assets.mjs "$site"
chmod -R u=rwX,go=rX "$site"
