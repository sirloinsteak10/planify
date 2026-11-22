#!/bin/bash
# Planify user IDs, checked by nginx before anyone can open the site.
#   sudo bash planify-user.sh add <user-id>      add a user, or change their password
#   sudo bash planify-user.sh remove <user-id>
#   sudo bash planify-user.sh list
set -euo pipefail
USERS=${PLANIFY_USERS:-/etc/nginx/planify.htpasswd}
cmd=${1:-}
id=${2:-}

valid_id() {
  if [[ ! $1 =~ ^[A-Za-z0-9._-]{1,40}$ ]]; then
    echo "A user ID is 1 to 40 letters, numbers, dots, dashes or underscores." >&2
    exit 1
  fi
}

touch "$USERS"
chmod 640 "$USERS"
if [ "$(id -u)" = 0 ] && getent group www-data >/dev/null; then chown root:www-data "$USERS"; fi

case $cmd in
  add)
    valid_id "$id"
    if [ -n "${PLANIFY_PASSWORD:-}" ]; then
      p1=$PLANIFY_PASSWORD
    else
      read -rsp "Password for $id: " p1; echo
      read -rsp "Same password again: " p2; echo
      [ "$p1" = "$p2" ] || { echo "The passwords don't match." >&2; exit 1; }
    fi
    [ ${#p1} -ge 10 ] || { echo "Use a password of at least 10 characters." >&2; exit 1; }
    hash=$(printf '%s' "$p1" | openssl passwd -6 -stdin)
    tmp=$(mktemp)
    grep -v "^$id:" "$USERS" > "$tmp" || true
    echo "$id:$hash" >> "$tmp"
    cat "$tmp" > "$USERS"
    rm -f "$tmp"
    echo "Saved $id. They can sign in now."
    ;;
  remove)
    valid_id "$id"
    grep -q "^$id:" "$USERS" || { echo "No user $id." >&2; exit 1; }
    tmp=$(mktemp)
    grep -v "^$id:" "$USERS" > "$tmp" || true
    cat "$tmp" > "$USERS"
    rm -f "$tmp"
    echo "Removed $id."
    ;;
  list)
    cut -d: -f1 "$USERS"
    ;;
  *)
    sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
