import test from "node:test";
import assert from "node:assert/strict";
import { importIssue } from "../server/import-health.js";
import { createStore } from "../server/store.js";
test("import diagnostics exclude marketing, bound storage and deduplicate failures", () => {
  assert.equal(importIssue({ subject: "Sleva na balíčky" }), null);
  assert.equal(importIssue({ subject: "Welcome" }), null);
  const s = createStore(":memory:");
  const issue = importIssue({
    subject: "Zásilka připravena",
    from: "test@example.com",
    messageId: "one",
  });
  s.recordImportIssue(issue);
  s.recordImportIssue(issue);
  assert.equal(s.importIssues().length, 1);
  for (let i = 0; i < 120; i++)
    s.recordImportIssue({ ...issue, id: String(i) });
  assert.equal(
    s.db.prepare("SELECT count(*) AS n FROM import_issues").get().n,
    100,
  );
  s.close();
});
