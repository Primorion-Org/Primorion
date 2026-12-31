import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fakeAi, json } from "./fake-ai.ts";
import { TalkSettings } from "./keyed.ts";
import { fitOf, Ollama } from "./ollama.ts";
import type { TalkQuestion } from "./talker.ts";

const GB = 1024 ** 3, TAGS = { models: [{ name: "qwen3:4b", size: 2.5e9, details: { parameter_size: "4B" } }, { name: "grande:32b", size: 20e9 }, { name: "gemma4:cloud", size: 1 }, { name: "disfarce:1b", size: 1, remote_host: "https://ollama.com" }, { name: "nomic-embed-text:latest", size: 3e8 }] };
const lines = (res: any, list: object[], stop = false) => { res.writeHead(200, { "content-type": "application/x-ndjson" }); for (const l of list) res.write(`${JSON.stringify(l)}\n`); if (stop) setTimeout(() => res.destroy(), 30); else res.end(); };
async function world(t: any, chat: (body: any, res: any) => void = () => {}, pull: (res: any) => void = () => {}, loaded: string[] = []) {
  const fake = await fakeAi((a, res) => { const p = a.path; if (p === "/api/version") json(res, 200, { version: "0.20.1" }); else if (p === "/api/tags") json(res, 200, TAGS); else if (p === "/api/ps") json(res, 200, { models: loaded.map(name => ({ name })) }); else if (p === "/api/show") json(res, 200, { model_info: { "qwen3.context_length": 262144 }, capabilities: ["completion", "thinking"] }); else if (p === "/api/pull") pull(res); else chat(a.body, res); });
  t.after(fake.close); const ollama = new Ollama({ settings: new TalkSettings(null), base: fake.url, memory: () => ({ total: 16 * GB, free: 8 * GB }) });
  const waits: unknown[] = [], ask = (more: Partial<TalkQuestion> = {}) => ollama.talkers()[0]!.ask({ instructions: "Regras", talk: [{ author: "voce", text: "oi" }], schema: {}, projectId: null, signal: new AbortController().signal, timeoutMs: 5000, thinking: () => { waits.push("pensando"); }, said() {}, waits: (w, u) => { waits.push([w, u]); }, ...more });
  return { fake, ollama, ask, waits };
}
test("it finds what is installed, advises by the memory and leaves the models of the cloud out", async t => {
  const { ollama } = await world(t), s = await ollama.state(); assert.equal(s.running, true); assert.deepEqual(s.models.map(m => [m.id, m.fit]), [["grande:32b", "nao"], ["qwen3:4b", "bom"]]); assert.deepEqual(s.cloud, ["gemma4:cloud", "disfarce:1b"]); assert.equal(s.recommended, "qwen3:4b");
  assert.equal((await ollama.choose("grande:32b")).model, "grande:32b", "the advice does not lock"); await assert.rejects(ollama.choose("disfarce:1b"), /nuvem do Ollama/); await assert.rejects(ollama.choose("nada"), /não está instalado/); assert.equal((await ollama.choose(null)).model, null); assert.equal(ollama.talkers().length, 0);
  assert.deepEqual([[2.5, 8], [5.2, 8], [5.2, 16], [9.5, 16], [20, 16]].map(([size, memory]) => fitOf(size! * 1e9, memory! * GB)), ["lento", "nao", "bom", "lento", "nao"]);
});
test("closed, or another program in its door", async t => {
  const closed = new Ollama({ settings: new TalkSettings(null), base: "http://127.0.0.1:1" }); assert.equal((await closed.state()).running, false); await assert.rejects(closed.choose("x"), /fechado/);
  const other = await fakeAi((_, res) => json(res, 200, "<html>")); t.after(other.close); assert.equal((await new Ollama({ settings: new TalkSettings(null), base: other.url }).state()).running, false);
});
test("it asks with the size of the talk, says that it is opening the model, and counts the tokens", async t => {
  const w = await world(t, (_, res) => lines(res, [{ message: { content: '{"texto":"Olá' } }, { message: { content: ' você"}' } }, { done: true, done_reason: "stop", prompt_eval_count: 30, eval_count: 12 }])); await w.ollama.choose("qwen3:4b");
  assert.deepEqual(await w.ask(), { outcome: "respondeu", answer: { texto: "Olá você" }, tokens: 42 }); assert.deepEqual(w.waits, [["carregando", null], "pensando"]);
  const sent = w.fake.asked.at(-1)!; assert.equal(sent.path, "/api/chat"); assert.deepEqual(sent.body.options, { num_ctx: 8192 }); assert.equal(sent.body.think, false); assert.equal(sent.key, "");
  const calls = w.fake.asked.length, big: any = await w.ask({ instructions: "x".repeat(40_000) }); assert.match(big.detail, /grande demais/); assert.equal(w.fake.asked.length, calls, "it does not leave, because the beginning would be cut");
});
test("each problem in words", async t => {
  const w = await world(t, () => {}, () => {}, ["qwen3:4b"]); await w.ollama.choose("qwen3:4b"); const say = async (chat: (res: any) => void) => { const old = w.fake.now.answer; w.fake.now.answer = (a, res, req) => a.path === "/api/chat" ? chat(res) : old(a, res, req); const r: any = await w.ask(); w.fake.now.answer = old; return r.detail; };
  assert.match(await say(r => json(r, 404, "{}")), /não está mais no Ollama/); assert.match(await say(r => json(r, 500, { error: "model requires more system memory (9 GiB)" })), /Falta memória/); assert.match(await say(r => lines(r, [{ message: { content: "oi" } }], true)), /parou no meio/); assert.match(await say(r => lines(r, [{ error: "x" }])), /parou no meio/);
  assert.equal(w.waits.length, 0, "already open: nothing to say"); await w.fake.close(); assert.match(((await w.ask()) as any).detail, /fechado/);
});
test("downloading: only from the list, with how much came, and stopping keeps what came", async t => {
  let hold = false; const w = await world(t, () => {}, res => { if (!hold) return lines(res, [{ status: "pulling manifest" }, { status: "x", digest: "a", total: 100, completed: 40 }, { status: "x", digest: "b", total: 50, completed: 50 }, { status: "x", digest: "a", total: 100, completed: 100 }, { status: "success" }]); res.writeHead(200); res.write(`${JSON.stringify({ digest: "a", total: 100, completed: 10 })}\n`); });
  await assert.rejects(w.ollama.pull("http://mau"), /da lista/); await w.ollama.pull("qwen3:4b"); await new Promise(r => setTimeout(r, 100)); assert.deepEqual((await w.ollama.state()).pull, { model: "qwen3:4b", state: "pronto", done: 150, total: 150, text: "" });
  hold = true; await w.ollama.pull("qwen3:8b"); await new Promise(r => setTimeout(r, 100)); await assert.rejects(w.ollama.pull("qwen3:4b"), /Já estou baixando/); await w.ollama.stopPull(); const p = (await w.ollama.state()).pull!; assert.equal(p.state, "parado"); assert.equal(p.done, 10);
});
test("it removes a downloaded model by the Ollama itself, and only one of its own list", async t => {
  const w = await world(t, (_, res) => { res.writeHead(200); res.end(); }); await w.ollama.choose("qwen3:4b");
  await assert.rejects(w.ollama.remove("gemma4:cloud"), /não está instalado/); await assert.rejects(w.ollama.remove("../x"), /não está instalado/);
  assert.equal((await w.ollama.remove("qwen3:4b")).model, null);
  const sent = w.fake.asked.find(a => a.method === "DELETE")!; assert.deepEqual([sent.path, sent.body], ["/api/delete", { model: "qwen3:4b" }]);
});
test("a picture goes in `images` only when the model says that it has vision, and one chosen before is asked again", async t => {
  const w = await world(t, (_, res) => lines(res, [{ message: { content: '{"texto":"Vi"}' } }, { done: true }])), at = path.join(mkdtempSync(path.join(tmpdir(), "ollama-")), "a.png"), bytes = Buffer.from("89504e470d0a1a0a00", "hex"), files = [{ from: at, as: "a.png", name: "a.png", kind: "imagem" as const }], old = w.fake.now.answer; writeFileSync(at, bytes);
  await w.ollama.choose("qwen3:4b"); assert.equal(w.ollama.talkers()[0]!.sees, undefined); await w.ask({ files }); assert.equal(w.fake.asked.at(-1)!.body.messages.at(-1).images, undefined);
  w.fake.now.answer = (a, res, req) => a.path === "/api/show" ? json(res, 200, { model_info: {}, capabilities: ["completion", "vision"] }) : old(a, res, req);
  const settings = (w.ollama as any).settings; settings.set("ollama", { models: [{ id: "qwen3:4b", size: null, free: true, thinks: false }] }); await w.ollama.state(); assert.deepEqual(w.ollama.talkers()[0]!.sees?.kinds, ["imagem"]);
  await w.ask({ files }); assert.deepEqual(w.fake.asked.at(-1)!.body.messages.map((m: any) => m.images), [undefined, [bytes.toString("base64")]]);
  const calls = w.fake.asked.length, big: any = await w.ask({ instructions: "x".repeat(18_000), files }); assert.match(big.detail, /Com a imagem/); assert.equal(w.fake.asked.length, calls);
});
