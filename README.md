# Balíčky

A self-hosted parcel inbox for households that receive Czech delivery emails. Forward shipping notices to a dedicated mailbox and see **where to go, when to get there and which code to enter**. The interface is in Czech. Dates use the Europe/Prague time zone.

[Try it locally](#try-it-locally) · [Deploy with Docker and HTTPS](docs/deploy.md) · [Connect a mailbox](docs/deploy.md#5-connect-a-mailbox) · [Back up and restore](docs/operations.md)

<img src="docs/pickup-pass/browser.png" width="270" alt="Demo pickup pass showing a locker, address, deadline, copyable code and next parcel">
<img src="docs/pickup-pass/places.png" width="270" alt="Místa groups six fictional parcels by address and lists those without an address last">

## How it works

1. **Receive a notice.** The app reads a dedicated IMAP inbox every two minutes, or listens for AgentMail events. It leaves the original messages and their read flags alone.
2. **Plan a pickup.** On phones, the first ready parcel opens as a pass. Swipe between passes or use the three tabs below. Tap a ready parcel to open its pass and the three dots for details.
3. **Confirm collection.** **Potvrdit vyzvednutí** marks the displayed parcel as collected. For several ready pickups at one address, use the confirmation button under that stop in **Místa**. Group confirmation is unavailable in the demo.

| Tab | What you can do |
| --- | --- |
| Místa | Plan stops by address, starting with the earliest pickup deadline. Tap an address for Google Maps. Parcels without an address appear last. |
| Balíčky | Find pickups, outgoing parcels, shipments in transit and notices needing review. Expand **Bez aktualizace** for older notices or **Vyřízené** for completed and archived parcels. |
| Nastavení | Set reminders on this device. Administrators can also connect email, assign family members and manage backups. |

After 14 days without a new message, inactive parcels move to **Bez aktualizace**. Current pickups and shipments you still need to send stay visible. A late email can bring a parcel back. If you already handled it, open its details and select **Označit jako hotové**. This moves the parcel to **Vyřízené** and stops reminders. Select **Zrušit označení jako hotové** there to undo it. The original delivery status stays on record.

[See all three tabs and the pickup pass](design-qa.md)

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

## License

Balíčky is available under the [MIT License](LICENSE). Third-party libraries, icons and fonts retain their own licenses. The frontend build includes [their notices](docs/workstation.md#release-checks).
