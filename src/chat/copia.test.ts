import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { hideIn } from "./copia.ts";

test("the settings of the project go to a conversation without the values of the passwords", async t => {
  const dir = mkdtempSync(path.join(tmpdir(), "copia-")); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(path.join(dir, "config"));
  const files: Record<string, string> = {
    "appsettings.json": '{\n  "ConnectionStrings": { "Loja": "Server=db;Database=loja;User Id=ana;Password=S3nhaForte99;" },\n  "Jwt": { "Secret": "k9XvQ2mLp8Rt4WzY" },\n  "Porta": 8080\n}\n',
    "application.properties": "spring.datasource.url=jdbc:mysql://db/loja\nspring.datasource.password=S3nhaForte99\nserver.port=8080\n",
    "config/database.yml": "production:\n  adapter: postgresql\n  password: S3nhaForte99\n",
    "docker-compose.yml": "services:\n  db:\n    environment:\n      POSTGRES_PASSWORD: S3nhaForte99\n",
    "src.ts": 'const password = readPassword("S3nhaForte99");\n',
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  execFileSync("git", ["init", "-q"], { cwd: dir }); execFileSync("git", ["add", "-A"], { cwd: dir });
  const done = await hideIn(dir), read = (name: string) => readFileSync(path.join(dir, name), "utf8");
  for (const name of Object.keys(files).slice(0, 4)) { assert.ok(!read(name).includes("S3nhaForte99") && !read(name).includes("k9XvQ2"), `${name}: ${read(name)}`); assert.ok(done.includes(name)); }
  assert.match(read("appsettings.json"), /Database=loja/); assert.match(read("application.properties"), /server\.port=8080/); JSON.parse(read("appsettings.json"));
  assert.equal(read("src.ts"), files["src.ts"], "code is not touched");
});
