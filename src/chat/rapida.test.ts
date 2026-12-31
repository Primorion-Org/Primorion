import assert from "node:assert/strict";
import { test } from "node:test";
import { options, setup } from "../core/runs/real-fixture.ts";
import { Chats, type ChatDetail } from "./chats.ts";
import type { Facts } from "./knows.ts";
import type { Talker, TalkQuestion, TalkReply } from "./talker.ts";

const NONE = { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "" };
export const says = (texto: string, more: object = {}, proposta: object = {}) => ({ texto, perguntas: [], projeto: "", ...more, proposta: { ...NONE, ...proposta } });
type Say = (q: TalkQuestion, n: number) => unknown | Promise<unknown>;
export function fake(say: Say, more: Partial<Talker> = {}): Talker & { asked: TalkQuestion[] } {
  const asked: TalkQuestion[] = [];
  return { id: "falsa", name: "Falsa", readsFolder: false, available: () => ({ ready: true, reason: "" }), ...more, asked, ask: async q => { asked.push(q); const answer = await say(q, asked.length); return answer && typeof answer === "object" && "outcome" in answer ? answer as TalkReply : { outcome: "respondeu", answer, tokens: 10 }; } };
}
export const settled = async (chats: Chats, id: string): Promise<ChatDetail> => { for (let i = 0; i < 2000; i++) { const d = chats.detail(id); if (!d.answering) return d; await new Promise(r => setTimeout(r, 10)); } throw new Error("não terminou"); };
const FACTS: Facts = { paused: false, ais: [{ id: "claude-code", name: "Claude Code", ready: true, reason: "", out: 1 }], runs: [{ id: "R-005", title: "Central", projectId: "p", project: "Loja", waits: "attention", stopped: "falha", reason: "Falta entrar na conta do Claude Code.", working: false, done: false, step: null }] };

test("what the Primorion knows is answered at once, without the AI, and the AI still answers when asked", options, async () => {
  const s = await setup(""), ai = fake(() => says("Olhei tudo.")), chats = new Chats(s.db, s.catalog, s.runs, () => [ai], s.clock); chats.facts = () => FACTS;
  const d = chats.create({ text: "Aconteceu algum problema, vi um alerta" });
  assert.equal(d.answering, null); assert.equal(ai.asked.length, 0);
  assert.deepEqual(d.messages.map(m => [m.author, m.state, !!m.quick]), [["voce", "pronta", false], ["primorion", "pronta", true]]); assert.match(d.messages[1]!.text, /R-005/); assert.deepEqual(d.messages[1]!.quick!.links.map(l => l.path), ["execucoes/R-005", "configuracoes/ias"]);
  // “Perguntar à IA mesmo assim”.
  assert.throws(() => chats.retry(d.id, {}), /já chegou/); chats.retry(d.id, { ask: true }); const after = await settled(chats, d.id);
  assert.deepEqual(after.messages.map(m => m.author), ["voce", "ia"]); assert.equal(after.messages[1]!.text, "Olhei tudo."); assert.equal(ai.asked[0]!.talk.at(-1)!.text, "Aconteceu algum problema, vi um alerta");
  assert.throws(() => chats.retry(d.id, { ask: true }), /já chegou/);
  // With no AI ready, which is when it matters most, the Primorion still says what happened. Anything else asks for an AI, as before.
  const none = new Chats(s.db, s.catalog, s.runs, () => [], s.clock); none.facts = () => FACTS;
  const alone = none.create({ text: "Aconteceu algum problema?" }); assert.match(alone.messages[1]!.text, /R-005/); assert.match(none.say(alone.id, { text: "e o que espera por mim?" }).messages.at(-1)!.text, /R-005/);
  assert.throws(() => none.create({ text: "Quero uma tela de login" }), /Falta ativar uma IA/); assert.throws(() => none.say(alone.id, { text: "oi" }), /Falta ativar uma IA/); assert.equal(none.detail(alone.id).messages.length, 4);
  assert.throws(() => none.retry(alone.id, { ask: true }), /Falta ativar uma IA/);
});
test("in doubt the AI answers, and what is known appears while it thinks; another subject is not touched", options, async () => {
  let free = () => {}; const s = await setup(""), ai = fake(() => new Promise(done => { free = () => done(says("Pronto.")); })), chats = new Chats(s.db, s.catalog, s.runs, () => [ai], s.clock); chats.facts = () => FACTS;
  const d = chats.create({ text: "Por que parou o R-005 e como eu corrijo isso no código?" });
  assert.match(d.answering!.known!.text, /R-005/); assert.equal(chats.pulse(d.id).answering!.known!.links[0]!.path, "execucoes/R-005"); await new Promise(r => setTimeout(r, 30)); free();
  const done = await settled(chats, d.id); assert.equal(done.messages[1]!.text, "Pronto."); assert.equal(done.messages[1]!.quick, undefined);
  const other = chats.create({ text: "Quero uma tela de login" }); assert.equal(other.answering!.known, undefined); await new Promise(r => setTimeout(r, 30)); free(); await settled(chats, other.id);
  // A failure in what is known never holds a message.
  chats.facts = () => { throw new Error("x"); }; const safe = chats.create({ text: "Tem algum problema?" }); assert.ok(safe.answering); await new Promise(r => setTimeout(r, 30)); free(); await settled(chats, safe.id);
});

