#!/bin/bash
# Runs on the Mac (launchd, daily): copies the server's newest Aloud backup to
# ~/mystuff/aloud-backups. Keeps the newest 30 databases; recordings are only
# ever added, so deletions on the server don't reach this copy.
set -uo pipefail
umask 077
HOST=free-arm
DEST=$HOME/mystuff/aloud-backups
KEEP=30
SSH="ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4"

pull() {
  local name tmp
  name=$($SSH "$HOST" 'ls /opt/aloud/backups' | grep -E '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' | sort | tail -1)
  [ -n "$name" ] || { echo "no backup found on the server"; return 1; }
  tmp="$DEST/.incoming.db"
  rsync -a -e "$SSH" "$HOST:/opt/aloud/backups/$name/audio/" "$DEST/audio/" || return 1
  rsync -a -e "$SSH" "$HOST:/opt/aloud/backups/$name/coach.db" "$tmp" || return 1
  [ "$(/usr/bin/sqlite3 "$tmp" 'PRAGMA integrity_check;')" = ok ] || { echo "database copy is damaged"; return 1; }
  mv "$tmp" "$DEST/coach-$name.db"
  ls "$DEST" | grep -E '^coach-20[0-9-]{8}\.db$' | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$DEST/$old"; done
  echo "$(date '+%F %T') ok: $name"
}

mkdir -p "$DEST/audio"
if ! pull; then
  echo "$(date '+%F %T') FAILED"
  # Offline for a day is normal; warn only when the newest copy is over 3 days old.
  if [ -z "$(find "$DEST" -maxdepth 1 -name 'coach-*.db' -mtime -3)" ]; then
    osascript -e 'display notification "No new backup for over 3 days. See ~/mystuff/aloud-backups/pull.log" with title "Aloud backup"'
  fi
  exit 1
fi
