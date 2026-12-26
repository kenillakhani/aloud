#!/usr/bin/env bash
# Nightly Aloud backup (cron on the server): database snapshot + recordings into
# /opt/aloud/backups/<date>, keeping the newest 14. Recordings that haven't
# changed are hard links to the previous backup. The Claude login is not included.
#
# Restore: docker compose stop aloud, copy a backup's coach.db and audio/ into
# state/data (removing coach.db-wal and coach.db-shm), docker compose start aloud.
set -euo pipefail
umask 077
ROOT=/opt/aloud
KEEP=14
DATA=$ROOT/state/data
DEST=$ROOT/backups
NAME=$(date +%Y-%m-%d)
TMP=$DEST/.partial
SNAP=.backup-snapshot.db

mkdir -p "$DEST"
exec 9>"$DEST/.lock"
flock -n 9 || { echo "another backup is running"; exit 1; }
trap 'rm -f "$DATA/$SNAP"' EXIT
rm -rf "$TMP" "${DATA:?}/$SNAP"
mkdir "$TMP"

# VACUUM INTO gives a consistent copy while the app is running.
docker exec aloud node -e '
const { DatabaseSync } = require("node:sqlite");
const out = "/state/data/" + process.argv[1];
new DatabaseSync("/state/data/coach.db").exec(`VACUUM INTO \x27${out}\x27`);
const d = new DatabaseSync(out, { readOnly: true });
const ok = d.prepare("PRAGMA integrity_check").get().integrity_check;
if (ok !== "ok") throw new Error("integrity check failed: " + ok);
console.log("sessions:", d.prepare("SELECT count(*) n FROM sessions").get().n);
' "$SNAP"
mv "$DATA/$SNAP" "$TMP/coach.db"

LAST=$(find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort | tail -1)
if [ -d "$DATA/audio" ]; then
  rsync -a ${LAST:+--link-dest="$LAST/audio"} "$DATA/audio/" "$TMP/audio/"
fi

rm -rf "${DEST:?}/$NAME"
mv "$TMP" "$DEST/$NAME"
find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort | head -n -"$KEEP" | xargs -r rm -rf
echo "$(date -Is) backup ok: $DEST/$NAME ($(du -sh "$DEST" | cut -f1) total)"
