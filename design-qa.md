# Pickup pass visual reference

| Design | Browser capture |
| --- | --- |
| ![Pickup pass concept](docs/pickup-pass/reference.png) | ![Pickup pass in the demo](docs/pickup-pass/browser.png) |

Both images show a fictional pickup followed by another locker at the same address. The browser capture uses a 390 × 844 viewport at a device scale factor of 1.

## Reproduce the view

1. [Run the demo](README.md#try-it-locally) at phone width. Open the first pass before 18:00 Prague time to see the same relative deadline. Later in the day the sample rolls forward.
2. Check that the code is readable on one line. Copy it and confirm the clipboard contains the six digits without display spacing.
3. Swipe, use the dots or press the arrow keys to change parcels. Check the same-address hint and a date-only deadline.
4. Tap **Místa**. The [places view](docs/pickup-pass/places.png) shows two lockers at one address, a separate stop and three parcels without an address. Tap a ready parcel for its pass and a parcel in transit for its details.
5. Open **Filtry** to check the detailed list. Return through **Místa**, confirm each pickup and check **Archiv**. Reload to reset the demo.

Also check a short phone viewport, a wider screen, long labels and missing fields. Very short screens omit the decorative locker to keep the action visible. Use synthetic data for every screenshot.
