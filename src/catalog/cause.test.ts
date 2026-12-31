import assert from "node:assert/strict";
import { test } from "node:test";
import { causeOf, lower } from "./cause.ts";

const of = (blockedReason: string | null, state = "BLOCKED") => causeOf({ state, blockedReason });
test("a conta que caiu diz qual é, com o nome da etapa na frente ou não, e no texto antigo", () => {
  for (const reason of ["Planejamento: Falta entrar na conta do Claude Code. Em Configurações, IAs, clique em “Entrar na conta”.", "Falta entrar na conta do Claude Code. Em Configurações.", "Planejamento: O Claude Code não está conectado neste computador."]) assert.deepEqual(of(reason), { kind: "conta", ai: "claude-code", text: "Falta entrar na conta do Claude Code" });
});
test("as outras causas ficam na primeira frase, sem a etapa", () => {
  assert.equal(of("Revisão: O serviço do Claude não respondeu desta vez. Tente de novo em alguns minutos.")?.text, "O serviço do Claude não respondeu desta vez");
  assert.equal(of("Falha do Primorion: Disco cheio.")?.text, "Falha do Primorion: Disco cheio");
  assert.equal(of("Não foi possível preparar o trabalho: Pasta sumiu")?.text, "Não foi possível preparar o trabalho: Pasta sumiu");
  assert.equal(of("x".repeat(400))?.text.length, 160);
  assert.equal(of("qualquer", "EXECUTING"), null); assert.equal(of(null), null);
});
test("no meio da frase, os nomes continuam com maiúscula", () => { assert.equal(lower("Falta entrar"), "falta entrar"); assert.equal(lower("Claude Code parou"), "Claude Code parou"); });
