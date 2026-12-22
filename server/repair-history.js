import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AgentMailClient } from "agentmail";
import { parseAgentMessage } from "./agentmail.js";
import { withFamily } from "./family.js";
import { createStore } from "./store.js";
import { repairHistory } from "./history-repair.js";
import { hash } from "./parser.js";

export function previewDatabase(source) {
  const { db } = createStore(":memory:");
  source.exec("BEGIN");
  try {
    for (const table of ["parcels", "messages", "import_issues"]) {
      const columns = source
        .prepare("SELECT * FROM " + table)
        .columns()
        .map((c) => c.name);
      const insert = db.prepare(
        "INSERT INTO " +
          table +
          " VALUES (" +
          columns.map(() => "?").join(",") +
          ")",
      );
      for (const row of source.prepare("SELECT * FROM " + table).iterate())
        insert.run(...columns.map((c) => row[c]));
    }
  } finally {
    source.exec("ROLLBACK");
  }
  return db;
}

export async function skippedOrders(db, config, client) {
  const { inboxId } = config.agentmail;
  const known = new Set(
    db
      .prepare("SELECT json_extract(data,'$.messageId') AS id FROM messages")
      .all()
      .map((r) => r.id),
  );
  const seen = db.prepare("SELECT 1 FROM metadata WHERE key=?");
  const events = [];
  let pageToken;
  do {
    const page = await client.inboxes.messages.list(inboxId, {
      limit: 100,
      pageToken,
    });
    for (const m of page.messages) {
      if (
        known.has(m.messageId) ||
        !seen.get(
          "agentmail:" + hash(inboxId) + ":message:" + hash(m.messageId),
        ) ||
        !/^(?:připraveno (?:na pobočce|k vyzvednutí na AlzaDrive)|objednávka .*byla zrušena)/i.test(
          m.subject || "",
        )
      )
        continue;
      const message = await client.inboxes.messages.get(inboxId, m.messageId);
      const parsed = parseAgentMessage(message);
      if (parsed?.carrier === "Alza") events.push(withFamily(parsed, config));
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return events;
}

async function main(args) {
  if (args.some((arg) => !["--apply", "--agentmail"].includes(arg)))
    throw new Error();
  const dir = process.env.DATA_DIR || "data";
  const path = join(dir, "parcels.sqlite");
  const source = new DatabaseSync(path, { readOnly: true });
  const apply = args.includes("--apply");
  let events = [];
  if (args.includes("--agentmail")) {
    const config = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
    events = await skippedOrders(
      source,
      config,
      new AgentMailClient({
        apiKey: config.agentmail.apiKey,
        timeoutInSeconds: 20,
      }),
    );
  }
  const db = apply ? new DatabaseSync(path) : previewDatabase(source);
  source.close();
  try {
    console.log(apply ? "Applied" : "Preview only", repairHistory(db, events));
  } finally {
    db.close();
  }
}

if (import.meta.main)
  main(process.argv.slice(2)).catch(() => {
    console.error(
      "Repair failed. Check the data directory, database and mailbox connection.",
    );
    process.exitCode = 1;
  });
