import assert from "node:assert/strict";
import { test } from "node:test";
import { kindOf, quickAnswer, type Facts, type KnownRun } from "./knows.ts";

const run = (more: Partial<KnownRun>): KnownRun => ({ id: "R-001", title: "Tela de login", projectId: "p1", project: "Loja", waits: null, stopped: null, reason: null, working: false, done: false, step: null, ...more });
const facts = (runs: KnownRun[], more: Partial<Facts> = {}): Facts => ({ runs, ais: [{ id: "claude-code", name: "Claude Code", ready: true, reason: "", out: null }], paused: false, ...more });
const broken = run({ id: "R-005", title: "Central de dependências", waits: "attention", stopped: "falha", reason: "Falta entrar na conta do Claude Code." });

test("what the person asked in the test 6 is answered here, with the cause and the way out", () => {
  const q = quickAnswer("Aconteceu algum problema, vi um alerta", facts([broken], { ais: [{ id: "claude-code", name: "Claude Code", ready: false, reason: "", out: Date.UTC(2026, 11, 28, 17, 30) }] }))!;
  assert.equal(q.kind, "problema"); assert.equal(q.sure, true);
  assert.match(q.text, /^Sim\. Um pedido parou com problema/); assert.match(q.text, /R-005, “Central de dependências”/); assert.match(q.text, /Falta entrar na conta do Claude Code/); assert.match(q.text, /Entrar|entrar de novo na conta/);
  assert.deepEqual(q.links.map(l => l.path), ["execucoes/R-005", "configuracoes/ias"]); assert.doesNotMatch(q.text, /—/);
});
test("each kind of question is told apart, and what is not about the situation is left to the AI", () => {
  for (const [said, kind] of [["Como estão os pedidos?", "situacao"], ["qual o status do R-5?", "situacao"], ["já terminou?", "situacao"], ["o que está esperando por mim?", "espera"], ["tem algo para eu aprovar?", "espera"], ["deu erro em algum pedido?", "problema"], ["por que parou?", "problema"], ["minha conta do Claude caiu?", "conta"], ["quanto já gastei de tokens?", "limite"], ["cheguei no limite?", "limite"]] as const) assert.equal(kindOf(said), kind, said);
  for (const said of ["Quero uma tela de login", "oi", "me explica o que é uma API", "Crie um projeto de receitas", "qual a diferença entre front e back?"]) assert.equal(quickAnswer(said, facts([broken])), null, said);
});
test("in doubt it is not sure: the AI answers, and this only appears meanwhile", () => {
  for (const said of ["Por que parou o R-005 e como eu corrijo o erro no arquivo de login?", "Qual foi o problema? Explique o que o código faz"]) assert.equal(quickAnswer(said, facts([broken]))?.sure, false, said);
  for (const said of ["Deu um problema. Arrume o pedido e crie outro igual", "o erro", "Crie uma conta de usuário no sistema?"]) assert.equal(quickAnswer(said, facts([broken])), null, said);
  assert.equal(quickAnswer("Tem algum problema?", facts([broken]))!.sure, true);
});
test("nothing wrong is said as it is, and the project of the conversation comes first", () => {
  const all = facts([run({ working: true, step: "Plano" }), run({ id: "R-002", waits: "result" }), run({ id: "R-009", projectId: "p2", project: "Outro", waits: "attention", stopped: "falha", reason: "Quebrou" }), run({ id: "R-003", done: true })]);
  const here = quickAnswer("Aconteceu algum problema?", all, { projectId: "p1" })!; assert.match(here.text, /^Não\. Nenhum pedido deste projeto parou com erro/); assert.match(here.text, /R-002/); assert.match(here.text, /Nos outros projetos: 1 pedido parado com problema/); assert.doesNotMatch(here.text, /R-009/);
  const how = quickAnswer("como estão os pedidos?", all)!; assert.match(how.text, /Em andamento \(1\)/); assert.match(how.text, /na etapa Plano/); assert.match(how.text, /Com problema \(1\)[\s\S]*R-009/); assert.match(how.text, /Esperando você \(1\)[\s\S]*aprovar o resultado/); assert.match(how.text, /1 pedido concluído/);
  assert.match(quickAnswer("o que espera por mim? tem algo pendente?", facts([]))!.text, /Nada espera você agora/);
  assert.equal(quickAnswer("como está o R-77?", all), null);
  const stopped = quickAnswer("teve algum erro?", facts([run({ waits: "attention", stopped: "interrompida" })]))!; assert.match(stopped.text, /^Não\./); assert.match(stopped.text, /você interrompeu/);
});
test("accounts and limits say only what is known", () => {
  const f = facts([run({ waits: "attention", stopped: "limite", reason: "Chegou ao limite de tokens do pedido." })], { ais: [{ id: "codex", name: "Codex", ready: true, reason: "", out: null }, { id: "groq", name: "Groq", ready: true, reason: "", out: null, quota: "perto" }], paused: true });
  assert.match(quickAnswer("minha conta está conectada?", f)!.text, /Codex\*\*: pronta para usar/); assert.match(quickAnswer("minha conta está conectada?", f)!.text, /Parar os agentes/);
  const l = quickAnswer("como estão os limites?", f)!; assert.match(l.text, /1 pedido parou por limite/); assert.match(l.text, /Groq\*\*: a cota de hoje está perto do fim/); assert.match(l.text, /só fica sabendo quando/);
});
