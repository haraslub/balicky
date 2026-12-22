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
      /(^|\/)(data|secrets|backups|recovery|run)\/|(^|\/)(\.env(\..*)?|config\.json(\.tmp)?)$|\.(sqlite[\w-]*|db|pem|key|enc|eml|mbox|har|p12|pfx)$/i;
    const mailbox =
      /[\w.+-]+@(?:gmail\.com|icloud\.com|outlook\.com|seznam\.cz|yahoo\.com)\b/i;
    const problems = [];
    for (const path of files) {
      if (path !== ".env.example" && localFile.test(path)) problems.push(path);
      if (/\.(?:md|jsx?|ya?ml|html)$/i.test(path) && existsSync(path)) {
        if (mailbox.test(readFileSync(path, "utf8"))) problems.push(path);
      }
    }
    // Report only file names, never the addresses themselves.
    assert.deepEqual(problems, []);
  },
);
