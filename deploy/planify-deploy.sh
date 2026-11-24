#!/bin/bash
# Deploys Planify (static) and retires Flowy on appflowy.luna-it.dev (stopped, NOT deleted).
set -euo pipefail
DOM=planify.lunabeachclubbali.com
ROOT=/var/www/planify
STAMP=$(date +%F-%H%M)

mkdir -p $ROOT
[ -f $ROOT/index.html ] && cp $ROOT/index.html $ROOT/index.html.bak-$STAMP
cp /tmp/planify-index.html $ROOT/index.html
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

# HTTP basic auth is no longer used. Certbot may have rewritten an existing
# site file, so drop leftover basic-auth lines in place instead of replacing it.
SITE=/etc/nginx/sites-available/$DOM
if [ -f "$SITE" ]; then
  sed -i \
    -e '/planify-auth/d' \
    -e '/^[[:space:]]*auth_basic/d' \
    -e '/planify-htpasswd/d' \
    -e '/Optional password protection/d' \
    "$SITE"
fi
rm -f /etc/nginx/snippets/planify-auth.conf

nginx -t
systemctl reload nginx

echo "--- planify checks"
curl -sI http://$DOM | head -3
curl -sI https://$DOM | head -5
curl -s https://$DOM | grep -o '<title>[^<]*</title>'
