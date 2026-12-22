# Balíčky

A self-hosted parcel inbox for households that receive Czech delivery emails. Forward shipping notices to a dedicated mailbox and see **where to go, when to get there and which code to enter**. The interface is in Czech. Dates use the Europe/Prague time zone.

[Try it locally](#try-it-locally) · [Deploy with Docker and HTTPS](docs/deploy.md) · [Connect a mailbox](docs/deploy.md#5-connect-a-mailbox) · [Back up and restore](docs/operations.md)

<img src="docs/pickup-pass/browser.png" width="270" alt="Demo pickup pass showing a locker, address, deadline, copyable code and next parcel">

## How it works

1. **Receive a notice.** The app reads a dedicated IMAP inbox every two minutes, or listens for AgentMail events. It leaves the original messages and their read flags alone.
2. **Plan a pickup.** Ready parcels are grouped by address. On phones, swipe through pickup passes or tap **Balíčky** to return to the list. Tap the address to open Google Maps or the three dots to see the source email.
3. **Confirm collection.** **Potvrdit vyzvednutí** marks the displayed parcel as collected. The list also offers a group action at shared stops. A later carrier confirmation takes precedence over a manual change.

| Czech label | What you can do |
| --- | --- |
| Vyzvednout | Find incoming parcels ready for collection |
| Odeslat | Check outgoing parcels that need shipping |
| Vše | See all active parcels, including those in transit |
| Ke kontrole | Review missing details and expired notices under the extra filters |
| Archiv | Revisit completed, returned and archived parcels |
| Nastavení | Manage mailbox access, family names and backups |
| Upozornění | Set arrival and deadline reminders on each device |

## Try it locally

Install [Node.js](https://nodejs.org/) 24 or later and run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Open [the demo](http://localhost:4173/?demo=1). It uses fictional parcels, requires no mailbox and resets changes on reload. The server still creates a local data directory. Use a fresh checkout for a disposable trial.

For a real local inbox, open [the sign-in page](http://localhost:4173/) on the server itself, choose a household password and [connect a mailbox](docs/deploy.md#5-connect-a-mailbox). For phone access away from the server, follow the [HTTPS deployment guide](docs/deploy.md).

## Coverage and limits

The parser handles common Czech notices from Zásilkovna/Packeta, Balíkovna, PPL, GLS, DPD, Allegro One, Vinted and Alza, plus selected merchant and DHL messages. Templates vary. Compare uncertain values with the original notice before relying on them.

- The app reads email. It cannot see SMS, PDF-only labels, carrier accounts or tracking events that never reach the mailbox.
- An expired deadline does not prove a pickup. A date without a time stays a date. Unknown details remain visible for review.
- The default installation shares one administrator password across the household. Anyone with it can read imported mail and pickup codes. [Review the data and access model](docs/operations.md) before inviting others.

## Development

Run `npm run dev` for local development and `npm test` for the test suite. See the [development guide](docs/workstation.md) for the source layout, test data rules and release checks.
