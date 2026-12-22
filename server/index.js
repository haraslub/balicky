import { createApp } from "./app.js";
import { existsSync, unlinkSync, chmodSync } from "node:fs";
import { createServer } from "node:http";
import { readConfig } from "./config.js";
const {
  app,
  port,
  host,
  origin,
  socketPath,
  trustedRequests,
  store,
  mail,
  remind,
  protect,
  agentmail,
  streams,
} = await createApp();
let socketServer;
if (socketPath) {
  if (existsSync(socketPath)) unlinkSync(socketPath);
  socketServer = createServer((req, res) => {
    trustedRequests.add(req);
    app(req, res);
  });
  await new Promise((resolve, reject) => {
    socketServer.once("error", reject);
    socketServer.listen(socketPath, () => {
      chmodSync(socketPath, 0o600);
      resolve();
    });
  });
}
const server = app.listen(port, host, () => console.log(`Balíčky: ${origin}`));
const syncTimer = setInterval(() => {
  if (!readConfig().agentmail) void mail.sync();
}, 120000);
const reminderTimer = setInterval(
  () =>
    void remind().catch((e) =>
      console.error("Reminder worker failed:", e.name),
    ),
  60000,
);
const protectionTimer=setInterval(()=>void protect(),3600000);
void protect();
if (readConfig().agentmail) void agentmail.restart();
else void mail.sync();
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    clearInterval(syncTimer);
    clearInterval(reminderTimer);
    clearInterval(protectionTimer);
    agentmail.stop();
    for (const response of streams) response.end();
    socketServer?.close();
    server.close(() => {
      store.close();
      process.exit(0);
    });
  });
