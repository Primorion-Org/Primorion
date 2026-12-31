import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { wslProgram } from "../execution/codex/wsl.ts";
import { Awake } from "./acordado.ts";

test("the Linux of an AI stays open while the person talks to it, only then, and ends when asked", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-acordado-")), fake = path.join(dir, "wsl"), log = path.join(dir, "log"), real = wslProgram.file;
  writeFileSync(fake, `#!${process.execPath}\nrequire("fs").appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(" ") + "\\n"); setTimeout(() => {}, 60000);`); chmodSync(fake, 0o755); writeFileSync(log, ""); wslProgram.file = fake;
  try {
    let paused = false; const programs = { claude: "C:\\x\\claude.exe", codex: "wsl:Ubuntu:/usr/bin/codex", gemini: null, opencode: null };
    const awake = new Awake(() => programs, () => paused, 8, true), calls = async () => { for (let i = 0; i < 100 && !readFileSync(log, "utf8"); i++) await new Promise(r => setTimeout(r, 20)); return readFileSync(log, "utf8").trim().split("\n").filter(Boolean); };
    awake.touch("claude-code"); awake.touch("groq"); awake.touch(null); assert.equal(awake.running(), false, "a program of Windows opens no Linux");
    paused = true; awake.touch("codex"); assert.equal(awake.running(), false); paused = false;
    awake.touch("codex"); awake.touch("codex"); assert.equal(awake.running(), true); assert.deepEqual(await calls(), ["-d Ubuntu --exec /bin/sleep 480"], "once, however many messages");
    await awake.stop(); assert.equal(awake.running(), false);
    awake.touch("codex"); assert.equal(awake.running(), true); await awake.stop(true); awake.touch("codex"); assert.equal(awake.running(), false, "after the end nothing starts");
    assert.equal(new Awake(() => programs, () => false, 8, false).touch("codex"), undefined);
  } finally { wslProgram.file = real; }
});
