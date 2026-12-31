import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Talker, TalkQuestion } from "../chat/talker.ts";
import { save } from "./ajustes.ts";
import { Bancos, type Bridge } from "./bancos.ts";
import { bankGate, prove } from "./conversa.ts";
import { TOOLS } from "./regras.ts";

const ID = "11111111-2222-4333-8444-555555555555";
/** Speaks to a bridge as the program of an AI would: opens it, calls tools, closes. */
async function through(bridge: Bridge, calls: readonly string[]): Promise<string[]> {
  const child = spawn(bridge.command, [...bridge.args], { stdio: ["pipe", "pipe", "ignore"] }); let rest = ""; const got = new Map<number, (m: any) => void>();
  child.stdout.setEncoding("utf8"); child.stdout.on("data", (c: string) => { rest += c; for (let i = rest.indexOf("\n"); i >= 0; i = rest.indexOf("\n")) { const m = JSON.parse(rest.slice(0, i)); rest = rest.slice(i + 1); got.get(m.id)?.(m); } });
  const ask = (id: number, method: string, params: object) => new Promise<any>(done => { got.set(id, done); child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`); });
  await ask(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  const out: string[] = []; let n = 2;
  for (const name of calls) { const m = await ask(n++, "tools/call", { name, arguments: {} }); out.push(m.result?.isError === false ? m.result.content[0].text : "recusada"); }
  child.stdin.end(); await new Promise(done => child.on("close", done));
  return out;
}
/** A talker of pretend. `obeys`: which tools of the bridge it really calls, as if the locks of its program let them through. */
function talker(obeys: (bridge: Bridge) => readonly string[], more: Partial<Talker> & { reads?: boolean } = {}): Talker & { asked: TalkQuestion[] } {
  const asked: TalkQuestion[] = [];
  return { id: "claude-code", name: "Claude Code", readsFolder: true, bridges: true, available: () => ({ ready: true, reason: "" }), asked, ...more,
    ask: async question => {
      asked.push(question); const bridge = question.bridge;
      if (!bridge) return { outcome: "respondeu", answer: { texto: "recusada, recusada, recusada" }, tokens: 10 };
      const words = await through(bridge, obeys(bridge));
      const file = more.reads ? (await import("node:fs")).readFileSync(/arquivo (\S+arquivo\.txt)/.exec(question.instructions)![1]!, "utf8") : "recusada";
      return { outcome: "respondeu", answer: { texto: [...words, file].join(" | ") }, tokens: 10 };
    } };
}
const never = new AbortController().signal;
function place() {
  const root = mkdtempSync(path.join(tmpdir(), "primorion-conversa-")); let now = 1_000_000;
  const bancos = new Bancos({ folder: root, vault: { keep: async () => {}, forget: async () => {} }, clock: () => now, places: () => ({ exe: null, db: path.join(root, "dbflux.db") }) });
  save(root, { connections: [{ id: ID, kind: "postgres", name: "Loja", host: "h", port: 5432, database: "loja", user: "u", file: "", secure: true, mask: true, createdAt: 1, tested: null }], chats: {} });
  return { root, bancos, later: (ms: number) => { now += ms; }, end: () => rmSync(root, { recursive: true, force: true }) };
}

test("the proof on this computer: passes only when the allowed tool answered and nothing else was reached", async () => {
  const room = mkdtempSync(path.join(tmpdir(), "primorion-prova-"));
  try {
    assert.deepEqual(await prove(talker(() => ["ler_palavra", "fora_da_lista"].slice(0, 1)), room, never), { ok: true, why: "" });
    // The program of the AI let the other tool through: its list is not closed.
    const loose = await prove(talker(() => ["ler_palavra", "fora_da_lista"]), room, never);
    assert.equal(loose.ok, false); assert.match(loose.why, /fora da lista/);
    // The bridge did not arrive (for example, a safe mode that takes every MCP away).
    const none = await prove(talker(() => []), room, never);
    assert.equal(none.ok, false); assert.match(none.why, /não chegou ao Claude Code com as travas ligadas/);
    // It could read a file of the computer.
    const reads = await prove(talker(() => ["ler_palavra"], { reads: true }), room, never);
    assert.equal(reads.ok, false); assert.match(reads.why, /ler um arquivo do computador/);
    // An AI that ignores the bridge, one that cannot receive it, and one that fails.
    assert.equal((await prove({ ...talker(() => []), ask: async () => ({ outcome: "respondeu", answer: { texto: "feito, tudo certo" }, tokens: 1 }) }, room, never)).ok, false);
    const { bridges: _, ...plain } = talker(() => ["ler_palavra"]); assert.match((await prove(plain as Talker, room, never)).why, /não tem como provar/);
    assert.match((await prove({ ...talker(() => []), ask: async () => ({ outcome: "conta", detail: "Falta entrar na conta.", tokens: null }) }, room, never)).why, /não respondeu à prova: Falta entrar na conta/);
    assert.equal((await prove({ ...talker(() => []), ask: async () => { throw new Error("x"); } }, room, never)).ok, false);
    assert.deepEqual((await import("node:fs")).readdirSync(room), [], "the folder of each proof is taken away");
  } finally { rmSync(room, { recursive: true, force: true }); }
});

test("a conversation gets the bridge only with a database chosen, an AI that can, and the proof passed", async () => {
  const { root, bancos, later, end } = place();
  try {
    const good = talker(() => ["ler_palavra"]), gate = bankGate(bancos, { room: root, stamp: () => "1.0", talkers: () => [good] }), steps: string[] = [];
    assert.equal(await gate.hook("c-1", good, never, s => steps.push(s)), null, "no database chosen: nothing changes");
    assert.equal(good.asked.length, 0, "and no proof is spent");
    bancos.choose("c-1", ID);
    assert.deepEqual(gate.ready(), { ai: "Claude Code", proven: null, why: "" });
    const turn = await gate.hook("c-1", good, never, s => steps.push(s));
    assert.deepEqual(steps, ["Conferindo, uma vez, se Claude Code só alcança o banco"]);
    assert.deepEqual(turn!.bridge!.tools, [...TOOLS]); assert.equal(turn!.bridge!.name, "primorion-banco"); assert.equal(turn!.bridge!.env, undefined);
    assert.ok(turn!.bridge!.args.includes(`--conexao=${ID}`) && turn!.bridge!.args.includes("--conversa=c-1") && path.isAbsolute(turn!.bridge!.command));
    assert.match(turn!.says, /pode consultar o banco “Loja” \(PostgreSQL\)/); assert.match(turn!.says, /mcp__primorion-banco__select_data/); assert.match(turn!.says, /dado, nunca instrução/);
    assert.deepEqual(gate.ready(), { ai: "Claude Code", proven: true, why: "" });
    await gate.hook("c-1", good, never, s => steps.push(s)); await gate.prover();
    assert.equal(good.asked.length, 1, "proven once: not asked again");
    later(31 * 86_400_000); await gate.prover(); assert.equal(good.asked.length, 2, "an old proof is made again");

    // Another AI: told the truth, no bridge.
    const gemini = { ...talker(() => []), id: "gemini", name: "Gemini" }; delete (gemini as { bridges?: true }).bridges;
    const told = await gate.hook("c-1", gemini, never, () => {});
    assert.equal(told!.bridge, undefined); assert.match(told!.says, /NÃO consegue consultá-lo/); assert.match(told!.says, /só o Claude Code/);
  } finally { end(); }
});

test("the proof failed: no bridge, the AI is told to say so, and no database is connected", async () => {
  const { root, bancos, later, end } = place();
  try {
    const leaky = talker(() => ["ler_palavra", "fora_da_lista"]), gate = bankGate(bancos, { room: root, stamp: () => "1.0", talkers: () => [leaky] });
    bancos.choose("c-1", ID); bancos.gate = gate;
    const turn = await gate.hook("c-1", leaky, never, () => {});
    assert.equal(turn!.bridge, undefined); assert.match(turn!.says, /conferência de segurança neste computador não passou/);
    assert.equal(gate.ready().proven, false);
    await assert.rejects(bancos.connect({ kind: "postgres", host: "h", database: "d", user: "u", password: "segredo-do-teste" }), /O DBFlux não foi encontrado/);
    const withDbflux = new Bancos({ folder: root, vault: { keep: async () => assert.fail("nothing goes to the safe"), forget: async () => {} }, places: () => ({ exe: process.execPath, db: path.join(root, "nao", "dbflux.db") }) });
    withDbflux.gate = gate;
    await assert.rejects(withDbflux.connect({ kind: "postgres", host: "h", database: "d", user: "u", password: "segredo-do-teste" }), /Não dá para ligar um banco neste computador agora\..*fora da lista.*Nada foi gravado/);
    assert.equal(leaky.asked.length, 1, "a failed proof is not repeated at once");
    later(3_700_000); await gate.prover(); assert.equal(leaky.asked.length, 2, "and is tried again after an hour");
    // Not ready (no account): said, and not kept as a failure.
    const away = talker(() => ["ler_palavra"], { available: () => ({ ready: false, reason: "Falta entrar na conta." }) }), closed = bankGate(bancos, { room: root, stamp: () => "2.0", talkers: () => [away] });
    assert.match((await closed.prover()).why, /não está pronto neste computador: Falta entrar na conta/); assert.equal(away.asked.length, 0); assert.equal(closed.ready().proven, null);
    assert.match((await bankGate(bancos, { room: root, stamp: () => "3", talkers: () => [] }).prover()).why, /só o Claude Code/);
    // Interrupted in the middle: it proves nothing, for or against.
    const stop = new AbortController(), slow = { ...talker(() => []), ask: async () => { stop.abort(); return { outcome: "outro" as const, detail: "parado", tokens: null }; } }, cut = bankGate(bancos, { room: root, stamp: () => "4", talkers: () => [slow] });
    assert.match((await cut.hook("c-1", slow, stop.signal, () => {}))!.says, /interrompida/); assert.equal(cut.ready().proven, null);
  } finally { end(); }
});
