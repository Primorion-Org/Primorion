/** Primorion for the screen tests: its own database in a temporary folder, no AI connected. Never the operator's data. */
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { generateKeyPairSync, sign } from "node:crypto";
import { signedText } from "../../src/integrations/updates/updates.ts";
import { startServer } from "../../src/api/server.ts";
import { RealExecutor } from "../../src/core/runs/real-executor.ts";

const dir = mkdtempSync(path.join(tmpdir(), "harness-telas-"));
for (const name of ["alfa", "beta"]) mkdirSync(path.join(dir, name));
const real = new RealExecutor({ evidencePath: path.join(dir, "nenhuma.json"), workspacesPath: path.join(dir, "trabalho"), claude: () => null, codex: () => null });
/** What the screen asked to open. Nothing is opened for real, and VS Code is "not installed". */
export const opened: (readonly [string, string])[] = [];
/** The repository of the updates, in memory. `version` empty: no internet. */
export const published = { version: "", good: true, opened: [] as string[] };
const owner = generateKeyPairSync("ed25519"), exe = Buffer.from("instalador");
const updates = {
  key: owner.publicKey.export({ type: "spki", format: "pem" }) as string,
  source: {
    tags: async () => { if (!published.version) throw new Error("Could not resolve host"); return `x\trefs/tags/instalador/v${published.version}`; },
    fetch: async (version: string) => ({ installer: exe, signature: sign(null, signedText(published.good ? version : "0.0.1", exe), owner.privateKey).toString("base64"), notes: "**Novo:** exemplo de novidade" }),
  },
};
const VERSION = (JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string; teste?: number }), BUILD = VERSION.version + (VERSION.teste ? `-teste.${VERSION.teste}` : "");
/** As after the person closed the box of the version. The test of that box asks for it again. */
export const start = async (port = 0, database = "telas", wholeState = true) => { const server = await open(port, database, wholeState); await fetch(`${server.url}/api/settings`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` }, body: JSON.stringify({ seen: BUILD, read: BUILD }) }); return server; };
/** The state goes whole, because many tests change it on its way to the page. */
const open = (port: number, database: string, wholeState: boolean) => startServer({ port, wholeState, keyInPage: true, databasePath: path.join(dir, `${database}.sqlite`), real, open: async (target, at, file) => { opened.push([target, path.basename(file ?? at)]); return target !== "editor"; }, updates, onSettings: () => {}, onUpdate: file => { published.opened.push(path.basename(file)); }, choose: async () => path.join(dir, "beta") });
export const folder = (name: string) => path.join(dir, name);