// --- The folder only when it is needed, and one copy for the conversation ---
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git } from "../core/runs/real-fixture.ts";
import { Copies } from "./copia.ts";
import { needsFiles } from "./rapida.ts";
import { programs } from "./talker.ts";

test("which messages need the files open", () => {
  for (const said of ["onde fica a tela de login?", "leia o README", "como funciona o cálculo do frete?", "tem bug em src/app/main.ts?", "quais dependências o projeto usa?", "revise o código do carrinho", "o que tem no package.json"]) assert.equal(needsFiles(said), true, said);
  for (const said of ["oi", "quero uma página de contato", "o que você sugere melhorar primeiro?", "obrigado", "monte um pedido para o carrinho", "qual a diferença entre pedido e projeto?"]) assert.equal(needsFiles(said), false, said);
  assert.equal(needsFiles("e o outro?", true), true); assert.equal(needsFiles("obrigado", true), false); assert.equal(needsFiles("monte um pedido com isso", true), false);
});
test("a program answers without the folder, with the digest, and opens it when it asks or when the question is of the files", options, async () => {
  const s = await setup(""), ai = fake((q, n) => n === 2 ? says("", { projeto: s.saved.id, olhar: true }) : says(q.projectId ? "Vi os arquivos." : "Sem abrir."), { readsFolder: true }), chats = new Chats(s.db, s.catalog, s.runs, () => [ai], s.clock);
  const d = await settled(chats, chats.create({ text: "oi, o que dá para melhorar?", projectId: s.saved.id }).id);
  assert.equal(ai.asked[0]!.projectId, null); assert.match(ai.asked[0]!.instructions, /não está vendo os arquivos do projeto agora[\s\S]*<sobre_o_projeto>[\s\S]*# Soma/); assert.equal(d.messages[1]!.text, "Sem abrir."); assert.equal(d.messages[1]!.opened, undefined);
  // The AI says that it needs the files: the same answer goes on with the folder, once.
  chats.say(d.id, { text: "e o frete?" }); const asked = await settled(chats, d.id);
  assert.deepEqual(ai.asked.slice(1).map(q => q.projectId), [null, s.saved.id]); assert.equal(ai.asked[2]!.chat, d.id); assert.match(ai.asked[2]!.instructions, /A pasta atual reúne cópias/); assert.equal(asked.messages.at(-1)!.text, "Vi os arquivos."); assert.equal(asked.messages.at(-1)!.opened, true); assert.equal(asked.messages.at(-1)!.tokens, 20);
  // What goes on from an answer made with the files has them too, and thanks do not.
  chats.say(d.id, { text: "e o desconto?" }); await settled(chats, d.id); assert.equal(ai.asked.at(-1)!.projectId, s.saved.id);
  chats.say(d.id, { text: "obrigado" }); await settled(chats, d.id); assert.equal(ai.asked.at(-1)!.projectId, null);
  chats.say(d.id, { text: "onde fica a soma?" }); await settled(chats, d.id); assert.equal(ai.asked.at(-1)!.projectId, s.saved.id);
  // As before, for who wants it.
  chats.folderFirst = true; chats.say(d.id, { text: "obrigado" }); await settled(chats, d.id); assert.equal(ai.asked.at(-1)!.projectId, s.saved.id);
});
for (const plain of [false, true]) test(`the copy of a conversation is made once and only brought up to date, without the files of credentials (${plain ? "plain folder" : "git"})`, options, async () => {
  const s = await setup("", [], plain), copies = new Copies(s.catalog, s.real, s.clock), save = (name: string, text: string) => { writeFileSync(path.join(s.project, name), text); if (!plain && name !== ".env") { git(s.project, "add", "-f", name); git(s.project, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "x"); } };
  save(".env", "SENHA=abc12345"); save("a.txt", "um");
  const first = await copies.open("c-1", s.saved.id), at = (name: string) => path.join(first.folder, "projeto", name);
  assert.equal(first.reused, false); assert.match(first.folders, /^- projeto\/ /); if (plain) assert.deepEqual(first.apart, [".env"], "and it is told which ones stayed out"); assert.equal(readFileSync(at("a.txt"), "utf8"), "um"); assert.equal(existsSync(at(".env")), false);
  await assert.rejects(copies.open("c-1", s.saved.id), /ainda está em uso/); first.close(true);
  // Something left in it, and a change in the project.
  writeFileSync(at("lixo.txt"), "x"); writeFileSync(at("a.txt"), "mexido"); save("a.txt", "dois"); save("b.txt", "novo");
  const second = await copies.open("c-1", s.saved.id); assert.equal(second.reused, true); assert.equal(second.folder, first.folder);
  assert.equal(readFileSync(at("a.txt"), "utf8"), "dois"); assert.equal(readFileSync(at("b.txt"), "utf8"), "novo"); assert.equal(existsSync(at("lixo.txt")), false); assert.equal(existsSync(at(".env")), false); second.close(true);
  // Nothing changed: the same one, as it is.
  const third = await copies.open("c-1", s.saved.id); assert.equal(third.reused, true); assert.equal(readFileSync(at("a.txt"), "utf8"), "dois"); third.close(true);
  // A new file of credentials never reaches the disk of the copy.
  save("chaves.env", "TOKEN=abcdef123456"); save("c.txt", "tres");
  const fourth = await copies.open("c-1", s.saved.id); assert.equal(fourth.reused, plain, "with Git, a version that brings credentials makes the copy from nothing"); assert.equal(readFileSync(at("c.txt"), "utf8"), "tres"); assert.equal(existsSync(at("chaves.env")), false); assert.equal(existsSync(at(".env")), false); fourth.close(true);
  // A program that may still be alive: the copy is left alone and another is made.
  const fifth = await copies.open("c-1", s.saved.id); fifth.close(false); assert.equal(copies.has("c-1"), false);
  const other = await copies.open("c-2", s.saved.id); assert.notEqual(other.folder, first.folder); other.close(true);
  await copies.drop("c-2"); assert.equal(existsSync(other.folder), false);
  // What a closed program left goes at the start, and the same conversation makes its copy again.
  copies.sweep(); for (let i = 0; i < 100 && readdirSync(s.real.workspaces.at).some(n => n.startsWith("conversa-")); i++) await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(readdirSync(s.real.workspaces.at).filter(n => n.startsWith("conversa-")), []);
  const again = await new Copies(s.catalog, s.real, s.clock).open("c-1", s.saved.id); assert.equal(readFileSync(path.join(again.folder, "projeto", "c.txt"), "utf8"), "tres"); again.close(true);
});
test("by the real way, the program reads the copy of the conversation, which stays for the next message and leaves with the conversation", options, async () => {
  const s = await setup(`answer({ texto: "Vi: " + (fs.existsSync("projeto/README.md") ? fs.readFileSync("projeto/README.md", "utf8").trim() : "nada") + (fs.existsSync("projeto/.env") ? " SEGREDO" : ""), perguntas: [], projeto: "", proposta: {} });`);
  writeFileSync(path.join(s.project, ".env"), "SENHA=abc12345");
  const copies = new Copies(s.catalog, s.real, s.clock), chats = new Chats(s.db, s.catalog, s.runs, () => programs(s.catalog, s.real, copies), s.clock), kept = () => readdirSync(s.real.workspaces.at).filter(n => n.startsWith("conversa-"));
  const d = await settled(chats, chats.create({ text: "leia o README", projectId: s.saved.id }).id); assert.equal(d.messages[1]!.text, "Vi: # Soma"); assert.deepEqual(kept(), [`conversa-${d.id}`]);
  writeFileSync(path.join(s.project, "README.md"), "# Soma 2\n"); git(s.project, "commit", "-qam", "x");
  chats.say(d.id, { text: "leia o README de novo" }); assert.equal((await settled(chats, d.id)).messages.at(-1)!.text, "Vi: # Soma 2"); assert.deepEqual(kept(), [`conversa-${d.id}`]);
  const plain = await settled(chats, chats.create({ text: "oi" , projectId: s.saved.id }).id); assert.equal(plain.messages[1]!.text, "Vi: nada"); assert.equal(kept().length, 1);
  await chats.remove(d.id); for (let i = 0; i < 100 && kept().length; i++) await new Promise(r => setTimeout(r, 20)); assert.deepEqual(kept(), []);
  rmSync(path.join(s.project, ".env"));
});

// --- Little thinking, where the time went, and the Claude Code telling what it does ---
import { heard } from "./steps.ts";

test("the forms of the Claude Code: a tool is a step, and the answer comes in pieces", () => {
  assert.deepEqual(heard(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: "/x/projeto/README.md" } }] } })), { text: "Lendo README.md" });
  assert.deepEqual(heard(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Grep", input: { pattern: "frete" } }] } })), { text: "Procurando “frete” no projeto" });
  assert.equal(heard(JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "StructuredOutput", input: { texto: "oi" } }] } })), null);
  assert.deepEqual(heard(JSON.stringify({ type: "stream_event", event: { type: "content_block_start", content_block: { type: "tool_use", name: "StructuredOutput" } } })), { piece: "", fresh: true });
  assert.deepEqual(heard(JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "input_json_delta", partial_json: '{"texto":"O' } } })), { piece: '{"texto":"O' });
  assert.equal(heard(JSON.stringify({ type: "system", subtype: "init" })), null);
});
test("a conversation asks for little thinking, “Pensar mais” asks again without it, and the time of each part is kept", options, async () => {
  const stream = `if (schema.properties.texto) { const ev = e => console.log(JSON.stringify(e)); ev({ type: "system", subtype: "init" });
    setTimeout(() => { ev({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: "projeto/README.md" } }] } }); ev({ type: "stream_event", event: { type: "content_block_start", content_block: { type: "tool_use", name: "StructuredOutput" } } }); ev({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "input_json_delta", partial_json: '{"texto":"Uma resposta que vem ' } } }); }, 900);
    setTimeout(() => answer({ texto: "Uma resposta que vem aos poucos.", perguntas: [], projeto: "", proposta: {} }), 2600); return; }`;
  const s = await setup(stream), copies = new Copies(s.catalog, s.real, Date.now), chats = new Chats(s.db, s.catalog, s.runs, () => programs(s.catalog, s.real, copies), Date.now);
  const { id } = chats.create({ text: "leia o README e me diga o que é", projectId: s.saved.id }); let partial = "", d = chats.detail(id); const steps = new Set<string>();
  assert.equal(d.answering!.silent, false);
  for (let i = 0; i < 400 && d.answering; i++) { partial ||= d.answering.partial; d.answering.steps.forEach(x => steps.add(x.text)); await new Promise(r => setTimeout(r, 25)); d = chats.detail(id); }
  const last = d.messages[1]!, t = last.times!; assert.equal(last.text, "Uma resposta que vem aos poucos."); assert.equal(partial, "Uma resposta que vem", "the words appear before the end"); assert.ok(steps.has("Lendo README.md"), [...steps].join());
  assert.ok(t.open !== null && t.open < 900 && t.first !== null && t.first > 500 && t.write !== null && t.write > 1000, JSON.stringify(t)); assert.equal(last.opened, true); assert.equal(last.deep, undefined);
  const [a] = s.calls(); assert.equal(a.args[a.args.indexOf("--effort") + 1], "low"); assert.equal(a.args[a.args.indexOf("--output-format") + 1], "stream-json"); assert.ok(a.args.includes("--verbose") && a.args.includes("--include-partial-messages") && a.args.includes("--restricted"));
  assert.equal(chats.list().ais.find(x => x.id === "claude-code")!.thinks, true);
  chats.retry(id, { more: true }); d = await settled(chats, id); assert.equal(d.messages.length, 2); assert.equal(d.messages[1]!.deep, true); assert.equal(s.calls()[1]!.args.includes("--effort"), false);
  // A request never asks for little thinking.
  const run = s.runs.create(s.input); await s.runs.advance(run.id); assert.ok(s.calls().slice(2).length > 0 && s.calls().slice(2).every(c => !c.args.includes("--effort")));
});
test("a program that does not know the choice of thinking little is asked again without it, once, and remembered", options, async () => {
  const s = await setup(`if (args.includes("--effort")) { console.error("error: unknown option '--effort'"); process.exit(1); } answer({ texto: "oi", perguntas: [], projeto: "", proposta: {} });`), copies = new Copies(s.catalog, s.real, Date.now), chats = new Chats(s.db, s.catalog, s.runs, () => programs(s.catalog, s.real, copies), Date.now);
  const d = await settled(chats, chats.create({ text: "oi" }).id); assert.equal(d.messages[1]!.text, "oi"); assert.deepEqual(s.calls().map(c => c.args.includes("--effort")), [true, false]); assert.deepEqual(s.calls().map(c => c.args[c.args.indexOf("--tools") + 1]), ["", "Read,Glob,Grep"], "without a folder no tool is given, and the old way comes back whole");
  chats.say(d.id, { text: "e agora?" }); await settled(chats, d.id); assert.deepEqual(s.calls().map(c => c.args.includes("--effort")), [true, false, false]);
});

