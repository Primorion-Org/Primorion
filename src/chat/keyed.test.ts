import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { AiKeys } from "../integrations/keys.ts";
import { Quota } from "../integrations/quota.ts";
import { redactSecrets } from "../telemetry/secrets.ts";
import { fakeAi, json, pieces, seal, type Answer } from "./fake-ai.ts";
import { KeyedAis, TalkSettings } from "./keyed.ts";
import { KEYED } from "./providers.ts";
import type { TalkQuestion } from "./talker.ts";

const KEY = "gsk_ChaveDeTeste1234567890abcdef", ends: (() => unknown)[] = [];
after(async () => { for (const e of ends) await e(); });
const MODELS = { data: ["whisper-large-v3", "openai/gpt-oss-20b", "openai/gpt-oss-120b", "zeta-chat", "text-embedding-1"].map(id => ({ id, context_window: 131072 })) };
const good = (texto: string) => JSON.stringify({ texto, perguntas: [], projeto: "", proposta: { tipo: "nenhuma" } });
/** The list of models and the test answer well; `answer` is for the messages of the conversation. */
async function world(answer: Answer, id = "groq") {
  const dir = mkdtempSync(path.join(tmpdir(), "ias-")), time = { now: Date.UTC(2026, 11, 28, 15) }, waited: number[] = [], clock = () => time.now;
  const fake = await fakeAi((a, res, req) => a.path.endsWith("/models") ? json(res, 200, MODELS) : a.body?.messages.length === 1 ? pieces(res, "pronto", { tokens: 5 }) : answer(a, res, req));
  const make = () => new KeyedAis({ keys: new AiKeys(path.join(dir, "chaves-ia"), seal), settings: new TalkSettings(path.join(dir, "ias.json")), quota: new Quota(path.join(dir, "cota.json"), clock), clock, list: fake.list, wait: async ms => { waited.push(ms); time.now += ms; } });
  const ais = make(); ends.push(fake.close, () => rmSync(dir, { recursive: true, force: true }));
  const said: string[] = [], waits: unknown[] = [], question = (more: Partial<TalkQuestion> = {}): TalkQuestion => ({ instructions: "Regras", talk: [{ author: "voce", text: "oi" }], schema: { type: "object" }, projectId: null, signal: new AbortController().signal, timeoutMs: 60_000, thinking: () => { waits.push("pensando"); }, said: t => { said.push(t); }, waits: (w, u) => { waits.push([w, u! - time.now]); }, ...more });
  const connect = (key = id === "groq" ? KEY : "chave-qualquer-1234567890") => ais.connect(id, { key }, new AbortController().signal);
  const ask = (more?: Partial<TalkQuestion>) => ais.talkers().find(t => t.id === id)!.ask(question(more));
  return { dir, fake, ais, make, time, waited, said, waits, connect, ask, files: () => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => readFileSync(path.join(f.parentPath, f.name), "utf8")).join("\n") };
}
const text = (r: any) => r.outcome === "respondeu" ? r.answer.texto ?? r.answer : r.detail;

