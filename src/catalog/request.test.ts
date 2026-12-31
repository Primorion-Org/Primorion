import assert from "node:assert/strict";
import { test } from "node:test";
import { alike, lines, shortName, takeApart } from "./request.ts";

test("os critérios escritos dentro do pedido saem dele, uma vez só", () => {
  const asked = takeApart("Sistema de tickets dentro do Primorion.\n\nCritérios de aceite:\n- Dá para abrir um ticket\n- O ticket aparece na lista\n- Dá para abrir um ticket.");
  assert.deepEqual(asked, { objective: "Sistema de tickets dentro do Primorion.", criteria: ["Dá para abrir um ticket", "O ticket aparece na lista"] });
  for (const head of ["**Critérios de aceite:**", "## Critérios de aceitação", "CRITERIOS:", "Pronto quando:", "Como saber que ficou pronto:"]) assert.deepEqual(takeApart(`Tela\n${head}\n1. abre`), { objective: "Tela", criteria: ["abre"] }, head);
  assert.deepEqual(takeApart("Tela\nPronto quando: abre em 1 segundo").criteria, ["abre em 1 segundo"]);
});
test("o que não é a lista continua no pedido", () => {
  assert.deepEqual(takeApart("Tela\nCritérios:\n- abre\n\nObservações:\nUsar azul"), { objective: "Tela\nObservações:\nUsar azul", criteria: ["abre"] });
  const loose = "Mostre os critérios de busca na tela.\nCritérios de busca salvos ficam na conta"; assert.deepEqual(takeApart(loose), { objective: loose, criteria: [] });
  assert.deepEqual(takeApart("Critérios de aceite:\n- só isto"), { objective: "Critérios de aceite:\n- só isto", criteria: [] });
  assert.deepEqual(takeApart("- um\n- dois"), { objective: "- um\n- dois", criteria: [] });
});
test("o nome curto não corta palavra nem termina em ligação", () => {
  assert.equal(shortName("Sistema de tickets baseado no design e aplicado dentro do Primorion."), "Sistema de tickets baseado no design e aplicado dentro");
  assert.equal(shortName("Tela de login.\nmais"), "Tela de login"); assert.ok(shortName("a".repeat(200)).length <= 60);
});
test("pedidos parecidos são reconhecidos, e os diferentes não", () => {
  const a = { title: "Sistema de tickets", objective: "Sistema de tickets com lista, prioridade e responsável" };
  assert.ok(alike(a, { title: "sistema de TICKETS!", objective: "outra coisa" }));
  assert.ok(alike(a, { title: "Tickets", objective: "Tickets com lista, prioridade e responsável.\nCritérios:\n- abre rápido sempre" }));
  assert.ok(!alike(a, { title: "Tela de login", objective: "Criar a tela de login com e-mail" }));
  assert.deepEqual(lines("- a\n* b\n[x] c", "A", ""), ["a", "b", "c"]);
});
