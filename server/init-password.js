// Initial setup for a fresh Compose volume, before the web server starts.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { dataDir, passwordHash } from "./config.js";

async function initialize() {
  if (!process.stdin.isTTY)
    throw new Error("Run setup in an interactive terminal.");
  // Keep the terminal in edit mode, but discard its echo, including on redraw.
  const input = createInterface({
    input: process.stdin,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
    terminal: true,
    historySize: 0,
  });
  const ask = async (label) => {
    process.stdout.write(label);
    const value = await input.question("");
    process.stdout.write("\n");
    return value;
  };
  try {
    const password = await ask("New household password (12–128 characters): ");
    if (password.length < 12 || password.length > 128)
      throw new Error("Use 12 to 128 characters.");
    if (password !== (await ask("Repeat password: ")))
      throw new Error("Passwords do not match.");
    // Refuse to replace an existing configuration, including a concurrent setup.
    writeFileSync(
      join(dataDir, "config.json"),
      JSON.stringify({
        passwordHash: passwordHash(password),
      }),
      { flag: "wx", mode: 0o600 },
    );
    console.log("Household password configured.");
  } finally {
    input.close();
  }
}

initialize().catch((error) => {
  console.error(
    error.code === "EEXIST"
      ? "Configuration already exists. Nothing was changed."
      : error.message,
  );
  process.exitCode = 1;
});
