import { restoreBackup } from "./backup.js";
const [archive, key, destination] = process.argv.slice(2);
if (!archive || !key || !destination) {
  console.error(
    "Usage: node server/restore-backup.js ARCHIVE KEY_FILE NEW_DIRECTORY",
  );
  process.exit(1);
}
try {
  const result = restoreBackup(archive, key, destination);
  console.log(
    `Restored and verified ${result.parcelCount} parcels into ${destination}.`,
  );
} catch {
  console.error(
    "Restore failed; destination must be new, key correct and archive intact.",
  );
  process.exit(1);
}
