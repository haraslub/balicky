# Balíčky visual checks

| Pickup pass | Místa |
| --- | --- |
| ![Pickup pass](docs/pickup-pass/browser.png) | ![Parcels grouped by address](docs/pickup-pass/places.png) |
| Balíčky | Nastavení |
| ![Parcels grouped by status](docs/pickup-pass/parcels.png) | ![Settings](docs/pickup-pass/settings.png) |

These captures use fictional parcels at 390 × 844. The [original concept](docs/pickup-pass/reference.png) inspired the pass. The three tabs stay visible throughout the app.

## Reproduce the flow

1. [Run the demo](README.md#try-it-locally) at phone width. The first ready pickup opens as a pass. Before 18:00 Prague time, the first deadline reads **Dnes do 18:00**. Later in the day the sample rolls forward.
2. Copy the code and check that the clipboard contains six digits without display spacing. Swipe or press the arrow keys to move between passes. Check the same-address hint and a date-only deadline.
3. Tap **Místa**. Two lockers share one address. Another stop appears below, followed by three parcels without addresses. Open a pickup, then open its details with the three dots.
4. Tap **Balíčky**. Check the three ready parcels, one shipment to send and two parcels in transit. Confirm a pickup. Expand **Vyřízené**, open the parcel and select **Vrátit vyzvednutí**. Reload to reset the demo.
5. Open **Nastavení** and expand each section. The demo describes account features without connecting to a mailbox. Test changes only in a separate disposable installation.

Check a 320 × 568 phone and a desktop as well. The smallest screens omit the decorative locker and page dots to keep the confirmation button above the tabs. Verify long labels, missing codes and empty lists. Use only synthetic data in screenshots.
