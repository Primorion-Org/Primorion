/** Only for the tests: the services and the Ollama, imitated on this computer. Nothing here is used by the program. */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Seal } from "../integrations/mcp/secrets.ts";
import { KEYED, type KeyedAi } from "./providers.ts";

export type Asked = Readonly<{ method: string; path: string; key: string; body: any }>;
export type Answer = (asked: Asked, res: ServerResponse, req: IncomingMessage) => void | Promise<void>;
export async function fakeAi(answer: Answer) {
  const asked: Asked[] = [], now = { answer };
  const server = createServer((req, res) => { let text = ""; req.on("data", d => { text += d; }); req.on("end", () => { const one = { method: req.method!, path: req.url!, key: String(req.headers.authorization ?? "").replace("Bearer ", ""), body: text ? JSON.parse(text) : null }; asked.push(one); void now.answer(one, res, req); }); });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { url, asked, now, list: KEYED.map((k): KeyedAi => ({ ...k, base: `${url}/${k.id}` })), close: () => new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()); }) };
}
export const json = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
/** An answer little by little, in the form of the OpenAI. */
export async function pieces(res: ServerResponse, text: string, more: Readonly<{ headers?: Record<string, string>; tokens?: number | null; end?: string; every?: number; size?: number; stop?: boolean }> = {}): Promise<void> {
  res.writeHead(200, { "content-type": "text/event-stream", ...more.headers }); res.write(": trabalhando\n\n");
  const size = more.size ?? 7; for (let i = 0; i < text.length; i += size) { res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(i, i + size) } }] })}\n\n`); if (more.every) await new Promise(r => setTimeout(r, more.every)); if (res.destroyed) return; }
  if (more.stop) return void res.destroy();
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: more.end ?? "stop" }] })}\n\n`);
  if (more.tokens !== null) res.write(`data: ${JSON.stringify({ choices: [], usage: { total_tokens: more.tokens ?? 321 } })}\n\n`);
  res.end("data: [DONE]\n\n");
}
/** A safe that does not depend on Windows. What is kept does not have the key in the clear. */
export const seal: Seal & { opened: number } = { opened: 0, seal: async text => Buffer.from(text).toString("base64").split("").reverse().join(""), open: async sealed => { seal.opened++; return Buffer.from(sealed.split("").reverse().join(""), "base64").toString(); } };