test("the AI is told the truth about the MCPs: they do not reach it here, and no request may depend on one", options, async () => {
  const s = await setup(""), ai = fake(() => says("ok")), chats = new Chats(s.db, s.catalog, s.runs, () => [ai], s.clock);
  await settled(chats, chats.create({ text: "consulte o banco pelo DBFlux" }).id);
  const told = ai.asked[0]!.instructions; assert.match(told, /MCPs da tela MCPs[^\n]*ainda NÃO chegam às IAs dentro do Primorion/); assert.match(told, /não proponha pedido que dependa de um/); assert.match(told, /Claude Code direto, fora do Primorion/); assert.doesNotMatch(told, /as IAs já podem usá-lo/);
});

test("a bridge of the Primorion: only Claude Code takes it, with no folder and no tool of its own, and nothing is tried again another way", options, async () => {
  const s = await setup(`if (args.includes("--mcp-config")) { console.log(JSON.stringify({ type: "result", subtype: "error", is_error: true, result: "quebrou" })); process.exit(1); } answer({ texto: "oi", perguntas: [], projeto: "", proposta: {} });`, [], false, ""), copies = new Copies(s.catalog, s.real, Date.now), all = programs(s.catalog, s.real, copies);
  const bridge = { name: "primorion-banco", command: process.execPath, args: [], env: { PONTE: "segredo-da-chamada" }, tools: ["list_tables"] }, q = (more: object): TalkQuestion => ({ instructions: "x", talk: [{ author: "voce", text: "quantas tabelas?" }], schema: { type: "object", properties: { texto: { type: "string" } } }, projectId: s.saved.id, chat: "c-1", signal: new AbortController().signal, timeoutMs: 20_000, thinking: () => {}, said: () => {}, waits: () => {}, effort: "leve", ...more });
  assert.deepEqual(all.filter(t => t.bridges).map(t => t.id), ["claude-code"]);
  await assert.rejects(all.find(t => t.id === "codex")!.ask(q({ bridge })), /não pode consultar por esta ponte/); await assert.rejects(s.real.ask("codex", { cwd: s.dir, prompt: "x", schema: {}, budgetUsd: 1, timeoutMs: 1000, signal: new AbortController().signal, bridge }), /só o Claude Code/);
  const reply = await all.find(t => t.id === "claude-code")!.ask(q({ bridge })), calls = s.calls();
  assert.equal(reply.outcome, "outro"); assert.equal(calls.length, 1, "a failure with the bridge is not asked again without the locks");
  const a = calls[0]!.args as string[]; assert.equal(a[a.indexOf("--tools") + 1], ""); assert.equal(a[a.indexOf("--allowedTools") + 1], "mcp__primorion-banco__list_tables"); assert.ok(a.includes("--strict-mcp-config")); assert.doesNotMatch(JSON.stringify(calls[0]), /segredo-da-chamada/); assert.doesNotMatch(calls[0]!.prompt, /As pastas:/);
  assert.equal(copies.has("c-1"), false, "the folder of the project is not opened");
});

