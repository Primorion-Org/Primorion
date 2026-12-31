import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { detectTests } from "./test-commands.ts";

const guess = (files: Record<string, string>) => {
  const dir = mkdtempSync(path.join(tmpdir(), "harness-guess-"));
  try { for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text); return detectTests(dir).map(p => p.commands); } finally { rmSync(dir, { recursive: true, force: true }); }
};
test("tests are guessed from what is in the folder", () => {
  assert.deepEqual(guess({ "README.md": "x" }), []);
  assert.deepEqual(guess({ "Api.sln": "" }), [["dotnet build", "dotnet test"]]);
  assert.deepEqual(guess({ "package.json": '{"scripts":{"test":"node --test"}}', "package-lock.json": "{}" }), [["npm ci", "npm test"]]);
  assert.deepEqual(guess({ "package.json": '{"scripts":{"test":"vitest"}}', "pnpm-lock.yaml": "" }), [["pnpm install --frozen-lockfile", "pnpm test"]]);
  assert.deepEqual(guess({ "package.json": '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}' }), [["npm install", "npm test"]], "the placeholder of npm init proves nothing");
  assert.deepEqual(guess({ "package.json": "{quebrado" }), []);
  assert.deepEqual(guess({ "requirements.txt": "pytest==8\n", "go.mod": "module x" }), [["python -m pytest"], ["go vet ./...", "go test ./..."]]);
  assert.deepEqual(detectTests("/nao/existe"), []);
});
test("the script of the tests is found by the name that it has, and the folders inside count too", () => {
  const js = (scripts: object) => guess({ "package.json": JSON.stringify({ scripts }), "tsconfig.json": "{}", "package-lock.json": "{}" });
  assert.deepEqual(js({ start: "x", testar: "node scripts/testar.mjs", "testar:telas": "playwright test" }), [["npm ci", "npm run testar"]]);
  assert.deepEqual(js({ check: "a", tests: "b" }), [["npm ci", "npm run tests"]]);
  const dir = mkdtempSync(path.join(tmpdir(), "harness-guess-"));
  try {
    mkdirSync(path.join(dir, "programa")); mkdirSync(path.join(dir, "node_modules")); writeFileSync(path.join(dir, "programa", "Cargo.toml"), ""); writeFileSync(path.join(dir, "node_modules", "Cargo.toml"), "");
    writeFileSync(path.join(dir, "package.json"), '{"scripts":{"start":"x"}}');
    assert.deepEqual(detectTests(dir), [{ language: "Rust, em programa", commands: ["cargo test --manifest-path programa/Cargo.toml"] }, { language: "JavaScript", commands: ["npm install", "npm test"], first: true }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
