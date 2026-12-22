const fold = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function pickupPlace(location) {
  if (!location) return null;
  const clean = location.replace(/\s*(?:Mapa:|\[|Otevírací doba:).*$/i, "").replace(/\s+/g, " ").trim();
  // Require a street/house number and town. Carrier/box labels are not address identity.
  const address = clean.match(/,\s*([^,]+?\s+\d+(?:\s*\/\s*\d+)?),\s*(.+)$/);
  if (address) {
    const street = address[1].trim().replace(/\s*\/\s*/g, "/");
    const town = address[2].replace(/\b\d{3}\s?\d{2}\b/g, "").replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (town) return { key: "address:" + fold(street + "|" + town), label: street + ", " + town, box: clean.split(",")[0].trim() };
  }
  return { key: "location:" + fold(clean), label: clean, box: clean };
}
