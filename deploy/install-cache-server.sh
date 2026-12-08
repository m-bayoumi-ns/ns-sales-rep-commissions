#!/usr/bin/env bash
# =====================================================================
#  Installs / updates the ns-sales-rep-commissions cache refresher on the data server.
#  Sent over SSH by install-commissions-cache-on-server.ps1, which puts the bundle
#  (npm run build:cache-server → dist/cache-server.mjs, base64) in place of the marker below.
#  Odoo and data-server settings are copied from the running ns-worker container
#  (the same Odoo user, read-only use; key ns-worker) — nothing secret travels or is printed.
# =====================================================================
set -euo pipefail
DIR=/srv/ns/commissions-cache
NAME=ns-commissions-cache
mkdir -p "$DIR"
chmod 700 "$DIR"

echo "==> Writing the refresher"
base64 -d > "$DIR/cache-server.mjs.new" <<'BUNDLE'
__BUNDLE_BASE64__
BUNDLE
mv "$DIR/cache-server.mjs.new" "$DIR/cache-server.mjs"

echo "==> Copying the Odoo / data server settings from ns-worker"
if ! docker inspect ns-worker >/dev/null 2>&1; then echo "ns-worker container not found — install the worker first."; exit 1; fi
docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' ns-worker \
  | grep -E '^(ODOO_(URL|DB|USER|API_KEY)|DATA_S3_(ENDPOINT|ACCESS_KEY|SECRET_KEY|BUCKET|REGION))=' > "$DIR/env.new" || true
echo "NS_CACHE_SERVER=1" >> "$DIR/env.new"
echo "NODE_ENV=production" >> "$DIR/env.new"
chmod 600 "$DIR/env.new"
mv "$DIR/env.new" "$DIR/env"
for k in ODOO_URL ODOO_DB ODOO_USER ODOO_API_KEY DATA_S3_ENDPOINT DATA_S3_ACCESS_KEY DATA_S3_SECRET_KEY; do
  grep -q "^$k=." "$DIR/env" || { echo "   missing in ns-worker: $k"; exit 1; }
done
echo "   done (names only checked, values not shown)"

NET=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' ns-worker | awk '{print $1}')
echo "==> Starting $NAME (network: $NET)"
docker pull -q node:22-alpine >/dev/null
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --restart unless-stopped --network "$NET" \
  --env-file "$DIR/env" -v "$DIR/cache-server.mjs:/app/cache-server.mjs:ro" \
  --memory 1536m node:22-alpine node --max-old-space-size=1200 /app/cache-server.mjs >/dev/null
echo "   status: $(docker inspect -f '{{.State.Status}}' "$NAME")"

echo "==> First pull from Odoo (about a minute)..."
sleep 75
docker logs --tail 25 "$NAME" 2>&1
exit 0
