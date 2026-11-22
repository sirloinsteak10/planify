#!/bin/bash
# Deploys Planify (static) and retires Flowy on appflowy.luna-it.dev (stopped, NOT deleted).
set -euo pipefail
DOM=planify.lunabeachclubbali.com
ROOT=/var/www/planify
STAMP=$(date +%F-%H%M)

mkdir -p $ROOT
PREV_ID=""
if [ -f $ROOT/index.html ]; then
  PREV_ID=$(grep -o 'name="google-client-id" content="[^"]*"' $ROOT/index.html | sed 's/.*content="//; s/"$//' || true)
fi

# Google sign-in: a public OAuth client ID, not a secret. Pass GOOGLE_CLIENT_ID to set or change it.
CLIENT_ID=${GOOGLE_CLIENT_ID:-$PREV_ID}
if [ -n "$CLIENT_ID" ] && [[ ! $CLIENT_ID =~ ^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]]; then
  echo "GOOGLE_CLIENT_ID is not a Google OAuth client ID; nothing was changed" >&2
  exit 1
fi

[ -f $ROOT/index.html ] && cp $ROOT/index.html $ROOT/index.html.bak-$STAMP
cp /tmp/planify-index.html $ROOT/index.html
if [ -n "$CLIENT_ID" ]; then
  sed -i "s|name=\"google-client-id\" content=\"[^\"]*\"|name=\"google-client-id\" content=\"$CLIENT_ID\"|" $ROOT/index.html
  echo "--- Google sign-in client: $CLIENT_ID"
else
  echo "--- Google sign-in not set up (run again with GOOGLE_CLIENT_ID=...)"
fi
chmod 644 $ROOT/index.html

if [ ! -f /etc/nginx/sites-available/$DOM ]; then
  cp /tmp/nginx-planify.conf /etc/nginx/sites-available/$DOM
  ln -sf /etc/nginx/sites-available/$DOM /etc/nginx/sites-enabled/$DOM
  nginx -t
  systemctl reload nginx
fi

if [ ! -d /etc/letsencrypt/live/$DOM ]; then
  certbot --nginx -d $DOM --non-interactive --redirect --account 07d7247b8200a3bc557499293b56942c
fi
nginx -t
systemctl reload nginx

echo "--- planify checks"
curl -sI http://$DOM | head -3
curl -sI https://$DOM | head -5
curl -s https://$DOM | grep -o '<title>[^<]*</title>'
