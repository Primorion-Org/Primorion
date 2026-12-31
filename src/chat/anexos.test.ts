import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { options, setup } from "../core/runs/real-fixture.ts";
import { Attachments, handOver, pictureOf } from "./anexos.ts";
import { Chats } from "./chats.ts";
import type { Talker, TalkQuestion } from "./talker.ts";
import type { Sight } from "./visao.ts";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg+M9QDwADggGAyZ7mWQAAAABJRU5ErkJggg==", "base64").toString("base64");
const b64 = (t: string | Buffer) => Buffer.from(t).toString("base64"), fresh = (at = { now: Date.now() }) => new Attachments(mkdtempSync(path.join(tmpdir(), "anexos-")), () => at.now);
test("o que cada arquivo é vem do conteúdo, e o que não dá para ler é recusado com o que fazer", () => {
  const a = fresh();
  assert.deepEqual([a.add({ name: "foto.txt", data: PNG }).kind, a.add({ name: "C:\\Users\\ana\\..\\notas.md", data: b64("# Olá") }).name, a.add({ name: "x.pdf", data: b64("%PDF-1.7 x") }).kind], ["imagem", "notas.md", "pdf"]);
  assert.throws(() => a.add({ name: "planilha.xlsx", data: b64(Buffer.from([0x50, 0x4b, 3, 4, 0, 0])) }), /salve como PDF/);
  for (const name of [".env", ".env.local", "chave.pem"]) assert.throws(() => a.add({ name, data: b64("A=1") }), /senhas e chaves/);
  assert.throws(() => a.add({ name: "vazio.txt", data: "" }), /vazio/); assert.throws(() => a.waiting(["../../etc/pas"]), /não existe/); assert.throws(() => a.show("c-x", "000000000000"), /não está mais/);
});
test("o texto vai sem senhas e cortado, e o que nunca foi enviado sai depois de um dia", () => {
  const at = { now: Date.now() }, folder = mkdtempSync(path.join(tmpdir(), "anexos-")), a = new Attachments(folder, () => at.now), f = a.add({ name: "conf.txt", data: b64(`postgres://ana:S3nhaForte99@h/db ${"x".repeat(300)}`) });
  a.keep("c-1", [f]); const said = a.words("c-1", f, 120)!; assert.doesNotMatch(said, /S3nhaForte99/); assert.match(said, /cortado aqui/);
  a.add({ name: "y.txt", data: b64("y") }); at.now += 2 * 86_400_000; new Attachments(folder, () => at.now); assert.deepEqual(readdirSync(path.join(folder, "_novos")), []);
  const to = mkdtempSync(path.join(tmpdir(), "pergunta-")), away = handOver([a.hand("c-1", f)!], to); assert.equal(readdirSync(path.join(to, "_anexos")).length, 1); away(); assert.equal(existsSync(path.join(to, "_anexos")), false);
  a.drop("c-1"); assert.equal(a.words("c-1", f, 10), null);
});
test("na conversa: quem vê recebe a imagem, quem não vê é avisado antes, e apagar a conversa apaga os anexos", options, async () => {
  const s = await setup(""), asked: TalkQuestion[] = [], make = (id: string, more: object): Talker => ({ id, name: id, readsFolder: false, available: () => ({ ready: true, reason: "" }), ask: async q => { asked.push(q); if (q.files) assert.ok(existsSync(q.files[0]!.from)); return { outcome: "respondeu", answer: { texto: "ok", perguntas: [], projeto: "", proposta: { tipo: "nenhuma" } }, tokens: 1 }; }, ...more });
  const chats = new Chats(s.db, s.catalog, s.runs, () => [make("ve", { sees: { kinds: ["imagem", "pdf"], way: "pasta" } }), make("cega", {})], s.clock, 60_000), files = chats.files = fresh(), settled = async (id: string) => { for (let i = 0; i < 500 && chats.detail(id).answering; i++) await new Promise(r => setTimeout(r, 10)); return chats.detail(id); };
  const pic = files.add({ name: "tela.png", data: PNG }), note = files.add({ name: "nota.txt", data: b64("preço 42") });
  assert.throws(() => chats.create({ text: "veja", ai: "cega", files: [pic.id] }), /não lê imagem/); assert.equal(chats.list().chats.length, 0, "nothing was written");
  const { id } = chats.create({ text: "veja", ai: "ve", files: [pic.id, note.id] }), d = await settled(id);
  assert.deepEqual(d.messages[0]!.files?.map(f => f.name), ["tela.png", "nota.txt"]); assert.match(asked[0]!.talk.at(-1)!.text, new RegExp(`_anexos/${pic.id}\\.png`)); assert.match(asked[0]!.talk.at(-1)!.text, /preço 42/); assert.equal(asked[0]!.files?.length, 1);
  chats.say(id, { text: "e agora?" }); await settled(id); assert.equal(asked[1]!.files?.length, 1, "it still has the picture of before");
  chats.say(id, { text: "e você?", ai: "cega" }); await settled(id); assert.equal(asked[2]!.files, undefined); assert.match(asked[2]!.talk[0]!.text, /não consegue abrir/);
  assert.equal(files.show(id, pic.id).type, "image/png"); await chats.remove(id); assert.throws(() => files.show(id, pic.id), /não está mais/);
});
test("a cópia menor fica ao lado da original, só para quem tem limite", () => {
  const a = fresh(), f = a.add({ name: "foto.png", data: PNG }), small = Buffer.from([0xff, 0xd8, 0xff, 9]);
  assert.throws(() => a.lighten(f.id, { data: PNG }), /imagem menor/); assert.throws(() => a.lighten(a.add({ name: "n.txt", data: b64("x") }).id, { data: small.toString("base64") }), /imagem menor/); a.lighten(f.id, { data: small.toString("base64") });
  a.keep("c-1", [f]); const h = a.hand("c-1", f)!, sight = { kinds: ["imagem"], way: "junto" } as const; assert.equal(a.show("c-1", f.id).data, PNG, "the original is the one on the screen");
  assert.equal(pictureOf(h, sight)?.type, "image/png"); assert.equal(pictureOf(h, { ...sight, most: 10 })?.type, "image/jpeg"); assert.equal(pictureOf(h, { ...sight, side: 100 })?.type, "image/jpeg"); assert.equal(pictureOf(h, { ...sight, most: 2 }), null);
});
test("ao trocar de IA, as imagens de antes não vão, e quem tem limite recebe só as últimas", options, async () => {
  const s = await setup(""), asked: [string, TalkQuestion][] = []; let fail = false;
  const make = (id: string, sees: Sight | undefined): Talker => ({ id, name: id, readsFolder: false, ...(sees ? { sees } : {}), available: () => ({ ready: true, reason: "" }), ask: async q => { asked.push([id, q]); return fail ? { outcome: "outro", detail: "caiu", tokens: 1 } : { outcome: "respondeu", answer: { texto: "ok", perguntas: [], projeto: "", proposta: { tipo: "nenhuma" } }, tokens: 1 }; } });
  const chats = new Chats(s.db, s.catalog, s.runs, () => [make("um", { kinds: ["imagem", "pdf"], way: "pasta" }), make("dois", { kinds: ["imagem"], way: "junto", many: 2 }), make("cega", undefined)], s.clock, 60_000), files = chats.files = fresh(), pic = () => files.add({ name: "tela.png", data: PNG }).id;
  const settled = async (id: string) => { for (let i = 0; i < 500 && chats.detail(id).answering; i++) await new Promise(r => setTimeout(r, 10)); }, last = () => [asked.at(-1)![0], asked.at(-1)![1].files?.length ?? 0];
  const { id } = chats.create({ text: "veja", ai: "um", files: [pic()] }); await settled(id); chats.say(id, { text: "e isto?", ai: "dois" }); await settled(id);
  assert.deepEqual(last(), ["dois", 0], "it was not sent to the other company"); assert.match(asked.at(-1)![1].talk[0]!.text, /não foi enviada a você agora/);
  chats.say(id, { text: "agora sim", files: [pic(), pic()] }); await settled(id); assert.deepEqual(last(), ["dois", 2]); assert.match(asked.at(-1)![1].talk.at(-1)!.text, /Vai junto com esta conversa/);
  chats.say(id, { text: "e então?" }); await settled(id); assert.deepEqual(last(), ["dois", 2], "the same AI still has them"); chats.say(id, { text: "mais", files: [pic()] }); await settled(id); assert.deepEqual(last(), ["dois", 1]);
  assert.throws(() => chats.say(id, { text: "três", files: [pic(), pic(), pic()] }), /até 2 imagens/); assert.throws(() => chats.say(id, { text: "pdf", files: [files.add({ name: "a.pdf", data: b64("%PDF-1.7") }).id] }), /não lê PDF/);
  chats.say(id, { text: "volta", ai: "um" }); await settled(id); assert.deepEqual(last(), ["um", 1], "only the one that it had already received");
  fail = true; chats.say(id, { text: "de novo", files: [pic()] }); await settled(id); assert.throws(() => chats.retry(id, { ai: "cega" }), /não lê imagem/); fail = false; chats.retry(id, { ai: "dois" }); await settled(id); assert.deepEqual(last(), ["dois", 1], "the question goes whole to who answers it");
});
