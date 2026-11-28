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

# The installed app's worker (planify-v6) cached the page and GET /api/state.
# Replacing that file is what lets the open PWA load this copy and see new saves.
if [ -f /tmp/planify-sw.js ]; then
  cp /tmp/planify-sw.js $ROOT/sw.js
  chmod 644 $ROOT/sw.js
else
  echo "planify-sw.js missing from /tmp; the installed app will keep its cached shell" >&2
fi
if [ -f /tmp/planify-manifest.webmanifest ]; then
  cp /tmp/planify-manifest.webmanifest $ROOT/manifest.webmanifest
  chmod 644 $ROOT/manifest.webmanifest
fi

# Shared state for the browser and the installed app. Does not change auth snippets.
if [ -f /tmp/planify-state.py ]; then
  install -d -o www-data -g www-data -m 750 /var/lib/planify
  install -m 644 /tmp/planify-state.py /var/lib/planify/planify-state.py
  if [ -f /tmp/planify-state.service ]; then
    install -m 644 /tmp/planify-state.service /etc/systemd/system/planify-state.service
    systemctl daemon-reload
    systemctl enable --now planify-state.service
  fi
else
  echo "planify-state.py missing from /tmp; phone and web will not share state" >&2
fi

if [ ! -f /etc/nginx/sites-available/$DOM ]; then
  cp /tmp/nginx-planify.conf /etc/nginx/sites-available/$DOM
  ln -sf /etc/nginx/sites-available/$DOM /etc/nginx/sites-enabled/$DOM
  nginx -t
  systemctl reload nginx
fi

if [ ! -d /etc/letsencrypt/live/$DOM ]; then
  certbot --nginx -d $DOM --non-interactive --redirect --account 07d7247b8200a3bc557499293b56942c
fi
# Add the /api proxy to an existing site config. Leaves auth snippets untouched.
python3 - << 'PY'
import re
import sys
from pathlib import Path
p = Path("/etc/nginx/sites-available/planify.lunabeachclubbali.com")
if not p.exists():
    raise SystemExit(0)
text = p.read_text()
if "location /api/" in text:
    raise SystemExit(0)
pat = re.compile(r'^([ \t]*)location / \{', re.M)
if not pat.search(text):
    sys.stderr.write("planify nginx config has no location / block; /api/ was not added\n")
    raise SystemExit(1)
def repl(m):
    indent = m.group(1)
    block = (
        f"{indent}# Shared events, tasks, and the rest of the saved state.\n"
        f"{indent}# Uses the same server-level auth as the rest of the site. Do not turn auth off here.\n"
        f"{indent}location /api/ {{\n"
        f"{indent}    proxy_pass http://127.0.0.1:8787;\n"
        f"{indent}    proxy_http_version 1.1;\n"
        f"{indent}    proxy_set_header Host $host;\n"
        f"{indent}    proxy_set_header Connection \"\";\n"
        f"{indent}    proxy_buffering off;\n"
        f"{indent}    proxy_read_timeout 60s;\n"
        f"{indent}    add_header Cache-Control \"no-store\";\n"
        f"{indent}}}\n\n"
    )
    return block + m.group(0)
p.write_text(pat.sub(repl, text))
print("added /api/ proxy")
PY
nginx -t
systemctl reload nginx

echo "--- planify checks"
curl -sI http://$DOM | head -3
curl -sI https://$DOM | head -5
curl -s https://$DOM | grep -o '<title>[^<]*</title>'
