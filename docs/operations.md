# Operating Balíčky

[Installation](deploy.md) · [Development](workstation.md)

## Data and access

The standard Compose install uses a named volume, `parcel-data`, mounted at `/app/data`. A local Node process uses `./data` unless you set `DATA_DIR`. Keep that directory outside any public web root.

| File | Contents |
| --- | --- |
| `config.json` | Password hash, session secret, push keys, family settings and mailbox credentials |
| `parcels.sqlite` and SQLite sidecars | Parcel details, pickup codes, source text, message history, subscriptions and import state |
| `backups/parcel-*.enc` | Encrypted snapshots of the database and configuration |
| `backup.key` | Key needed to recover those snapshots |

**The live credentials and database are readable by the service account.** Restrict server and volume access. Keep the key separately protected from exported archives. Git, Docker images and source downloads do not back up the volume.

A shared password gives everyone who uses it administrator access. Family names help assign parcels. They do not create separate logins. Source text can include information about other people in forwarded threads. Push notifications may show the carrier, location and deadline on a locked screen. They exclude pickup codes and raw messages. Opening a map sends the selected address to Google Maps.

## Back up and verify

The service checks at startup and hourly for a due daily snapshot. It verifies a restore before rotating the latest 14 archives. An off-server copy is your responsibility.

1. In **Nastavení → Data a zálohy**, select **Zálohovat a ověřit nyní**. Wait for a successful verification and check the parcel count.
2. In the Compose directory, locate the newest archive and test a restore in a disposable container. The destination must be new.

```sh
archive=$(docker compose exec -T web sh -c 'ls -1 /app/data/backups/parcel-*.enc | sort | tail -1')
test -n "$archive" && docker compose run --rm --no-deps -T web \
  node server/restore-backup.js "$archive" /app/data/backup.key /tmp/restore-test
```

Look for **Restored and verified** and the expected count. The temporary directory is limited to 16 MB. For larger databases, use the isolated restore below on a machine with enough space.

3. Copy the verified archive and its key to a restricted staging directory outside the checkout. Run this only after step 2 succeeds and in the same shell.

```sh
umask 077
out=$(mktemp -d "$HOME/parcel-export.XXXXXXXX")
docker compose cp "web:$archive" "$out/"
docker compose cp web:/app/data/backup.key "$out/"
chmod 600 "$out"/*
printf 'Staging directory: %s\n' "$out"
```

4. Store the archive on independent protected storage and the key in a separate secure location. Verify the exported files before removing temporary copies. Save the hostname, proxy setup and any external provider configuration separately.

### Isolated restore

On a trusted machine with Node.js 24 and this source tree, bring the two exported files to a private directory. Set `out` to that directory. Use a single archive per directory.

```sh
umask 077
recovery=$(mktemp -d "$HOME/parcel-restore.XXXXXXXX")
node server/restore-backup.js "$out"/parcel-*.enc "$out/backup.key" "$recovery/data"
```

The command checks database integrity and parcel count and writes `config.json` and `parcels.sqlite`. These files contain private data in plaintext. Do not start a second worker on a test restore. It could connect to the mailbox and send notifications.

For disaster recovery, stop the old instance first. Restore into an empty data directory or a new volume, retain the previous volume and give the service user exclusive access. Put the original key alongside the restored files if you want to keep using it. Start one instance and check sign-in, parcel count, last email check and the next verified backup. Keep the old volume until recovery is confirmed.

## Retention and corrections

By default, the app retains source text indefinitely. In **Data a zálohy**, choose 30, 90, 180 or 365 days from import. Cleanup runs only after a successful backup. It removes raw text and parser inputs while retaining parcel details, codes, subjects and status evidence. It leaves the original mailbox and earlier backups untouched.

In a parcel’s details, the owner can preview **Znovu zpracovat e-maily** and apply selected code, location or deadline corrections. Reprocessing relies on retained evidence. It preserves ownership, sharing, parcel identity and collection state.

## Repair older parcel records

New mail uses the current parser automatically. To review records imported by earlier versions, first [back up and verify](#back-up-and-verify) and build the updated web image. Run a preview in the Compose directory.

```sh
docker compose run --rm --no-deps -T web node server/repair-history.js
```

The preview works on an in-memory copy. It counts corrected Vinted labels, duplicate shipments, matched delivery confirmations, GLS support replies and recovered Alza deadlines. Counts can overlap. It preserves the messages on merged records. A deadline alone never confirms a pickup.

For AgentMail, add `--agentmail` to also look for previously skipped Alza branch, drive-through and cancellation emails. The command reads the inbox index and matching notices, then checks the order and assigned household member. Applying this option stores the recovered notices with the usual email retention policy. The command leaves the source mailbox alone.

To apply the same checks, pause the service and run the command with `--apply`. Include `--agentmail` only if you previewed it. Keep the service stopped until you have checked the result. The command recalculates matches in a single transaction. It skips archived, shared and manually completed parcels. Check unresolved cases in the app.

```sh
docker compose stop web
docker compose run --rm --no-deps -T web node server/repair-history.js --apply
docker compose run --rm --no-deps -T web node server/repair-history.js
docker compose up -d --wait web
```

The next preview should show no further changes for the same messages. If the result is unexpected, keep the backup and [verify the restore](#back-up-and-verify) before resuming imports.

## Updates

Export a verified snapshot first. Record the current revision with `git rev-parse HEAD`. Check for local edits and review incoming changes. From a clean checkout on the release branch run the following.

```sh
git fetch origin
git status -sb
git log --oneline HEAD..@{upstream}
git pull --ff-only
docker compose build web
docker compose up -d --wait web
curl -fsS http://127.0.0.1:18780/api/health
```

Stop if the branch diverges or a command fails. Check HTTPS sign-in and the last successful import. For a restart use `docker compose restart web`. **Avoid `docker compose down -v` on a real installation.** It removes the named volume.

## Alternative access configurations

The default guide uses only `compose.yaml`. The two additional Compose files are examples for operators who already manage identity and private networking.

- **Tailscale** uses `compose.tailnet.yaml` on its own. Adjust the container UID and GID to the service account. Provide private, writable `data/` and `run/` directories, `APP_ORIGIN` and comma-separated `TAILSCALE_ALLOWED_LOGINS`. Point Tailscale Serve at the absolute path to `run/http.sock`. Only the Unix socket trusts forwarded Tailscale identity. Allowed tailnet users have household administrator access.
- **Cloudflare Access** adds `compose.cloudflare.yaml` on top of the tailnet file. Set the public HTTPS address as `APP_ORIGIN` and any other exact origins in `EXTRA_ORIGINS`. Configure `ACCESS_ISSUER`, `ACCESS_AUDIENCE`, `ACCESS_ALLOWED_EMAILS` and an allowlisted `ACCESS_OWNER_EMAIL`. Set the tunnel origin to `http://web:4173` on the Compose network. Provision `secrets/tunnel-token` privately for the tunnel user. Keep the Access policy and the application allowlist aligned.

Cloudflare sign-in uses a verified identity. The owner sees all parcels. Other accounts need a matching family email to see their own and explicitly shared parcels. Verify each account with synthetic messages before importing household mail. These examples use bind mounts, unlike the default named volume. Changing configurations does not migrate data.
