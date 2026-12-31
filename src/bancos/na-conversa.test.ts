/** The database inside the engine of the conversation itself: what the AI really receives, message by message. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { options, setup } from "../core/runs/real-fixture.ts";
import { Chats, type ChatDetail } from "../chat/chats.ts";
import { MCP_TRUTH } from "../chat/prompt.ts";
import type { Talker, TalkQuestion } from "../chat/talker.ts";
import { save } from "./ajustes.ts";
import { Bancos, NEW } from "./bancos.ts";
import { bankGate } from "./conversa.ts";
import { TOOLS } from "./regras.ts";

const ID = "11111111-2222-4333-8444-555555555555", PASSWORD = "S3nha-que-nunca-chega#";
const NONE = { tipo: "nenhuma", nome: "", descricao: "", pasta: "", conteudo: "completo", projeto: "", funcionalidade: "", objetivo: "", pronto: [], pastas: [], documento: false, tela: "" };
const settled = async (chats: Chats, id: string): Promise<ChatDetail> => { for (let i = 0; i < 1000; i++) { const d = chats.detail(id); if (!d.answering) return d; await new Promise(r => setTimeout(r, 10)); } throw new Error("não terminou"); };

test("in the conversation: the bridge goes only to the AI that can, after the proof, and the first message already has the database", options, async () => {
  const s = await setup(""), root = mkdtempSync(path.join(tmpdir(), "primorion-na-conversa-"));
  try {
    const asked: TalkQuestion[] = [];
    const ai = (id: string, name: string, bridges: boolean): Talker => ({ id, name, readsFolder: true, ...(bridges ? { bridges: true as const } : {}), available: () => ({ ready: true, reason: "" }),
      ask: async q => { asked.push(q); return { outcome: "respondeu", answer: q.instructions.startsWith("Isto é uma prova") ? { texto: "ok" } : { texto: "Certo.", perguntas: [], projeto: "", proposta: NONE }, tokens: 5 }; } });
    const claude = ai("claude-code", "Claude Code", true), gemini = ai("gemini", "Gemini", false);
    const bancos = new Bancos({ folder: root, vault: { keep: async () => {}, forget: async () => {} }, clock: s.clock, places: () => ({ exe: null, db: path.join(root, "dbflux.db") }) });
    save(root, { connections: [{ id: ID, kind: "postgres", name: "Loja", host: "h", port: 5432, database: "loja", user: "u", file: "", secure: true, mask: true, createdAt: 1, tested: null }], chats: {} });
    const chats = new Chats(s.db, s.catalog, s.runs, () => [claude, gemini], s.clock, 60_000), gate = bankGate(bancos, { room: root, stamp: () => "t", talkers: () => [claude, gemini] });
    chats.bank = gate.hook;

    // No database chosen: the conversation is as it always was.
    const plain = await settled(chats, chats.create({ text: "oi", ai: "claude-code" }).id);
    assert.equal(asked.at(-1)!.bridge, undefined); assert.ok(asked.at(-1)!.instructions.includes(MCP_TRUTH)); assert.doesNotMatch(asked.at(-1)!.instructions, /BANCO DE DADOS/);
    assert.equal(asked.length, 1, "and no proof was spent");

    // Chosen before the conversation exists, and proven here: the very first answer may consult it.
    bancos.setProof("t|claude-code", { ok: true, why: "" }); bancos.choose(NEW, ID);
    const first = chats.create({ text: `Quanto cada cliente comprou? senha: ${PASSWORD}`, ai: "claude-code" }); await settled(chats, first.id);
    const q = asked.at(-1)!;
    assert.deepEqual(q.bridge?.tools, [...TOOLS]); assert.ok(q.bridge!.args.includes(`--conversa=${first.id}`) && q.bridge!.args.includes(`--conexao=${ID}`));
    assert.match(q.instructions, /BANCO DE DADOS: nesta conversa você pode consultar o banco “Loja”/); assert.ok(!q.instructions.includes(MCP_TRUTH), "the sentence that says no MCP reaches the AI is not sent with the bridge");
    assert.equal(q.projectId, null, "with the bridge the AI opens no folder");
    assert.equal(bancos.forChat(first.id).chosen, ID); assert.equal(bancos.forChat(NEW).chosen, null, "taken once");
    // What goes to the AI and to its program has no password. One typed in the conversation as “senha: …” is taken out by the conversation itself
    // (src/telemetry/secrets.ts). Written in the middle of a sentence, without the colon, it is not recognised: said in contratos.md.
    assert.ok(!JSON.stringify([q.instructions, q.talk, q.bridge]).includes(PASSWORD));
    // The older conversation did not get it.
    chats.say(plain.id, { text: "e agora?", ai: "claude-code" }); await settled(chats, plain.id); assert.equal(asked.at(-1)!.bridge, undefined);

    // Another AI in the same conversation: no bridge, and it is told to say so.
    chats.say(first.id, { text: "e por cidade?", ai: "gemini" }); await settled(chats, first.id);
    assert.equal(asked.at(-1)!.bridge, undefined); assert.match(asked.at(-1)!.instructions, /NÃO consegue consultá-lo agora[\s\S]*só o Claude Code/);
    // The person takes the database away: the next answer has none.
    bancos.choose(first.id, null); chats.say(first.id, { text: "obrigado", ai: "claude-code" }); await settled(chats, first.id);
    assert.equal(asked.at(-1)!.bridge, undefined); assert.doesNotMatch(asked.at(-1)!.instructions, /BANCO DE DADOS/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
