# Put Balíčky online

This guide installs one household on a Linux server with Docker Compose. Caddy runs on the host and provides HTTPS. Only Caddy faces the internet. The app listens on the server’s loopback interface and stores its data in a Docker volume.

For a local trial, start with the [demo](../README.md#try-it-locally).

## 1. Prepare the server

You need a server you control that stays online, a domain or subdomain, Git, [Docker Engine with the Compose plugin](https://docs.docker.com/compose/install/linux/) and [Caddy installed as a system service](https://caddyserver.com/docs/install). Node.js runs inside the image.

1. Point a DNS A record for your chosen name to the server’s public IPv4 address. Add an AAAA record only if IPv6 also reaches this server.
2. Allow incoming TCP connections on ports 80 and 443. Keep port 18780 private. If another reverse proxy already uses those ports, configure that proxy instead of starting a second one.
3. Prepare an empty receiving mailbox. You will need its IMAP server name and a mailbox or application password, or an AgentMail inbox and API key.
4. Sign in to the server, then check the prerequisites.

```sh
git --version
docker compose version
caddy version
```

## 2. Get the code and set the address

Copy the HTTPS clone URL from the repository’s **Code** menu. Replace the quoted placeholder below. Use a fresh directory, and keep its name stable because Compose uses it to identify the project and its volume.

```sh
git clone 'REPLACE_WITH_REPOSITORY_URL' parcel-inbox
cd parcel-inbox
cp .env.example .env
```

Edit `.env` and replace the example hostname with yours. Use the exact address you will open in your browser, without a path or trailing slash.

```dotenv
APP_ORIGIN=https://parcels.example.org
```

Keep mailbox credentials out of this file. [Compose reads the file](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/) from the project directory. Run the remaining Compose commands from that directory.

## 3. Set the household password and start the app

Run these commands in an interactive terminal. The setup command prompts twice without echoing the password. Choose a unique password of 12 to 128 characters and save it in a password manager.

```sh
docker compose config -q
docker compose build web
docker compose run --rm --no-deps web node server/init-password.js
```

Wait for **Household password configured** before continuing. This one-time command creates the configuration in the new volume. It refuses to overwrite an existing configuration. The public website cannot perform first-time setup.

```sh
docker compose up -d --wait web
docker compose ps
curl -fsS http://127.0.0.1:18780/api/health
```

Expect a healthy web service and `{"ok":true}`. If startup fails, inspect `docker compose logs --tail=50 web` locally. Keep logs private.

## 4. Enable HTTPS

On a host using the standard Caddy package, add this site block to `/etc/caddy/Caddyfile`. Replace the hostname with the one from step 2. Preserve any other sites.

```caddyfile
parcels.example.org {
    reverse_proxy 127.0.0.1:18780
}
```

Validate the configuration and reload the running service.

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -fsS https://parcels.example.org/api/health
```

[Caddy handles certificates and HTTPS redirects](https://caddyserver.com/docs/automatic-https). If the service is stopped, start it with `sudo systemctl enable --now caddy`. Use your own hostname in the final check. Expect the same health response as before.

Open your HTTPS address in a private browser window. You should see a sign-in screen. Sign in with the password from step 3. The demo at `/?demo=1` is separate and always uses sample data.

## 5. Connect a mailbox

Choose one receiving method in **Nastavení → E-mail**. Use a dedicated mailbox because the app stores source text for matching notices.

### IMAP

1. Open **Připojit schránku · IMAP**. Enter the receiving email address, your provider’s IMAP host and a mailbox or application password. The connection uses TLS on port 993.
2. Select **Ověřit a připojit**. The app checks read-only access to INBOX before saving the credentials.
3. In your everyday mailbox, create rules that forward **copies** of carrier and marketplace shipping messages to the receiving address. Keep the originals and avoid forwarding loops. Include delivery confirmations if you want automatic completion.
4. If you want owner labels, add names and original recipient addresses under **Rodina** before forwarding messages. Assignment requires one matching member and a preserved recipient address.

The first check looks back 30 days and processes up to 100 messages per pass. The app checks every two minutes. Messages larger than 2 MB are skipped.

### AgentMail

Enter the inbox address and API key in the AgentMail section. Select **Ověřit a připojit AgentMail**, then forward copies to that inbox. The app listens for new messages and checks for missed deliveries every 15 minutes. Connecting AgentMail pauses IMAP polling. Disconnecting it resumes any configured IMAP connection.

## 6. Check a delivery and a backup

1. Forward a recent shipping notice. In **Nastavení → E-mail → Stav importu**, check **Poslední úspěšná kontrola** for the last successful import check.
2. Open **Balíčky**. Select the parcel and tap the three dots if a pickup pass opens. Compare the tracking number, pickup location and deadline with the message. Check **Ke kontrole** and **Nerozpoznané zprávy** if information is missing.
3. In **Nastavení → Data a zálohy**, select **Zálohovat a ověřit nyní**. Wait for **Ověřeno**, then [export the backup and test recovery](operations.md#back-up-and-verify).
4. On an iPhone, open the HTTPS address in Safari, use **Share → Add to Home Screen**, then launch the installed app. Open **Nastavení → Upozornění**, enable notifications and send a test. Repeat on each device.

## Troubleshooting

| Symptom | First check |
| --- | --- |
| Setup says a configuration exists | Confirm the project and volume. Reuse the existing login. Never delete the volume to retry setup. |
| Browser asks for local setup | Confirm step 3 ran against this volume before the first start. The public URL cannot create a password. |
| Sign-in returns a forbidden origin | Correct `APP_ORIGIN`, including scheme and port, then run `docker compose up -d --wait web`. |
| Caddy returns 502 | Test the loopback health URL on the server and check `docker compose ps`. |
| No parcels appear | Check the receiving INBOX, forwarding rules, last successful check and unrecognized subjects. Order receipts alone may be ignored. |
| Alerts are missing | Check the installed app’s permission and device registration, then confirm the parcel has a known deadline. |

Continue with [updates, backups and access options](operations.md).
