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

## Pickup codes on narrow screens

In a disposable checkout, try `888888`, `001234` and `WWMWMW012345` as the first demo pickup code in `server/demo.js`. Reload the demo after each change. At 393 px wide, the first code previously broke at the space between the two groups.

Check the pass and the details dialog at 320, 361, 393 and 430 px. The entire code must stay on one line without clipping or horizontal scrolling. Resize with the pass open, wait for the font to load, then switch from a long code to a short one. The short code should return to full size. Copying `001 234` from the pass should put `001234` on the clipboard.
