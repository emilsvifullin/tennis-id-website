#!/bin/bash
# Builds the site and the personal cabinet and puts them on the club's server, where Caddy serves them as
# https://tennis-id.ru from /opt/tennis/site (server/timeweb in the app's repository). Run on the Mac:
#
#   scripts/deploy.sh [root@api.tennis-id.ru]
#
# Only what is committed goes out: the site is taken from HEAD (git archive), the cabinet is built from
# cabinet-src. With uncommitted changes the script stops; FORCE=1 deploys the working tree instead.
# macOS ships openrsync: keep to the flags listed in `rsync --help` (no --chmod and the like).
set -euo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
host=${1:-${TENNIS_SERVER:-root@api.tennis-id.ru}}
ip=129.101.113.35
remote=/opt/tennis/site
export TENNIS_SSH_KEY=${TENNIS_SSH_KEY:-$HOME/.ssh/tennis_timeweb}
ssh=(ssh -i "$TENNIS_SSH_KEY" -o BatchMode=yes)
cd "$root"

dirty=0
if [[ -n $(git status --porcelain) ]]; then
  git status --short
  if [[ ${FORCE:-} != 1 ]]; then
    echo "Есть незакоммиченные изменения: закоммитьте их или запустите с FORCE=1." >&2
    exit 1
  fi
  dirty=1
fi

# No spaces in this path: openrsync splits -e on whitespace without honouring quotes.
out=$(mktemp -d /tmp/tennis-deploy.XXXXXX)
trap 'rm -rf "$out"' EXIT
# rsync gets the key through the environment, so a key path with spaces still works.
cat > "$out/ssh" <<'EOF'
#!/bin/bash
exec ssh -i "$TENNIS_SSH_KEY" -o BatchMode=yes "$@"
EOF
chmod +x "$out/ssh"

echo "Сборка кабинета"
(cd cabinet-src && npm ci --silent && npm run build)

echo "Сборка сайта"
site="$out/site"
mkdir "$site"
if [[ $dirty == 1 ]]; then
  echo "Дерево не чистое: выкладываются файлы рабочей копии, а не коммит $(git rev-parse --short HEAD)."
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
cp -R cabinet "$site/cabinet"
find "$site/cabinet" -name '.*' -prune -exec rm -rf {} +
test -f "$site/index.html"
test -f "$site/404.html"
test -f "$site/cabinet/index.html"
test -f "$site/cabinet/sw.js"
node scripts/minify-assets.mjs "$site"
chmod -R u=rwX,go=rX "$site"

echo "Выкладка на $host"
# -c: compare by content, mtimes are not kept. Old cabinet chunks stay (P) so open tabs can still load them.
rsync -rlpzc --delete --delay-updates --safe-links --filter='P cabinet/assets/*' \
  -e "$out/ssh" "$site/" "$host:$remote/"
# Chunks of this build keep the mtime of their first upload: touch them, then drop what is older than 30 days.
(cd "$site/cabinet/assets" && find . -type f -print) |
  "${ssh[@]}" "$host" "cd $remote/cabinet/assets && xargs -r touch -c -- && find $remote/cabinet/assets -type f -mtime +30 -delete"

code=$(curl -s -o /dev/null -m 20 -w "%{http_code}" --resolve "tennis-id.ru:443:$ip" "https://tennis-id.ru/?deploy=$(date +%s)" || true)
cabinet=$(curl -s -o /dev/null -m 20 -w "%{http_code}" --resolve "tennis-id.ru:443:$ip" "https://tennis-id.ru/cabinet/?deploy=$(date +%s)" || true)
if [[ $code != 200 || $cabinet != 200 ]]; then
  echo "Ошибка: https://tennis-id.ru отвечает $code, /cabinet/ — $cabinet." >&2
  exit 1
fi
if [[ $dirty == 1 ]]; then
  echo "Готово: https://tennis-id.ru отвечает 200 (рабочая копия поверх $(git rev-parse --short HEAD), дерево было не чистым)"
else
  echo "Готово: https://tennis-id.ru отвечает 200 ($(git rev-parse --short HEAD))"
fi
