import test from "node:test";
import assert from "node:assert/strict";
import {
  createAgentMailWorker,
  validateAgentMail,
} from "../server/agentmail.js";
import { createStore } from "../server/store.js";
const config = {
  agentmail: { inboxId: "parcels@example.test", apiKey: "fixture-secret" },
};
const message = {
  messageId: "mail-1",
  from: "info@ppl.cz",
  subject: "Zásilka",
  timestamp: new Date(),
  text: "Číslo zásilky: 1234567890\nZásilka připravena k vyzvednutí.",
};
test("AgentMail validates inbox read access, imports events and deduplicates recovery scans", async () => {
  const store = createStore(":memory:");
  let listedMessages = [message];
  let changes = 0,
    gets = 0;
  const handlers = {};
  const socket = {
    on: (name, fn) => (handlers[name] = fn),
    connect() {
      handlers.open();
      handlers.message({ type: "subscribed" });
    },
    sendSubscribe(v) {
      assert.deepEqual(v.inboxIds, [config.agentmail.inboxId]);
    },
    close() {},
  };
  const factory = () => ({
    inboxes: {
      get: async () => ({}),
      messages: {
        list: async () => ({ messages: listedMessages }),
        get: async (_inbox, id) => {
          gets++;
          return listedMessages.find((m) => m.messageId === id);
        },
      },
    },
    websockets: { connect: async () => socket },
  });
  await validateAgentMail(config.agentmail, factory);
  const worker = createAgentMailWorker(
    store,
    () => config,
    () => {
      changes++;
    },
    factory,
  );
  try {
    await worker.restart();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(worker.state().connected, true);
    assert.equal(store.list().length, 1);
    await worker.sync();
    assert.equal(gets, 1);
    assert.ok(changes > 0);
    listedMessages = [
      message,
      {
        ...message,
        messageId: "mail-2",
        text: message.text.replace("1234567890", "9999999999"),
      },
    ];
    handlers.message({ type: "event", event_type: "message.received" });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(
      store.list().length,
      2,
      "raw provider event triggers import without polling",
    );
    handlers.close();
    assert.equal(worker.state().connected, false);
  } finally {
    worker.stop();
    store.close();
  }
});
test("failed message import is retried without exposing credentials or provider errors", async () => {
  const store = createStore(":memory:");
  let fail = true;
  const factory = () => ({
    inboxes: {
      messages: {
        list: async () => ({ messages: [message] }),
        get: async () => {
          if (fail) throw new Error("fixture-secret");
          return {
            ...message,
            text: undefined,
            html: "<p>" + message.text + "</p>",
          };
        },
      },
    },
  });
  const worker = createAgentMailWorker(
    store,
    () => config,
    () => {},
    factory,
  );
  try {
    assert.equal((await worker.sync()).error, true);
    assert.equal(store.list().length, 0);
    assert.ok(worker.state().error);
    assert.ok(!JSON.stringify(worker.state()).includes("fixture-secret"));
    fail = false;
    assert.equal((await worker.sync()).ok, true);
    assert.equal(store.list().length, 1);
    assert.equal(worker.state().error, null);
  } finally {
    worker.stop();
    store.close();
  }
});

test("validation requires message access without extra inbox metadata permissions", async () => {
  await validateAgentMail(config.agentmail, () => ({
    inboxes: {
      get: async () => {
        throw new Error("metadata forbidden");
      },
      messages: { list: async () => ({ messages: [] }) },
    },
  }));
});
test("connection diagnostics expose safe categories only", async () => {
  const { agentMailConnectionError } = await import("../server/agentmail.js");
  for (const statusCode of [401, 403, 404, 429, 500, undefined]) {
    const result = agentMailConnectionError({
      statusCode,
      message: "secret-key",
      body: { token: "secret-key" },
    });
    assert.ok(!JSON.stringify(result).includes("secret-key"));
    assert.ok(result.error.length > 30);
  }
});

test("WebSocket transport sends header authentication and inbox subscription, then delivers events", async () => {
  const { agentMailSocket } = await import("../server/agentmail.js");
  const { EventEmitter } = await import("node:events");
  let transport, received;
  class FakeSocket extends EventEmitter {
    constructor(url, options) {
      super();
      transport = this;
      assert.equal(url, "wss://ws.agentmail.to/v0");
      assert.equal(options.headers.Authorization, "Bearer fixture-key");
    }
    send(value) {
      assert.deepEqual(JSON.parse(value), {
        type: "subscribe",
        inbox_ids: ["fixture@example.test"],
      });
    }
    terminate() {
      this.emit("close", 1000);
    }
  }
  const socket = agentMailSocket("fixture-key", FakeSocket);
  socket.on("open", () =>
    socket.sendSubscribe({ inboxIds: ["fixture@example.test"] }),
  );
  socket.on("message", (value) => (received = value.type));
  socket.connect();
  transport.emit("open");
  transport.emit("message", Buffer.from('{"type":"subscribed"}'));
  assert.equal(received, "subscribed");
  socket.close();
});

test("oversized and malformed AgentMail messages never block the next notice", async () => {
  const store = createStore(":memory:");
  let gets = 0;
  const big = {
    ...message,
    messageId: "too-big",
    text: "á".repeat(1024 * 1024 + 1),
  };
  const messages = [
    big,
    { ...message, messageId: "no-time", timestamp: "invalid" },
    { ...message, messageId: "bad-text", text: {} },
    message,
  ];
  const worker = createAgentMailWorker(
    store,
    () => config,
    () => {},
    () => ({
      inboxes: {
        messages: {
          list: async () => ({ messages }),
          get: async (_, id) => {
            gets++;
            return messages.find((m) => m.messageId === id);
          },
        },
      },
    }),
  );
  try {
    await worker.sync();
    assert.equal(store.meta.get("lastSync").ignored, 3);
    await worker.sync();
    assert.equal(gets, 4);
    assert.equal(store.importIssues().length, 3);
    const reasons = store
      .importIssues()
      .map((issue) => issue.reason)
      .join(" ");
    assert.match(reasons, /2 MB/);
    assert.match(reasons, /čas přijetí/);
    assert.match(reasons, /neplatný formát/);
    assert.equal(store.list().length, 1);
    assert.equal(worker.state().error, null);
  } finally {
    worker.stop();
    store.close();
  }
});
