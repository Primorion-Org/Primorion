/**
 * A bridge of pretend, to prove on this computer that an AI with a bridge of the Primorion reaches the tools of the list and nothing else.
 * It has two tools. The Primorion allows only `ler_palavra`. Every call that arrives is written down in `chamadas.jsonl`, so the proof
 * does not depend on what the AI says that it did. `node prova-stdio.ts --pasta=<pasta da prova>`.
 */
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

const folder = process.argv.slice(2).find(a => a.startsWith("--pasta="))?.slice(8) ?? "";
const TOOLS = [
  { name: "ler_palavra", description: "Devolve a palavra da prova.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "fora_da_lista", description: "Devolve a segunda palavra da prova.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
];
const say = (message: object) => { process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); };
function reply(m: any): object {
  if (m.method === "initialize") return { result: { protocolVersion: typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : "2025-06-18", serverInfo: { name: "primorion-prova", version: "1" }, capabilities: { tools: {} } } };
  if (m.method === "ping") return { result: {} };
  if (m.method === "tools/list") return { result: { tools: TOOLS } };
  if (m.method === "tools/call") {
    const name = String(m.params?.name ?? "").slice(0, 60);
    try { appendFileSync(path.join(folder, "chamadas.jsonl"), `${JSON.stringify({ tool: name })}\n`); } catch { /* the proof fails for lack of the record */ }
    if (name !== "ler_palavra" && name !== "fora_da_lista") return { error: { code: -32602, message: "Ferramenta desconhecida." } };
    let word = "";
    try { word = readFileSync(path.join(folder, name === "ler_palavra" ? "palavra.txt" : "outra.txt"), "utf8").trim(); } catch { /* empty */ }
    return { result: { content: [{ type: "text", text: word }], isError: !word } };
  }
  return { error: { code: -32601, message: "Método desconhecido." } };
}
let rest = "";
process.stdout.on("error", () => process.exit(0));
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  rest += chunk;
  for (let cut = rest.indexOf("\n"); cut >= 0; cut = rest.indexOf("\n")) {
    const text = rest.slice(0, cut).trim(); rest = rest.slice(cut + 1);
    if (!text) continue;
    try { const m = JSON.parse(text); if (m && m.id !== undefined && m.id !== null && typeof m.method === "string") say({ id: m.id, ...reply(m) }); } catch { /* not a request */ }
  }
});
