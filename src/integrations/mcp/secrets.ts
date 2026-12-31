/**
 * Where the keys of the MCPs are kept: one file for each, in the folder of the data and out of the database, so that no backup, exported item or
 * report ever takes them. On Windows each secret is sealed by Windows itself for this user (DPAPI): the file copied to another computer or read
 * by another user says nothing. Only the connection opens them, and nothing here gives one back to a screen.
 */
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { McpResult } from "../../catalog/mcps.ts";
import { reducedEnvironment } from "../../execution/supervisor/supervisor.ts";

export class SecretError extends Error {}
export type Seal = Readonly<{ seal: (text: string) => Promise<string>; open: (sealed: string) => Promise<string> }>;

/** The value goes in by the standard input and never by the command, where any program of the computer could read it. */
export const dpapiScript = (way: "Protect" | "Unprotect") => `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$given = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
$mine = [Text.Encoding]::UTF8.GetBytes('Primorion MCP')
$out = [System.Security.Cryptography.ProtectedData]::${way}($given, $mine, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Out.Write([Convert]::ToBase64String($out))`;
function dpapi(way: "Protect" | "Unprotect", base64: string): Promise<string> {
  const powershell = path.win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise((done, refuse) => {
    const child = execFile(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(dpapiScript(way), "utf16le").toString("base64")], { env: reducedEnvironment(), windowsHide: true, timeout: 30_000, encoding: "utf8", maxBuffer: 1024 * 1024 },
      // What went wrong is not repeated: it could quote the input.
      (error, stdout) => error || !/^[A-Za-z0-9+/]+=*$/.test(stdout.trim()) ? refuse(new SecretError(way === "Protect" ? "O Windows não conseguiu guardar a chave. Nada foi salvo." : "O Windows não abriu a chave guardada. Preencha de novo.")) : done(stdout.trim()));
    child.stdin!.on("error", () => { /* The answer above tells. */ });
    child.stdin!.end(base64);
  });
}
export const windowsSeal: Seal = {
  seal: async text => dpapi("Protect", Buffer.from(text, "utf8").toString("base64")),
  open: async sealed => Buffer.from(await dpapi("Unprotect", sealed), "base64").toString("utf8"),
};
const nowhere = async (): Promise<string> => { throw new SecretError("Por enquanto, o Primorion só guarda chaves no Windows, que tem um cofre próprio para isso."); };
export const systemSeal = (platform: string = process.platform): Seal => platform === "win32" ? windowsSeal : { seal: nowhere, open: nowhere };

type Kept = Readonly<{ schema: 1; values: Record<string, string>; sealed: string; keys: readonly string[]; result: McpResult | null }>;
export class McpVault {
  private readonly folder: string;
  private readonly seal: Seal;
  constructor(folder: string, seal: Seal) { this.folder = folder; this.seal = seal; }
  private file(id: string): string { if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new SecretError("MCP desconhecido."); return path.join(this.folder, `${id}.json`); }
  private read(id: string): Kept | null {
    try { const k = JSON.parse(readFileSync(this.file(id), "utf8")); return k?.schema === 1 ? k : null; } catch { return null; }
  }
  private write(id: string, kept: Kept): void {
    mkdirSync(this.folder, { recursive: true });
    const file = this.file(id), fresh = `${file}.novo`;
    writeFileSync(fresh, JSON.stringify(kept, null, 2), { mode: 0o600 }); renameSync(fresh, file);
  }
  /** What a screen may see: the values that are not secret and the names of the ones that are. */
  about(id: string): Readonly<{ values: Record<string, string>; keys: readonly string[]; result: McpResult | null }> | null {
    const k = this.read(id); return k && { values: k.values, keys: k.keys, result: k.result };
  }
  async keep(id: string, values: Record<string, string>, secrets: Record<string, string>): Promise<void> {
    const keys = Object.keys(secrets);
    this.write(id, { schema: 1, values, sealed: keys.length ? await this.seal.seal(JSON.stringify(secrets)) : "", keys, result: null });
  }
  async secrets(id: string): Promise<Record<string, string>> {
    const k = this.read(id);
    if (!k?.sealed) return {};
    try { return JSON.parse(await this.seal.open(k.sealed)); } catch (e) { throw e instanceof SecretError ? e : new SecretError("Não consegui abrir a chave guardada. Preencha de novo."); }
  }
  tell(id: string, result: McpResult): void { const k = this.read(id); if (k) this.write(id, { ...k, result }); }
  forget(id: string): void { for (const f of [this.file(id), `${this.file(id)}.novo`]) rmSync(f, { force: true }); }
}
