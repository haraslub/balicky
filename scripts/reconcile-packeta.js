import { DatabaseSync } from "node:sqlite";
import { reconcilePacketa } from "../server/reconcile.js";
const path = process.argv[2];
if (!path)
  throw new Error(
    "Usage: node scripts/reconcile-packeta.js DATABASE [--apply]; back up first",
  );
const db = new DatabaseSync(path);
try {
  console.log(
    JSON.stringify(
      reconcilePacketa(db, { apply: process.argv.includes("--apply") }),
    ),
  );
} finally {
  db.close();
}
