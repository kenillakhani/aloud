# Deployment

Live at https://aloud.kenillakhani.com on the Oracle server (`ssh free-arm`), in `/opt/aloud`:

| Path | What |
|---|---|
| `app/` | This repo's code |
| `docker-compose.yml`, `.env` | Container setup; `DEEPGRAM_API_KEY` |
| `state/` | `data/` (database, recordings) and `claude/` (Claude login) |
| `backups/` | Nightly at 03:00 IST, newest 14 kept (`backup.sh`, log in `backup.log`) |

nginx (`nginx-aloud.conf`) handles HTTPS and the password (`/etc/nginx/aloud.htpasswd`). The app has no login of its own, so never expose port 8787 directly.

## Deploy a change

```bash
rsync -a --exclude node_modules --exclude dist --exclude /data --exclude .git --exclude .env --exclude .claude ./ free-arm:/opt/aloud/app/
ssh free-arm 'cd /opt/aloud && docker compose up -d --build'
```

The Mac also keeps a copy in `~/mystuff/aloud-backups`: `pull-backup.sh` runs at 10:00 and 19:00 through launchd
(`~/Library/LaunchAgents/com.kenillakhani.aloud-backup.plist`), keeping 30 databases and every recording.

Data stays in `state/`, outside the image. To restore a backup, see the top of `backup.sh`.
