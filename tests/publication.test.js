import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

// A narrow regression check. Review screenshots and message contents separately.
test(
  "tracked examples exclude personal mailboxes and runtime files",
  {
    skip: !existsSync(".git") && "Source archive without Git metadata",
  },
  () => {
    const files = execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);
    const localFile =
      /(^|\/)(data|secrets|backups|recovery|run)\/|(^|\/)(\.npmrc|\.env(\..*)?|config\.json(\.tmp)?)$|\.(sqlite[\w-]*|db(-[\w-]+)?|env|pem|key|enc|eml|mbox|har|p12|pfx|bundle)$/i;
    const mailbox =
      /[\w.+-]+@(?:gmail\.com|icloud\.com|outlook\.com|seznam\.cz|yahoo\.com)\b/i;
    const problems = [];
    for (const path of files) {
      if (path !== ".env.example" && localFile.test(path)) problems.push(path);
      if (existsSync(path) && !path.endsWith(".png") && !localFile.test(path)) {
        if (mailbox.test(readFileSync(path, "utf8"))) problems.push(path);
      }
    }
    if (files.includes(".env.example")) {
      const example = readFileSync(".env.example", "utf8")
        .split(/\r?\n/)
        .filter((line) => line.trim() && !line.trim().startsWith("#"));
      if (
        example.length !== 1 ||
        example[0] !== "APP_ORIGIN=https://parcels.example.org"
      )
        problems.push(".env.example");
    }
    // Report only file names, never the addresses themselves.
    assert.deepEqual(problems, []);
  },
);
