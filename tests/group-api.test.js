import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createStore } from "../server/store.js";
import { registerParcelRoutes } from "../server/parcel-routes.js";
test("group API rejects hidden, stale and different-address packages before updating any", async (t) => {
  const s = createStore(":memory:");
  const add = (tracking, location, owner = "Alex") =>
    s.ingest({
      fingerprint: tracking,
      tracking,
      carrier: "PPL",
      direction: "incoming",
      directionExplicit: true,
      status: "ready",
      receivedAt: "2026-01-01",
      location,
      owner,
    }).parcel;
  const a = add("a", "PPL Box, Main 1, Prague"),
    b = add("b", "AlzaBox, Main 1, Prague"),
    hidden = add("h", "Box, Main 1, Prague", "Owner"),
    other = add("c", "Box, Main 2, Prague");
  const app = express();
  app.use(express.json());
  registerParcelRoutes(app, {
    store: s,
    visible: (_req, p) => p.owner === "Alex",
    viewer: () => ({ admin: false }),
    readConfig: () => ({}),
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
      `http://127.0.0.1:${server.address().port}/api/parcels/collect-group`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  assert.equal(
    (await request({ action: "collect", ids: [a.id, hidden.id] })).status,
    404,
  );
  assert.equal(s.list().find((p) => p.id === a.id).status, "ready");
  assert.equal(
    (await request({ action: "collect", ids: [a.id, other.id] })).status,
    409,
  );
  assert.equal(
    (await request({ action: "collect", ids: [a.id, a.id] })).status,
    400,
  );
  const expired = add("expired", a.location);
  s.updateExtraction(expired.id, {
    deadline: "2000-01-01T10:00:00Z",
    deadlinePrecision: "time",
  });
  assert.equal(
    (await request({ action: "collect", ids: [a.id, expired.id] })).status,
    409,
  );
  const response = await request({ action: "collect", ids: [a.id, b.id] });
  assert.equal(response.status, 200);
  const batch = await response.json();
  assert.equal(batch.ids.length, 2);
  assert.equal(
    (await request({ action: "collect", ids: [a.id, b.id] })).status,
    409,
  );
  const undo = await request({ ...batch, action: "undo" });
  assert.equal(undo.status, 200);
  assert.equal((await undo.json()).ids.length, 2);
  assert.equal(s.list().find((p) => p.id === a.id).status, "ready");
});

test("Done is reversible, scoped to visible parcels and rejects a stale or mixed patch", async (t) => {
  const s = createStore(":memory:");
  const { parcel } = s.ingest({
    carrier: "PPL",
    tracking: "TEST123",
    subject: "Zásilka",
    title: "Test parcel",
    fingerprint: "a",
    direction: "incoming",
    status: "unknown",
    receivedAt: "2026-04-04",
  });
  const app = express();
  app.use(express.json());
  registerParcelRoutes(app, {
    store: s,
    visible: (req) => !req.headers.hidden,
    viewer: () => ({ admin: false }),
    changed: async () => {},
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    s.close();
  });
  const patch = async (body, hidden = false) =>
    (
      await fetch(
        `http://127.0.0.1:${server.address().port}/api/parcels/${parcel.id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            ...(hidden ? { hidden: "1" } : {}),
          },
          body: JSON.stringify(body),
        },
      )
    ).status;
  const done = { done: true, lastEventAt: parcel.lastEventAt };
  assert.equal(await patch(done, true), 404);
  assert.equal(await patch({ ...done, owner: "Alex" }), 400);
  assert.equal(await patch({ ...done, lastEventAt: "2026-04-01" }), 409);
  assert.equal(await patch(done), 200);
  assert.ok(s.list()[0].manualDoneAt);
  assert.equal(await patch({ ...done, done: false }), 200);
  assert.deepEqual(s.list()[0], parcel);
});

test("an obsolete pass cannot claim a pickup or undo an email confirmation", async (t) => {
  const store = createStore(":memory:");
  const event = {
    carrier: "PPL",
    tracking: "TEST456",
    status: "ready",
    receivedAt: "2026-04-04",
    fingerprint: "open",
  };
  const { parcel } = store.ingest(event);
  const app = express();
  app.use(express.json());
  registerParcelRoutes(app, {
    store,
    visible: () => true,
    viewer: () => ({ admin: true }),
    changed: async () => {},
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    store.close();
  });
  const patch = async (body) =>
    (
      await fetch(
        `http://127.0.0.1:${server.address().port}/api/parcels/${parcel.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lastEventAt: parcel.lastEventAt, ...body }),
        },
      )
    ).status;
  assert.equal(await patch({ done: true }), 200);
  assert.equal(await patch({ collected: true }), 409);
  assert.equal(await patch({ done: false }), 200);
  assert.equal(
    await patch({ collected: true, lastEventAt: "2026-04-03" }),
    409,
  );
  assert.equal(await patch({ collected: true }), 200);
  const undo = { collected: false, pickupAt: store.list()[0].manualPickup.at };
  assert.equal(await patch({ ...undo, pickupAt: "old" }), 409);
  assert.equal(await patch(undo), 200);
  assert.equal(await patch({ collected: true }), 200);
  store.ingest({
    ...event,
    status: "collected",
    receivedAt: "2026-04-05",
    fingerprint: "closed",
  });
  assert.equal(await patch(undo), 409);
  assert.equal(store.list()[0].status, "collected");
});