test("every fact has an official page and a day, and the addresses are closed and by https", () => {
  for (const k of KEYED) { assert.match(k.base, /^https:\/\/[a-z.]+\/[\w./]*[^/]$/); for (const f of Object.values(k.facts)) { assert.match(f.from, /^https:\/\//); assert.match(f.on, /^2026-\d\d-\d\d$/); } }
});
test("connecting proves the key with one small question, recommends a model and leaves out what does not converse", async () => {
  const w = await world(() => {}), s = await w.connect();
  assert.equal(s.ready, true); assert.equal(s.model, "openai/gpt-oss-120b"); assert.deepEqual(s.models.map(m => m.id), ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "zeta-chat"]);
  assert.equal(w.fake.asked.at(-1)!.key, KEY); assert.equal(s.quota.lines[0]!.used, 1); assert.equal(s.quota.lines[1]!.used, 5);
  assert.ok(!JSON.stringify(s).includes(KEY)); assert.ok(!w.files().includes(KEY), "the key is not in the clear in any file");
  await assert.rejects(w.ais.connect("groq", { model: "http://outro" }, new AbortController().signal), /Escolha um modelo da lista/);
  assert.equal((await w.ais.connect("groq", { model: "zeta-chat" }, new AbortController().signal)).model, "zeta-chat");
});
test("the key is opened once, also after opening the program again, and leaves with everything", async () => {
  const w = await world((_, res) => pieces(res, good("oi"))); await w.connect(); const again = w.make(), before = seal.opened;
  const t = again.talkers()[0]!; assert.equal(t.available().ready, true); assert.equal(seal.opened, before, "showing the state opens nothing");
  const q = { instructions: "R", talk: [{ author: "voce" as const, text: "oi" }], schema: {}, projectId: null, signal: new AbortController().signal, timeoutMs: 9000, thinking() {}, said() {}, waits() {} };
  await Promise.all([t.ask(q), t.ask(q)]); await t.ask(q); assert.equal(seal.opened, before + 1);
  again.allow("groq", "p-1", true); assert.deepEqual(again.state("groq").knows, ["p-1"]);
  const gone = await again.remove("groq"); assert.deepEqual([gone.saved, gone.ready, gone.model, gone.knows.length], [false, false, null, 0]); assert.equal(again.talkers().length, 0); assert.equal(gone.quota.lines[0]!.used, 4, "what was used today stays counted");
});
test("a key that is refused is not kept, and the good one of before stays", async () => {
  const w = await world(() => {}); await w.connect(); w.fake.now.answer = (_, res) => json(res, 401, { error: { message: `Invalid API Key ${KEY}`, code: "invalid_api_key" } });
  await assert.rejects(w.connect("gsk_OutraChaveErrada1234567890"), (e: any) => /não foi aceita/.test(e.message) && !/gsk_/.test(e.message)); assert.equal(w.ais.state("groq").ready, true);
  await assert.rejects(w.connect("nvapi-1234567890123456789"), /outro serviço: NVIDIA/); await assert.rejects(w.connect("com espaço no meio 1234"), /não parece uma chave/); await assert.rejects(w.connect("curta"), /não parece uma chave/);
  await assert.rejects(w.connect(`${KEY}\nX-Outro: 1`), /não parece uma chave/);
  const tested = await w.ais.test("groq", null, undefined, new AbortController().signal); assert.equal(tested.ready, false); assert.match(tested.tested!.text, /não foi aceita/);
});
test("the answer arrives little by little in words, never in JSON, with the tokens that the service told", async () => {
  const w = await world((_, res) => pieces(res, good("Olá, tudo “bem”?\nSegunda linha."), { every: 25, size: 4, tokens: 777 })); await w.connect(); const r = await w.ask();
  assert.deepEqual(r, { outcome: "respondeu", answer: JSON.parse(good("Olá, tudo “bem”?\nSegunda linha.")), tokens: 777 });
  assert.ok(w.said.length >= 1); for (const s of w.said) { assert.ok("Olá, tudo “bem”?\nSegunda linha.".startsWith(s), s); }
  const sent = w.fake.asked.at(-1)!.body; assert.equal(sent.messages[0].role, "system"); assert.match(sent.messages[0].content, /objeto JSON/); assert.equal(sent.response_format, undefined);
});
test("plain text, a block of code, thinking aloud, JSON broken and an answer at once are all a conversation", async () => {
  const cases: [Answer, RegExp][] = [
    [(_, r) => pieces(r, "Só texto."), /^Só texto\.$/], [(_, r) => pieces(r, "```json\n" + good("em bloco") + "\n```"), /^em bloco$/], [(_, r) => pieces(r, "<think>hum {</think>" + good("pensei")), /^pensei$/],
    [(_, r) => pieces(r, '{"texto": "Meio quebrado", "perguntas": [}'), /^Meio quebrado$/], [(_, r) => json(r, 200, { choices: [{ message: { content: good("de uma vez") }, finish_reason: "stop" }], usage: { total_tokens: 9 } }), /^de uma vez$/],
    [(_, r) => pieces(r, '{"texto": "Fui até aq', { end: "length" }), /^Fui até aq\n\n\(A resposta foi cortada/],
  ];
  const w = await world(() => {}); await w.connect(); for (const [answer, expected] of cases) { w.fake.now.answer = answer; const r = await w.ask(); assert.equal(r.outcome, "respondeu"); assert.match(text(r), expected); }
  w.fake.now.answer = (_, r) => pieces(r, "sem número", { tokens: null }); assert.equal((await w.ask()).tokens, null); assert.equal(w.ais.state("groq").quota.unknown, 1);
});
test("each refusal in words, without a word of the service and without the key", async () => {
  const cases: [Answer, string, RegExp][] = [
    [(_, r) => json(r, 401, `{"error":"${KEY}"}`), "conta", /não foi aceita/], [(_, r) => json(r, 403, "{}"), "conta", /não deixou/], [(_, r) => json(r, 400, [{ error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }]), "conta", /não foi aceita/],
    [(_, r) => json(r, 402, "{}"), "limite", /crédito/], [(_, r) => json(r, 404, "{}"), "outro", /não está mais disponível/], [(_, r) => json(r, 400, { error: { code: "model_decommissioned" } }), "outro", /não está mais disponível/],
    [(_, r) => json(r, 413, "{}"), "outro", /grande demais/], [(_, r) => json(r, 400, { error: { code: "context_length_exceeded" } }), "outro", /grande demais/], [(_, r) => json(r, 503, "<html>"), "outro", /com problema agora/],
    [(_, r) => json(r, 200, "<html>nada"), "outro", /não dá para ler/], [(_, r) => { r.writeHead(200, { "content-type": "text/event-stream" }); r.end("data: {quebrado\n\ndata: [DONE]\n\n"); }, "outro", /não dá para ler/],
    [(_, r) => pieces(r, good("uma resposta que cai"), { stop: true, every: 5 }), "outro", /parou no meio/], [(_, r) => { r.destroy(); }, "outro", /Não consegui falar/],
    [(_, r) => { r.writeHead(200, { "content-type": "text/event-stream" }); r.end(`data: {"choices":[{"delta":{"content":"oi"}}]}\n\ndata: {"error":{"code":502,"message":"segredo do servidor"},"choices":[]}\n\n`); }, "outro", /com problema agora/],
    [(_, r) => pieces(r, "", {}), "outro", /sem nenhum texto/],
  ];
  const w = await world(() => {}); await w.connect();
  for (const [answer, outcome, words] of cases) { w.fake.now.answer = answer; const r: any = await w.ask(); assert.equal(r.outcome, outcome, String(words)); assert.match(r.detail, words); assert.doesNotMatch(r.detail, /gsk_|segredo|<html|undefined/); }
});
test("a redirection is not followed, and the key does not go to the other place", async () => {
  const other = await fakeAi((_, res) => pieces(res, good("peguei"))); ends.push(other.close);
  const w = await world((_, res) => { res.writeHead(307, { location: `${other.url}/chat/completions` }); res.end(); }); await w.connect(); const r: any = await w.ask();
  assert.match(r.detail, /outro endereço/); assert.equal(other.asked.length, 0);
});
test("an answer that repeats the key does not show it", async () => {
  const google = "AQ.chave-sem-forma-conhecida-123", w = await world((_, res) => pieces(res, good(`a sua chave é ${google} mesmo`), { every: 30, size: 9 }), "google-ai"); w.fake.now.answer = (a, res) => a.path.endsWith("/models") ? json(res, 200, { data: [{ id: "models/gemini-2.5-flash" }, { id: "models/gemini-9-ultra" }] }) : pieces(res, a.body.messages.length === 1 ? "pronto" : good(`a sua chave é ${google} mesmo`), { every: 20, size: 9 });
  const s = await w.connect(google); assert.deepEqual(s.models.map(m => [m.id, m.free]), [["gemini-2.5-flash", true], ["gemini-9-ultra", false]]);
  assert.match(text(await w.ask()), /chave é \[REDIGIDO\] mesmo/); assert.ok(!w.said.join().includes(google)); assert.ok(!w.files().includes(google));
});
test("the limit of the minute waits by itself, tells until when, and has a ceiling", async () => {
  let n = 0; const w = await world((_, res) => ++n === 1 ? json(res, 429, { error: { message: "Rate limit reached: tokens per minute (TPM)" } }, { "retry-after": "23" }) : pieces(res, good("agora foi"))); await w.connect();
  assert.equal(text(await w.ask()), "agora foi"); assert.deepEqual(w.waited, [23_000]); assert.deepEqual(w.waits.slice(0, 2), [["espera", 23_000], "pensando"]);
  w.fake.now.answer = (_, res) => json(res, 429, {}, { "retry-after": "600" }); const r: any = await w.ask(); assert.equal(r.outcome, "limite"); assert.match(r.detail, /limite por minuto. Tente em 10 min/); assert.equal(w.waited.length, 1);
  w.fake.now.answer = (_, res) => json(res, 429, {}); const last: any = await w.ask(); assert.equal(last.outcome, "limite"); assert.ok(w.waited.slice(1).reduce((a, b) => a + b, 0) <= 90_000);
});
test("the limit of the day says when it renews, and the next one does not even leave", async () => {
  const w = await world((_, res) => json(res, 429, { error: { message: "Limit reached on requests per day (RPD)" } }, { "retry-after": "7200" })); await w.connect();
  const first: any = await w.ask(); assert.equal(first.outcome, "limite"); assert.match(first.detail, /limite de hoje. Renova (hoje|amanhã) às \d\d:\d\d/); const calls = w.fake.asked.length;
  const second: any = await w.ask(); assert.match(second.detail, /Acabaram os pedidos de hoje. Renova/); assert.equal(w.fake.asked.length, calls); assert.equal(w.ais.state("groq").quota.level, "acabou");
  w.time.now += 7_201_000; w.fake.now.answer = (_, res) => pieces(res, good("voltou")); assert.equal(text(await w.ask()), "voltou");
});
test("Google: the end of the day comes in the body, and renews at midnight there", async () => {
  const w = await world((_, res) => json(res, 429, [{ error: { status: "RESOURCE_EXHAUSTED", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" }] }, { retryDelay: "15s" }] } }]), "google-ai"); await w.connect();
  const r: any = await w.ask(); assert.equal(r.outcome, "limite"); const s = w.ais.state("google-ai").quota; assert.equal(s.level, "acabou"); assert.deepEqual([s.lines[0]!.limit, s.lines[0]!.source], [20, "servico"]);
});
test("what does not fit in the minute is said before leaving", async () => {
  const w = await world((_, res) => pieces(res, good("ok"))); await w.connect(); const calls = w.fake.asked.length, r: any = await w.ask({ instructions: "x".repeat(40_000) });
  assert.match(r.detail, /grande demais.*precisa de cerca de .* tokens, e o limite é 8\.000 por minuto/); assert.equal(w.fake.asked.length, calls); assert.ok(w.ais.talkers()[0]!.room!(0) < 24_000);
});
test("cancelling ends the request in the service, also while it waits", async () => {
  let closed = false; const w = await world((_, res) => { res.on("close", () => { closed = true; }); void pieces(res, "a".repeat(4000), { every: 20 }); }); await w.connect(); const stop = new AbortController(), going = w.ask({ signal: stop.signal });
  await new Promise(r => setTimeout(r, 150)); stop.abort(); const r: any = await going; assert.equal(r.outcome, "outro"); await new Promise(r => setTimeout(r, 50)); assert.equal(closed, true);
});
test("a service that does not know the field of the use is asked again without it", async () => {
  const w = await world((a, res) => a.body.stream_options ? json(res, 400, { error: { message: "unknown field stream_options" } }) : pieces(res, good("sem uso"), { tokens: null })); await w.connect(); assert.equal(text(await w.ask()), "sem uso");
});
test("Google: the few seconds that it tells with the end of the day are not when the day renews", async () => {
  const w = await world((_, res) => json(res, 429, [{ error: { status: "RESOURCE_EXHAUSTED", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" }] }, { retryDelay: "15s" }] } }]), "google-ai"); await w.connect();
  const first: any = await w.ask(), calls = w.fake.asked.length; assert.match(first.detail, /Renova à meia-noite da Califórnia/); w.time.now += 60_000;
  const next: any = await w.ask(); assert.equal(next.outcome, "limite"); assert.match(next.detail, /Acabaram os pedidos de hoje/); assert.equal(w.fake.asked.length, calls, "it does not even leave"); assert.equal(w.ais.state("google-ai").quota.renewsAt, Date.UTC(2026, 11, 29, 8));
});
test("a service that always says to come back in one second is not asked again and again", async () => {
  const w = await world((_, res) => json(res, 429, {}, { "retry-after": "1" })); await w.connect(); const calls = w.fake.asked.length, r: any = await w.ask(); assert.equal(r.outcome, "limite"); assert.ok(w.fake.asked.length - calls <= 6, String(w.fake.asked.length - calls));
});
test("the list of models does not take the key to another address either", async () => {
  const other = await fakeAi((_, res) => json(res, 200, MODELS)); ends.push(other.close);
  const w = await world(() => {}), usual = w.fake.now.answer; await w.connect();
  w.fake.now.answer = (a, res, req) => a.path.endsWith("/models") ? (res.writeHead(302, { location: other.url }), void res.end()) : usual(a, res, req);
  assert.match((await w.ais.test("groq", null, undefined, new AbortController().signal)).tested!.text, /outro endereço/); assert.equal(other.asked.length, 0);
});
test("a key of a service pasted in the conversation does not stay there, also in the new form of Google", () => {
  for (const key of [KEY, `nvapi-${"aB3_".repeat(12)}`, `AIza${"Ab3-".repeat(8)}xyz`, `AQ.Ab8RN6${"xY7_".repeat(10)}`]) assert.equal(redactSecrets(`usa ${key} aí`), "usa [REDIGIDO] aí", key.slice(0, 6));
  assert.equal(redactSecrets("Veja FAQ.html e o AQ.1"), "Veja FAQ.html e o AQ.1");
});

test("a model that does not answer is not kept: it leaves the list for some days and another is offered", async () => {
  const w = await world(() => {}); await w.connect();
  const usual = w.fake.now.answer, go = new AbortController().signal;
  w.fake.now.answer = (a, res, req) => a.body?.model === "zeta-chat" ? json(res, 404, { error: { message: "Function not found for account" } }) : usual(a, res, req);
  const s = await w.ais.connect("groq", { model: "zeta-chat" }, go);
  assert.deepEqual([s.model, s.ready, s.offer], ["openai/gpt-oss-120b", true, "openai/gpt-oss-20b"]); assert.match(s.failed!, /zeta-chat não respondeu: o serviço diz que ele não existe/);
  assert.ok(!s.models.some(m => m.id === "zeta-chat")); assert.deepEqual(s.bad.map(b => b.id), ["zeta-chat"]); assert.deepEqual(s.proven, ["openai/gpt-oss-120b"]);
  w.time.now += 4 * 86_400_000; assert.ok(w.ais.state("groq").models.some(m => m.id === "zeta-chat"));
  w.fake.now.answer = (a, res, req) => a.body?.model === "zeta-chat" ? json(res, 400, { error: { message: "zeta-chat is not a chat model" } }) : usual(a, res, req);
  assert.match((await w.ais.connect("groq", { model: "zeta-chat" }, go)).failed!, /não é um modelo de conversa/);
  assert.ok(w.ais.retry("groq", "zeta-chat").models.some(m => m.id === "zeta-chat"));
  // A fault of the moment does not take the place of the one that was answering, and marks nothing.
  w.fake.now.answer = (a, res, req) => a.body?.model === "zeta-chat" ? json(res, 503, "{}") : usual(a, res, req);
  const later = await w.ais.connect("groq", { model: "zeta-chat" }, go); assert.deepEqual([later.model, later.ready, later.bad.length], ["openai/gpt-oss-120b", true, 0]);
});
test("the first model that does not answer leaves none chosen, and the key stays", async () => {
  const w = await world(() => {}), usual = w.fake.now.answer;
  w.fake.now.answer = (a, res, req) => a.body?.model === "openai/gpt-oss-120b" ? json(res, 410, "{}") : usual(a, res, req);
  const s = await w.connect(); assert.deepEqual([s.saved, s.ready, s.model, s.offer], [true, false, null, "openai/gpt-oss-20b"]);
});
test("the key of the service that left is erased when the program opens, and that is told once", async () => {
  const w = await world(() => {}), keys = new AiKeys(path.join(w.dir, "chaves-ia"), seal); await keys.keep("openrouter", "chave-antiga-1234567890");
  const ais = w.make(); assert.equal(new AiKeys(path.join(w.dir, "chaves-ia"), seal).has("openrouter"), false); assert.equal(ais.left(), true); assert.equal(w.make().left(), true);
  ais.seenLeft(); assert.equal(w.make().left(), false);
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M9QDwADggGAyZ7mWQAAAABJRU5ErkJggg==", "base64");
test("a picture goes inside the question only to a model that reads it, with its limit and its room", async () => {
  const w = await world((_, res) => pieces(res, good("Vi."))), at = path.join(w.dir, "tela.png"), big = path.join(w.dir, "grande.png"), light = path.join(w.dir, "menor.jpg"), one = (from: string, more = {}) => ({ from, as: "a.png", name: "tela.png", kind: "imagem" as const, ...more }), old = w.fake.now.answer;
  writeFileSync(at, PNG); writeFileSync(big, Buffer.concat([PNG, Buffer.alloc(3_000_000)])); writeFileSync(light, Buffer.from([0xff, 0xd8, 0xff, 1]));
  w.fake.now.answer = (a, res, req) => a.path.endsWith("/models") ? json(res, 200, { data: [...MODELS.data, { id: "qwen/qwen3.8-27b" }, { id: "novo-que-ve", input_modalities: ["text", "image"] }] }) : old(a, res, req);
  const talker = () => w.ais.talkers()[0]!; await w.connect(); assert.equal(talker().sees, undefined, "gpt-oss only reads words"); await w.ask({ files: [one(at)] }); assert.equal(typeof w.fake.asked.at(-1)!.body.messages.at(-1).content, "string", "nothing leaks to a model that does not read it");
  await w.ais.connect("groq", { model: "novo-que-ve" }, new AbortController().signal); assert.ok(talker().sees, "the list of the service is worth more than ours");
  await w.ais.connect("groq", { model: "qwen/qwen3.8-27b" }, new AbortController().signal); assert.deepEqual([talker().sees?.kinds, talker().sees?.many], [["imagem"], 3]); assert.ok(talker().room!(1) < talker().room!(0));
  assert.equal(text(await w.ask({ files: [one(at)] })), "Vi."); const last = w.fake.asked.at(-1)!.body.messages.at(-1); assert.equal(last.role, "user"); assert.deepEqual(last.content.map((c: any) => c.type), ["text", "image_url"]); assert.equal(last.content[1].image_url.url, `data:image/png;base64,${PNG.toString("base64")}`);
  await w.ask({ files: [one(big, { light })] }); assert.match(w.fake.asked.at(-1)!.body.messages.at(-1).content[1].image_url.url, /^data:image\/jpeg/, "too big: the smaller copy goes");
  const calls = w.fake.asked.length; assert.match(text(await w.ask({ files: [one(big)] })), /passa do que cabe.*Anexe de novo/); assert.equal(w.fake.asked.length, calls, "nothing left the computer");
  assert.match(text(await w.ask({ instructions: "x".repeat(9000), files: [one(at), one(at)] })), /Com a imagem, a mensagem ficou grande demais/);
});
test("a refusal of the picture does not take the model out of the way", async () => {
  const w = await world((_, res) => json(res, 400, { error: { message: "model qwen: image input is not supported" } })), at = path.join(w.dir, "tela.png"), old = w.fake.now.answer; writeFileSync(at, PNG);
  w.fake.now.answer = (a, res, req) => a.path.endsWith("/models") ? json(res, 200, { data: [{ id: "qwen/qwen3.8-27b" }] }) : old(a, res, req); await w.connect();
  assert.match(text(await w.ask({ files: [{ from: at, as: "a.png", name: "tela.png", kind: "imagem" }] })), /não aceitou a imagem/); assert.equal(w.ais.state("groq").ready, true); assert.deepEqual(w.ais.state("groq").bad, []);
});
