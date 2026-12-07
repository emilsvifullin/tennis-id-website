#!/bin/bash
# A local staging of tennis-id.ru: the cabinet built from cabinet-src, the site from the working copy, put together
# by the same script as a deploy (assemble-site.sh) and served by Caddy with the server's headers
# (staging.Caddyfile). The browser tests run against it, so they check what would go out, not the dev server.
#
#   scripts/stage.sh [port]        build, assemble, serve on http://localhost:<port> (4300) until stopped
#   NO_BUILD=1 scripts/stage.sh    reuse the last build in ../cabinet
#
# Needs Caddy (brew install caddy). The cabinet talks to the club's server only if a page is opened without the demo:
# the tests always put the demo in.
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
port=${1:-4300}
cd "$root"
if [[ ${NO_BUILD:-} != 1 ]]; then
  (cd cabinet-src && npm run build >/dev/null)
fi
out=$(mktemp -d /tmp/tennis-stage.XXXXXX)
trap 'rm -rf "$out"' EXIT
scripts/assemble-site.sh "$out/site" worktree
echo "staging $(git rev-parse --short HEAD)$( [[ -n $(git status --porcelain) ]] && echo ' + рабочая копия'): http://localhost:$port"
STAGING_ROOT="$out/site" STAGING_PORT=$port caddy run --adapter caddyfile --config scripts/staging.Caddyfile
