# Development

Start with the [local demo](../README.md#try-it-locally). Use a separate checkout and an empty data directory for development. Keep production credentials and mail out of local tests.

## Source layout

| Path | Responsibility |
| --- | --- |
| `src/` | React interface, Czech labels, pickup passes and settings |
| `public/` | Installable web app metadata, service worker and images |
| `server/app.js` | HTTP routes, sessions, permissions and worker setup |
| `server/index.js` | Listeners, timers and shutdown |
| `server/mail.js`, `server/agentmail.js` | Mailbox ingestion |
| `server/parser.js`, `server/*-parser.js`, `server/email-*.js` | Email normalization, parcel fields and deadlines |
| `server/store.js`, `server/parcel-state.js` | SQLite storage and status changes |
| `shared/location.js` | Pickup grouping used by the browser and server |
| `tests/` | Synthetic messages and isolated integration tests |

## Local workflow

Use Node.js 24 or later. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run dev
```

The default development address is `http://localhost:4173`. The app serves its own API and Vite frontend. Use `/?demo=1` for screenshots. For a different port, change both the port and origin, for example `PORT=4180 APP_ORIGIN=http://localhost:4180 npm run dev`. Stop the local process before running a different server on the same port.

## Contributing parser changes

1. Write a minimal synthetic email in a focused test. Preserve the wording and spacing needed to reproduce the case. Invent names, addresses, order numbers, tracking numbers and codes. Use `example.test` for recipients.
2. Test the positive case and a similar message that must stay unclassified. Verify date precision, direction, duplicate handling and the effect of older events where applicable.
3. Run the relevant test file with `node --test tests/parser.test.js`, then the full suite and build. For UI changes also check the phone demo and the [pickup pass reference](../design-qa.md).

## Before pushing

Check `git status -sb`, `git diff --cached --stat` and `git diff --cached --check`. Review staged text, image contents and Git author metadata. Use a privacy-preserving commit email if appropriate. Keep runtime files, credentials, exported messages and personal deployment notes outside the repository. Review the full history with a redacting secret scanner before sharing a repository. Automated scans can miss personal data.

## Release checks

Use a fresh, full clone so the checks cover the remote branches and tags. Run the local workflow above, then check the dependencies and Git history with [npm audit](https://docs.npmjs.com/cli/v11/commands/npm-audit/) and [Gitleaks](https://github.com/gitleaks/gitleaks).

```sh
npm audit
npm audit --omit=dev
git fsck --full
gitleaks git --log-opts="--all" --redact=100 .
```

Compare the local refs with `git ls-remote --refs origin`. Review author and committer identities, commit messages, deleted files and image metadata privately. Check screenshots against the demo. Avoid pasting personal information or scanner output into public issues.

The production build includes notices for the bundled JavaScript packages in `dist/third-party-licenses.md` and the DM Sans font in `dist/dm-sans-license.txt`. Keep both files with the frontend when distributing it.