test("the AI of a conversation is never changed by the Primorion: when it is not ready the message is refused, with the reason, and only the person chooses another", options, async () => {
  const s = await setup(""), on = { claude: true }, mk = (id: string, name: string, ready: () => boolean) => fake(() => says("ok"), { id, name, readsFolder: true, available: () => ({ ready: ready(), reason: "O limite de uso da sua conta foi atingido." }) });
  const claude = mk("claude-code", "Claude Code", () => on.claude), other = mk("opencode", "opencode", () => true), chats = new Chats(s.db, s.catalog, s.runs, () => [claude, other], s.clock);
  const d = await settled(chats, chats.create({ text: "segredo do projeto: PLANO-ALFA-123", projectId: s.saved.id, ai: "claude-code" }).id); assert.equal(d.ai, "claude-code");
  on.claude = false;
  assert.throws(() => chats.say(d.id, { text: "continue" }), (e: any) => { assert.match(e.message, /Claude Code, que responde nesta conversa, não pode responder agora: O limite de uso da sua conta foi atingido\./); assert.match(e.message, /não troca de IA sozinho/); assert.deepEqual(e.extra.aiOut, { id: "claude-code", name: "Claude Code" }); return true; });
  assert.equal(other.asked.length, 0, "nothing went to another company"); assert.equal(chats.detail(d.id).messages.length, 2, "and the message was not kept half way");
  assert.throws(() => chats.retry(d.id, { more: true }), /não pode responder agora/); assert.equal(other.asked.length, 0);
  // The person chooses: then it goes, whole, and the conversation is of the new one from there on.
  chats.say(d.id, { text: "continue", ai: "opencode" }); const moved = await settled(chats, d.id); assert.equal(moved.ai, "opencode"); assert.match(JSON.stringify(other.asked[0]!.talk), /PLANO-ALFA-123/);
  on.claude = true; chats.say(d.id, { text: "e agora?" }); assert.equal((await settled(chats, d.id)).ai, "opencode", "it does not go back by itself either");
  // A new conversation has no AI yet: the first that is ready answers, as before.
  on.claude = false; assert.equal((await settled(chats, chats.create({ text: "oi" }).id)).ai, "opencode");
});
