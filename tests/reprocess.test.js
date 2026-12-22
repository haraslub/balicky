import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../server/store.js";
import { parseParcelEmail } from "../server/parser.js";
import { previewReprocess, selectedCorrections } from "../server/reprocess.js";
const input = {
  from: "sluzebnicek@alza.cz",
  subject: "Připraveno v AlzaBoxu / Obj. č. 9000000002",
  text: "Kód pro vyzvednutí 123 456\nMísto vyzvednutí: AlzaBox Testov",
  receivedAt: "2026-10-01T05:00:00Z",
};
test("reprocessing previews selected corrections and preserves manual completion and sharing", () => {
  const s = createStore(":memory:");
  const event = parseParcelEmail(input);
  s.ingest({ ...event, pickupCode: null, location: null });
  const id = s.list()[0].id;
  s.updateDetails(id, {
    owner: "Sam",
    sharedWith: ["Alex"],
    collected: true,
  });
  const before = s.list()[0];
  const preview = previewReprocess(before, s.messages(id));
  assert.deepEqual(
    preview.changes.map((c) => c.field),
    ["pickupCode", "location"],
  );
  assert.equal(s.list()[0].pickupCode, null);
  assert.equal(selectedCorrections(preview, ["status"]), null);
  s.updateExtraction(id, selectedCorrections(preview, ["pickupCode"]));
  const after = s.list()[0];
  assert.equal(after.pickupCode, "123456");
  assert.equal(after.location, null);
  assert.equal(after.status, "collected");
  assert.deepEqual(after.manualPickup, before.manualPickup);
  assert.deepEqual(after.sharedWith, ["Alex"]);
  assert.equal(after.owner, "Sam");
  assert.equal(s.list().length, 1);
  assert.notEqual(previewReprocess(after, s.messages(id)).token, preview.token);
  s.close();
});
test("legacy Alza messages can be replayed and other order identities are ignored", () => {
  const event = parseParcelEmail(input);
  delete event.parserInput;
  const parcel = {
    ...event,
    carrier: "Alza",
    pickupCode: null,
    location: null,
  };
  assert.equal(previewReprocess(parcel, [event]).proposed.pickupCode, "123456");
  assert.equal(
    previewReprocess({ ...parcel, tracking: "9999999999" }, [event]).changes
      .length,
    0,
  );
});

test("reprocess API enforces admin access, stale previews and selected-field application", async (t) => {
  const { default: express } = await import("express");
  const { registerParcelRoutes } = await import("../server/parcel-routes.js");
  const s = createStore(":memory:");
  const event = parseParcelEmail(input);
  s.ingest({ ...event, pickupCode: null });
  const id = s.list()[0].id;
  const app = express();
  app.use(express.json());
  registerParcelRoutes(app, {
    store: s,
    visible: () => true,
    viewer: (req) => ({ admin: req.headers["x-test-admin"] === "yes" }),
    readConfig: () => ({ family: [] }),
    changed: async () => {},
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    s.close();
  });
  const request = (body) =>
    fetch(
      `http://127.0.0.1:${server.address().port}/api/parcels/${id}/reprocess`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-admin": "yes" },
        body: JSON.stringify(body),
      },
    );
  const denied = await fetch(
    `http://127.0.0.1:${server.address().port}/api/parcels/${id}/reprocess`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "preview" }),
    },
  );
  assert.equal(denied.status, 403);
  const preview = await (await request({ action: "preview" })).json();
  assert.equal(s.list()[0].pickupCode, null);
  assert.equal(
    (await request({ action: "apply", token: "stale", fields: ["pickupCode"] }))
      .status,
    409,
  );
  assert.equal(
    (
      await request({
        action: "apply",
        token: preview.token,
        fields: ["owner"],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request({
        action: "apply",
        token: preview.token,
        fields: ["pickupCode"],
      })
    ).status,
    200,
  );
  assert.equal(s.list()[0].pickupCode, "123456");
  assert.equal(s.list()[0].status, "ready");
  assert.equal(s.list().length, 1);
});

test("empty retention records are skipped without losing corrections from retained notices", () => {
  const event = parseParcelEmail(input);
  const removed = { ...event, parserInput: undefined, sourceText: null };
  const p = { ...event, pickupCode: null };
  assert.deepEqual(previewReprocess(p, [removed]).changes, []);
  assert.equal(
    previewReprocess(p, [removed, event]).proposed.pickupCode,
    "123456",
  );
});

test("repair leaves a purged Alza record intact and still repairs a second order", async () => {
  const { repairHistory } = await import("../server/history-repair.js");
  const store = createStore(":memory:");
  const earlier = store.ingest(parseParcelEmail(input)).parcel;
  store.db.prepare("UPDATE messages SET imported_at=?").run("2020-01-01");
  assert.equal(store.purgeEmailContent(30, new Date("2026-01-01")), 1);
  const latest = parseParcelEmail({
    ...input,
    subject: input.subject.replace("9000000002", "9000000003"),
    text: "Vyzvedněte do 2. 10. 2026 v 17:00.",
  });
  const later = store.ingest({
    ...latest,
    deadline: null,
    deadlineEvidence: null,
    deadlinePrecision: null,
  }).parcel;
  assert.equal(repairHistory(store.db).deadlines, 1);
  assert.deepEqual(
    store.list().find((p) => p.id === earlier.id),
    earlier,
  );
  assert.equal(
    store.list().find((p) => p.id === later.id).deadline,
    latest.deadline,
  );
  store.close();
});
