import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Catalog } from "../catalog/registry.ts";
import { samples, SOUND_IDS, soundChoice, wav } from "../catalog/sounds.ts";
import { openDatabase } from "../persistence/database.ts";
import { ofChat, ofInstall, ofRun, ofTalk, Sounds, type Going, type Order, type Ring } from "./sounds.ts";
import { GOOD, options, setup, WRITE } from "../core/runs/real-fixture.ts";
import { startServer } from "./server.ts";

/** A desk with things going on, and the hour in the hand of the test. */
function desk(settings: Record<string, string> = {}, program = true) {
  const played: string[] = [], orders: Order[] = [], now = { at: 1_000_000 }; let going: Going[] = [];
  const sounds = new Sounds({ clock: () => now.at, going: () => going, settings: () => settings, every: 60_000, ...(program ? { play: (o: Order) => { played.push(o.sound); orders.push(o); } } : {}) });
  const put = (...all: [string, Ring | null, boolean?][]) => { going = all.map(([id, end, asks]) => ({ id, end: () => end, ...(asks ? { asks } : {}) })); sounds.look(); };
  return { sounds, played, orders, put, wait: (ms: number) => { now.at += ms; } };
}
test("toca uma vez quando algo termina, e nunca por um fato de antes de abrir", t => {
  const { sounds, played, put, wait } = desk(); t.after(() => sounds.close());
  put(); assert.deepEqual(played, []);
  put(["R-1", { sound: "terminou" }]); assert.deepEqual(played, [], "começar não toca");
  put(); put(); assert.deepEqual(played, ["terminou"]);
  wait(10_000); put(["R-1", { sound: "precisa" }]); put(); assert.deepEqual(played, ["terminou", "precisa"]);
  wait(10_000); put(["R-2", null]); put(); assert.equal(played.length, 2, "o que a pessoa interrompeu não toca");
});
test("várias coisas juntas tocam uma vez, a mais importante; e o que pede a pessoa no meio também toca", t => {
  const { sounds, played, put, wait } = desk(); t.after(() => sounds.close());
  put(["a", { sound: "terminou" }], ["b", { sound: "falhou" }], ["c", { sound: "precisa" }], ["d", { sound: "terminou" }]); put(["d", { sound: "terminou" }]); assert.deepEqual(played, ["precisa"]);
  wait(1000); put(); assert.deepEqual(played, ["precisa"]);
  wait(10_000); put(["e", { sound: "terminou" }]); put(); wait(1000); put(["f", { sound: "precisa" }]); put(); assert.deepEqual(played, ["precisa", "terminou", "precisa"], "o mais importante não se perde");
  wait(10_000); put(["i", null]); put(["i", null, true]); put(["i", null, true]); assert.equal(played.length, 4, "a instalação pediu a pessoa, uma vez");
});
test("as escolhas: desligar tudo, desligar um, o volume, e ficar quieto na frente", t => {
  const once = (settings: Record<string, string>, ring: Ring, front = false) => { const d = desk(settings); t.after(() => d.sounds.close()); if (front) d.sounds.inFront(true); d.put(["x", ring]); d.put(); return d.orders[0]; };
  assert.deepEqual(once({}, { sound: "terminou" }), { sound: "terminou", volume: "medio", quiet: false, now: false });
  assert.equal(once({ sounds: "off" }, { sound: "terminou" }), undefined);
  assert.equal(once({ soundsOff: "terminou" }, { sound: "terminou" }), undefined);
  assert.equal(once({ soundsOff: "terminou", soundsVolume: "alto" }, { sound: "falhou" })?.volume, "alto");
  assert.equal(once({}, { sound: "terminou" }, true)?.sound, "terminou");
  assert.equal(once({ soundsFront: "off" }, { sound: "terminou" }, true), undefined);
  assert.equal(once({ soundsFront: "off" }, { sound: "terminou" })?.quiet, true, "a janela do programa quem sabe é ele");
  assert.equal(once({}, { sound: "terminou", alone: true }, true), undefined, "quem conversa já está vendo a resposta");
  const d = desk({ sounds: "off", soundsVolume: "baixo" }); t.after(() => d.sounds.close()); assert.equal(d.sounds.hear("falhou"), true); assert.deepEqual(d.orders, [{ sound: "falhou", volume: "baixo", quiet: false, now: true }]);
});
test("sem o programa, só uma das telas abertas toca, e um som velho não toca mais", t => {
  const { sounds, put, wait } = desk({}, false); t.after(() => sounds.close());
  put(["R-1", { sound: "terminou" }]); put(); const { id, sound } = sounds.pending()!; assert.equal(sound, "terminou");
  assert.deepEqual([sounds.take(id), sounds.take(id), sounds.pending()], [true, false, null]);
  wait(10_000); put(["R-2", { sound: "falhou" }]); put(); const old = sounds.pending()!.id; wait(60_000); assert.deepEqual([sounds.pending(), sounds.take(old), sounds.hear("falhou")], [null, false, false]);
});
test("cada fim vira a ocasião certa, como nos avisos do canto", () => {
  const run = (state: string, stopped: string | null, reason = "") => ({ state, stopped, blockedReason: reason }) as Parameters<typeof ofRun>[0];
  assert.deepEqual([ofRun(run("COMPLETED", null), "apply"), ofRun(run("AWAITING_APPROVAL", null), "result"), ofRun(run("BLOCKED", "pergunta"), "questions"), ofRun(run("BLOCKED", "falha", "Programar: erro"), "attention"), ofRun(run("BLOCKED", "falha", "Nenhuma IA (Claude: sem conexão com a conta)."), "attention"), ofRun(run("BLOCKED", "limite"), "attention"), ofRun(run("BLOCKED", "interrompida"), "attention"), ofRun(run("CANCELLED", null), null)].map(r => r?.sound), ["terminou", "precisa", "precisa", "falhou", "precisa", "precisa", undefined, undefined]);
  assert.deepEqual([ofTalk({ author: "ia", body: "Sim." }), ofTalk({ author: "harness", body: "Você interrompeu a resposta." }), ofTalk({ author: "harness", body: "Não consegui a resposta: x" })].map(r => r?.sound), ["terminou", undefined, "falhou"]);
  assert.deepEqual([ofChat({ author: "ia", state: "pronta" }), ofChat({ author: "ia", state: "pronta", questions: [{}] as never }), ofChat({ author: "ia", state: "falhou", problem: { kind: "conta", text: "" } }), ofChat({ author: "ia", state: "falhou", problem: { kind: "tempo", text: "" } }), ofChat({ author: "ia", state: "parada" })].map(r => r?.sound), ["terminou", "precisa", "precisa", "falhou", undefined]);
  const install = (more: object) => ofInstall({ state: "done", kind: "install", restart: false, queue: [], ...more } as never)?.sound;
  assert.deepEqual([install({}), install({ queue: ["Git"] }), install({ state: "failed" }), install({ restart: true }), install({ kind: "logout" }), ofInstall(null)], ["terminou", undefined, "falhou", "precisa", undefined, null]);
});
test("os arquivos do programa são os toques deste código: curtos, sem estourar e diferentes entre si", () => {
  for (const id of SOUND_IDS) {
    const all = samples(id), top = all.reduce((m, v) => Math.max(m, Math.abs(v)), 0), file = readFileSync(new URL(`../../programa/sons/${id}.wav`, import.meta.url));
    assert.ok(all.length / 22_050 < 1 && all.length / 22_050 > .3, id); assert.ok(top > .2 && top < .75, `${id}: ${top}`); assert.ok(Math.abs(all[0]!) + Math.abs(all.at(-1)!) < .01, "sem estalo");
    assert.ok(Buffer.from(wav(id)).equals(file), `${id}: rode node scripts/sons.ts`);
  }
  assert.equal(new Set(SOUND_IDS.map(id => samples(id).length)).size, 3);
});
test("as escolhas ficam guardadas uma a uma, e o que não existe é recusado", () => {
  const c = new Catalog(openDatabase(":memory:"), Date.now); c.seed();
  assert.deepEqual(soundChoice(c.settings()), { on: true, quiet: false, volume: "medio", off: [] });
  c.saveSettings({ sound: { id: "terminou", on: false } }); c.saveSettings({ sound: { id: "falhou", on: false } }); c.saveSettings({ sound: { id: "terminou", on: true }, soundsVolume: "alto", soundsFront: "off" });
  assert.deepEqual(soundChoice(c.settings()), { on: true, quiet: true, volume: "alto", off: ["falhou"] });
  for (const bad of [{ soundsVolume: "9" }, { sound: { id: "constructor", on: false } }, { sounds: "x" }]) assert.throws(() => c.saveSettings(bad));
});
test("pela porta do servidor: “Ouvir” vai para o programa, e sem ele a tela fica sabendo que é com ela", async t => {
  const folder = mkdtempSync(path.join(tmpdir(), "sons-")); t.after(() => rmSync(folder, { recursive: true, force: true }));
  const heard: Order[] = [], ask = async (s: Awaited<ReturnType<typeof startServer>>, path: string, body: object) => (await fetch(`${s.url}/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.token}` }, body: JSON.stringify(body) })).json();
  for (const program of [true, false]) {
    const s = await startServer({ port: 0, databasePath: path.join(folder, `${program}.sqlite`), ...(program ? { onSound: (o: Order) => { heard.push(o); } } : {}) }); t.after(() => s.close().catch(() => {}));
    assert.deepEqual(await ask(s, "sounds/hear", { sound: "precisa" }), { played: program }); assert.deepEqual(await ask(s, "sounds/take", { id: 1 }), { play: false }); assert.match((await ask(s, "sounds/hear", { sound: "x" })).error, /Som/);
    await s.close();
  }
  assert.deepEqual(heard, [{ sound: "precisa", volume: "medio", quiet: false, now: true }]);
});
test("um pedido conduzido de ponta a ponta: toca quando pede a pessoa, e o que ela mesma parou fica quieto", { ...options, timeout: 120_000 }, async t => {
  const s = await setup(`${WRITE(GOOD)} if (/parar aqui/.test(prompt)) { fs.writeFileSync("lixo.txt", "x"); while (true) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }`), heard: string[] = [];
  const server = await startServer({ port: 0, databasePath: path.join(s.dir, "sons.sqlite"), real: s.real, onSound: o => { heard.push(o.sound); } }); t.after(() => server.close());
  const send = async (route: string, body?: object) => { const r = await fetch(`${server.url}/api/${route}`, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), headers: { "Content-Type": "application/json", Authorization: `Bearer ${server.token}` } }), v = await r.json() as any; assert.ok(r.ok, v.error); return v; };
  const until = async (ok: () => boolean | Promise<boolean>) => { for (let i = 0; i < 600 && !await ok(); i++) await new Promise(r => setTimeout(r, 100)); assert.ok(await ok()); }, state = async (id: string) => (await send("state")).runs.find((r: any) => r.id === id);
  const team = (await send("state")).agents.map((a: any) => a.id), project = await send("projects", { name: "Soma", description: "", rootPath: s.project, workflowId: "implementacao", team, allowAgents: true, checks: ["node teste.mjs"], mainKind: "completo", parts: [] });
  const make = (title: string) => send("runs", { ...s.input, projectId: project.id, title, pace: "decisao", requireApproval: true });
  const { id } = await make("Criar soma"); await send(`runs/${id}/advance`, {});
  await until(() => heard.length === 1); assert.deepEqual(heard, ["precisa"]); assert.equal((await state(id)).waits, "checks");
  const { id: stopped } = await make("parar aqui"); await send(`runs/${stopped}/advance`, {}); await until(async () => !!(await state(stopped)).working && (await state(stopped)).going?.name !== null); await send(`runs/${stopped}/stop`, {}); await until(async () => !(await state(stopped)).working);
  await new Promise(r => setTimeout(r, 2500)); assert.deepEqual(heard, ["precisa"]);
});
test("an answer that took long rings even with the Primorion in front", () => {
  assert.deepEqual([ofChat({ author: "ia", state: "pronta", ms: 63_000 }), ofChat({ author: "ia", state: "pronta", ms: 4000 })], [{ sound: "terminou", alone: false }, { sound: "terminou", alone: true }]);
});
