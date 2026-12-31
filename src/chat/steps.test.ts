import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { options, setup } from "../core/runs/real-fixture.ts";
import { Chats, type ChatDetail } from "./chats.ts";
import { commandStep, follow, heard } from "./steps.ts";
import { programs } from "./talker.ts";

test("a command is told by what it does, in simple words", () => {
  for (const [command, words] of [
    [`/bin/bash -lc "sed -n '1,220p' projeto/README.md"`, "Lendo README.md"], ["bash -lc 'cat projeto/src/loja.ts'", "Lendo loja.ts"], ["cat 'projeto/meu texto.md'", "Lendo meu texto.md"], ["head -n 40 projeto/a.ts", "Lendo a.ts"], [["bash", "-lc", "nl -ba projeto/b.ts | sed -n '1,20p'"], "Lendo b.ts"],
    [`/bin/bash -lc 'rg -n "estoque" projeto'`, "Procurando “estoque” no projeto"], ['rg -n "foo|bar\\(" -g "*.ts" projeto', "Procurando no projeto"], ["grep -rn total projeto", "Procurando “total” no projeto"], ["rg --files projeto", "Olhando as pastas do projeto"],
    ["cd projeto && ls -la", "Olhando as pastas do projeto"], ["pwd", "Olhando as pastas do projeto"], ["git log -5", "Vendo o histórico do projeto"], ["node conta.js", "Conferindo o projeto"], [undefined, "Olhando as pastas do projeto"],
  ] as const) assert.equal(commandStep(command), words, String(command));
  assert.equal(commandStep(`cat "$(printf '<img src=x>')"`), "Lendo arquivos do projeto");
});
test("each program tells in its own form, and what is not a step says nothing", () => {
  const h = (e: object) => heard(JSON.stringify(e));
  assert.deepEqual(h({ type: "item.started", item: { type: "command_execution", command: "bash -lc 'cat README.md'" } }), { text: "Lendo README.md" }); assert.equal(h({ type: "item.completed", item: { type: "command_execution", command: "cat x", aggregated_output: "y" } }), null);
  assert.deepEqual(h({ type: "item.completed", item: { type: "reasoning", text: "segredos do modelo" } }), { text: "Pensando na resposta" }); assert.deepEqual(h({ type: "item.completed", item: { type: "agent_message", text: "{}" } }), { raw: "{}" });
  assert.deepEqual(h({ event: "step_update", step_update: { state: "RUNNING", step_type: "tool", tool_name: "view_file", tool_info: { name: "view_file", input: { AbsolutePath: "/a/b/loja.ts" } } } }), { text: "Lendo loja.ts" });
  assert.deepEqual(h({ type: "tool_use", part: { tool: "grep", state: { input: { pattern: "estoque" } } } }), { text: "Procurando “estoque” no projeto" }); assert.deepEqual(h({ type: "tool_use", part: { tool: "read", state: { input: { filePath: "C:\\x\\a.md" } } } }), { text: "Lendo a.md" });
  for (const no of ["", "x", "{}", "null", "[]", '{"type":"thread.started"}', '{"type":"tool_use","part":{"tool":"novidade"}}']) assert.equal(heard(no), null, no);
});
test("follows only the folder that carries the mark, also inside of the script of the Linux, and says when there is none", options, async () => {
  const at = mkdtempSync(path.join(tmpdir(), "agent-harness-")), other = mkdtempSync(path.join(tmpdir(), "agent-harness-")), did: string[] = [], said: string[] = [], over = new AbortController(); let lost = 0;
  const told = { did: (t: string) => { did.push(t); }, said: (t: string) => { said.push(t); }, lost: () => { lost++; } }, event = (command: string) => `${JSON.stringify({ type: "item.started", item: { type: "command_execution", command } })}\n`;
  try {
    writeFileSync(path.join(other, "stdin"), "outra pergunta"); writeFileSync(path.join(other, "stdout"), event("cat errado.md"));
    writeFileSync(path.join(at, "stdin"), `base64 -d <<'FIM'\n${Buffer.from("regras (marca-certa) conversa").toString("base64")}\nFIM\n`); const line = event("cat certo.md");
    writeFileSync(path.join(at, "stdout"), line.slice(0, 20)); const going = follow("marca-certa", told, over.signal, 15);
    await new Promise(r => setTimeout(r, 400)); assert.deepEqual(did, [], "half a line waits"); appendFileSync(path.join(at, "stdout"), line.slice(20) + event("ls") + `${JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: '{"texto":"Olá, Ana"}' } })}\n`);
    await new Promise(r => setTimeout(r, 400)); over.abort(); await going; assert.deepEqual([did, said, lost], [["Lendo certo.md", "Olhando as pastas do projeto"], ["Olá, Ana"], 0]);
    await follow("ninguem", told, new AbortController().signal, 10, 50); assert.equal(lost, 1);
  } finally { rmSync(at, { recursive: true }); rmSync(other, { recursive: true }); mkdirSync(at); rmSync(at, { recursive: true }); }
});
test("the Codex tells each step while it works, and the answer keeps them; the Claude Code tells too", options, async () => {
  const s = await setup(`answer({ texto: "oi", perguntas: [], projeto: "", proposta: {} });`, undefined, false, `if (schema.properties.texto) { event({ type: "thread.started" }); event({ type: "item.started", item: { type: "command_execution", command: "bash -lc 'cat projeto/README.md'" } }); setTimeout(() => answer({ texto: "É uma soma.", perguntas: [], projeto: "", proposta: {} }), 2500); return; }`);
  const chats = new Chats(s.db, s.catalog, s.runs, () => programs(s.catalog, s.real), Date.now), { id } = chats.create({ text: "o que é? leia o README", projectId: s.saved.id, ai: "codex" }), seen = new Set<string>(); let d: ChatDetail = chats.detail(id);
  assert.equal(d.answering!.usual, null); assert.equal(d.answering!.silent, false);
  for (let i = 0; i < 400 && d.answering; i++) { d.answering.steps.forEach(x => seen.add(x.text)); await new Promise(r => setTimeout(r, 25)); d = chats.detail(id); }
  assert.deepEqual([...seen].slice(0, 3), ["Preparando uma cópia da pasta do projeto", "Codex está pensando na resposta", "Lendo README.md"]); const last = d.messages[1]!; assert.equal(last.text, "É uma soma."); assert.ok(last.steps!.some(x => x.text === "Lendo README.md" && x.ms > 500));
  chats.say(id, { text: "e agora?", ai: "claude-code" }); d = chats.detail(id); assert.equal(d.answering!.silent, false); for (let i = 0; i < 400 && chats.detail(id).answering; i++) await new Promise(r => setTimeout(r, 25));
  chats.say(id, { text: "de novo", ai: "codex" }); assert.deepEqual(chats.detail(id).answering!.usual, { ms: last.ms, of: 1 }); await chats.stop(id);
});
