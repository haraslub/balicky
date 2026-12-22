# Project status

Balíčky is a self-hosted application for one household. Its supported setup uses Node.js 24, a single web process, SQLite and an HTTPS reverse proxy. The [installation guide](deploy.md) covers Docker Compose. See [operations](operations.md) for storage, restore and optional identity integrations.

## What to verify on a new installation

- Open the demo and check the pickup pass on a phone.
- Sign in through HTTPS and verify the configured mailbox can read INBOX.
- Forward a recent notice and compare its parcel details with the source.
- Send a test notification to each device.
- Restore an encrypted backup in isolation and compare the parcel count.

Carrier templates and mail forwarding rules vary. A passing test suite checks the included examples. It cannot confirm delivery from a particular mailbox or notification service. Keep your deployment records and any unresolved incidents in a private operations log.
