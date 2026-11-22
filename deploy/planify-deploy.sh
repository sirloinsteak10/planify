#!/bin/bash
# Deploys Planify (static) on planify.lunabeachclubbali.com behind a Planify user ID login.
# Copy index.html to /tmp/planify-index.html and the deploy/ files to /tmp first (SRC=... to change).
set -euo pipefail
DOM=planify.lunabeachclubbali.com
ROOT=/var/www/planify
BACKUPS=/var/backups/planify
USERS=/etc/nginx/planify.htpasswd
SITE=/etc/nginx/sites-available/$DOM
SRC=${SRC:-/tmp}
STAMP=$(date +%F-%H%M%S)

if [ ! -s $USERS ]; then
  echo "No Planify users yet, so nobody could sign in. Add one first, then run this again:" >&2
  echo "  sudo bash $SRC/planify-user.sh add <user-id>" >&2
  exit 1
fi

mkdir -p $ROOT $BACKUPS
chmod 700 $BACKUPS
PREV_ID=""
if [ -f $ROOT/index.html ]; then
  PREV_ID=$(grep -o 'name="google-client-id" content="[^"]*"' $ROOT/index.html | sed 's/.*content="//; s/"$//' || true)
fi

# Optional Google sign-in: a public OAuth client ID, not a secret. Without one, each person
# connects their calendar with its secret iCal address instead.
CLIENT_ID=${GOOGLE_CLIENT_ID:-$PREV_ID}
if [ -n "$CLIENT_ID" ] && [[ ! $CLIENT_ID =~ ^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]]; then
  echo "GOOGLE_CLIENT_ID is not a Google OAuth client ID; nothing was changed" >&2
  exit 1
fi

# Older deploys left backups inside the web root, where anyone could download them.
for old in $ROOT/index.html.bak-*; do
  [ -e "$old" ] && mv "$old" $BACKUPS/
done

[ -f $ROOT/index.html ] && cp $ROOT/index.html $BACKUPS/index.html.$STAMP
cp $SRC/planify-index.html $ROOT/index.html
if [ -n "$CLIENT_ID" ]; then
  sed -i "s|name=\"google-client-id\" content=\"[^\"]*\"|name=\"google-client-id\" content=\"$CLIENT_ID\"|" $ROOT/index.html
  echo "--- Google sign-in client: $CLIENT_ID"
else
  echo "--- Google Calendar connects with each person's secret iCal address"
fi
chmod 644 $ROOT/index.html

install_site() {
  local saved=""
  if [ -f $SITE ]; then
    saved=$BACKUPS/nginx-$DOM.$STAMP
    cp $SITE "$saved"
  fi
  cp "$1" $SITE
  ln -sf $SITE /etc/nginx/sites-enabled/$DOM
  if ! nginx -t; then
    echo "nginx rejected $1; putting the previous config back" >&2
    if [ -n "$saved" ]; then cp "$saved" $SITE; else rm -f $SITE /etc/nginx/sites-enabled/$DOM; fi
    nginx -t && systemctl reload nginx
    exit 1
  fi
  systemctl reload nginx
}

if [ ! -d /etc/letsencrypt/live/$DOM ]; then
  install_site $SRC/nginx-planify.conf
  certbot certonly --nginx -d $DOM --non-interactive --account 07d7247b8200a3bc557499293b56942c
fi
install_site $SRC/nginx-planify-ssl.conf

echo "--- planify checks"
curl -sI http://$DOM | head -1
echo "Without a user ID (expect 401):"
curl -s -o /dev/null -w '%{http_code}\n' https://$DOM/
echo "Users: $(cut -d: -f1 $USERS | paste -sd ' ')"
