/** What a person cannot get out of alone, or loses without knowing. Each test failed before its correction (27/12/2026). */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { slugify } from "../../catalog/parts.ts";
import { RunWorkspace } from "../../integrations/git/run-workspace.ts";
import { DESIGN, drive, git, GOOD, options, SCREENS, setup, withDesign, WRITE } from "./real-fixture.ts";
import { RequestAdvisor } from "./module-advisor.ts";

type Set = Awaited<ReturnType<typeof setup>>;
const print = (s: Set, id: string) => s.runs.fingerprint(s.runs.get(id));
const works = (s: Set) => s.calls().filter(c => c.task === "work");
const events = (s: Set, id: string) => s.runs.events({ runId: id }).map(e => e.message).join("|");
/** As the database is left when the program dies in the middle of a stage. */
function die(s: Set, id: string, startedAt = Date.now()): void {
  s.db.prepare("UPDATE runs SET state='EXECUTING', node='implementar' WHERE id=?").run(id);
  s.db.prepare("INSERT INTO stages VALUES (?,?,?,?,?,?,?,NULL,'RUNNING','',NULL,?,NULL)").run(`${id}-implementar-9`, id, "implementar", 9, "Implementar", "agent", "engenharia", startedAt);
  s.runs.recover();
}
const NOTE = `if (task === "work") { fs.writeFileSync("README.md", "# Soma da IA\\n"); fs.writeFileSync("novo.md", "ok"); }`;

test("an interrupted run whose project moved, or whose copy is gone, can still be cancelled", options, async () => {
  for (const lose of [(s: Set, folder: string) => rmSync(folder, { recursive: true }), (s: Set) => renameSync(s.project, `${s.project}-novo`)]) {
    const s = await setup(WRITE(GOOD)), { id } = s.runs.create(s.input);
    await s.runs.advance(id, true);
    die(s, id);
    lose(s, s.runs.get(id).workspace!);
    await assert.rejects(s.runs.reconcile(id, { finding: "not-applied", evidence: "x" }), /cancele este pedido/);
    const run = await s.runs.cancel(id, { reason: "x", discard: true });
    assert.deepEqual([run.state, run.workspace], ["CANCELLED", null]);
    s.catalog.removeProject(s.saved.id, false, []);
  }
});

test("a preparation cut in the middle starts over, and an older branch with work in it is never touched", options, async () => {
  for (const plain of [false, true]) {
    const s = await setup(WRITE(GOOD), undefined, plain), { id } = s.runs.create(s.input), branch = `harness/${id.toLowerCase()}-${slugify("Criar soma")}`;
    if (!plain) { git(s.project, "checkout", "-qb", branch); writeFileSync(path.join(s.project, "velho.md"), "trabalho"); git(s.project, "add", "."); git(s.project, "-c", "user.name=a", "-c", "user.email=a@a", "commit", "-qm", "velho"); git(s.project, "checkout", "-q", "-"); }
    mkdirSync(path.join(s.dir, "trabalho", `${s.saved.id}-${id}`), { recursive: true });
    const run = await s.runs.advance(id, true);
    assert.deepEqual([run.state, run.node], ["AWAITING_APPROVAL", "testes"], run.blockedReason ?? "");
    if (!plain) { assert.equal(git(s.project, "show", `${branch}:velho.md`), "trabalho"); assert.equal(run.branch, `${branch}-2`); }
  }
  const s = await setup(WRITE(GOOD)), { id } = s.runs.create(s.input), branch = `harness/${id.toLowerCase()}-criar-soma`;
  await RunWorkspace.create(s.real.workspaces, `${s.saved.id}-${id}`, branch, [{ slug: null, root: s.project, write: true }]);
  const run = await s.runs.advance(id, true);
  assert.deepEqual([run.node, run.branch], ["testes", branch]);
});

test("what the person wrote when refusing, and when resuming, reaches the agent, and the reviewer checks it", options, async () => {
  const s = await setup(`${WRITE(GOOD)} if (task === "work") fs.writeFileSync("cor.txt", String(round));`), { id } = s.runs.create(s.input);
  await s.runs.advance(id, true); await s.approve(id); await s.runs.advance(id, true);
  await assert.rejects(s.runs.decide(id, { decision: "rejected", reason: " ", fingerprint: print(s, id) }), /motivo/i);
  const run = await s.runs.decide(id, { decision: "rejected", reason: "quero o botão azul", fingerprint: print(s, id) });
  assert.equal(run.stopped, "negada");
  await s.runs.resume(id, { reason: "e maior" });
  await drive(s, id);
  const [, again] = works(s);
  assert.match(again.prompt, /O responsável negou o resultado: quero o botão azul/);
  assert.match(again.prompt, /mandou retomar: e maior/);
  assert.match(again.prompt, /O trabalho anterior já está na pasta/);
  assert.match(s.calls().filter(c => c.task === "review")[1].prompt, /o_que_o_responsavel_ja_recusou>\n- quero o botão azul/);
});
test("a refused design is drawn again with the reason", options, async () => {
  const s = await withDesign(DESIGN(`draw(/quero escuro/.test(prompt) ? ${JSON.stringify(SCREENS("Escuro"))} : ${JSON.stringify(SCREENS("Claro"))});`)), { id } = s.runs.create(s.input);
  await s.runs.advance(id, true);
  await s.runs.decide(id, { decision: "rejected", reason: "quero escuro", fingerprint: print(s, id) });
  await s.runs.resume(id, {});
  const run = await s.runs.advance(id, true);
  assert.deepEqual([run.state, run.node], ["AWAITING_APPROVAL", "aprovar-design"], run.blockedReason ?? "");
  await s.approve(id); await s.runs.advance(id, true);
  const code = works(s).find(c => !/você só desenha/.test(c.prompt));
  assert.ok(!code.prompt.includes("quero escuro"), "already solved by the design");
});

test("work of a stage that ran out of time, or was refused, is kept, explained and can be taken up again", options, async () => {
  const s = await setup(`if (task === "work" && round === 1) { fs.writeFileSync("meio.txt", "metade"); fs.writeFileSync(".env", "SENHA=1"); fs.rmSync("README.md"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60000); } if (task === "work") answer({ resumo: fs.readFileSync("meio.txt", "utf8"), pendencias: [] });`, []);
  const w = s.catalog.get("workflow", "implementacao");
  s.catalog.save("workflow", w.id, w.version, { ...w.body, nodes: w.body.nodes.map(n => n.id === "implementar" ? { ...n, timeoutS: 3 } : n) });
  const { id } = s.runs.create(s.input), run = await s.runs.advance(id, true);
  assert.ok(!existsSync(path.join(run.workspace!, "meio.txt")));
  assert.deepEqual(s.runs.detail(id).undone, { files: 2, reason: "Tempo esgotado." });
  assert.equal(s.runs.used(id).unknown, 1, "the AI did not say what it used");
  assert.ok(!git(s.project, "log", "--all", "--name-only", "--format=", "--glob=refs/primorion/*").split("\n").includes(".env"));
  await s.runs.resume(id, { keep: true });
  const next = await s.runs.advance(id, true);
  assert.equal(next.stopped, null, next.blockedReason ?? "");
  assert.match(works(s)[1].prompt, /tentativa anterior foi desfeita: Tempo esgotado/);
  assert.match(works(s)[1].prompt, /Continue a partir dele/);
  assert.equal(readFileSync(path.join(next.workspace!, "meio.txt"), "utf8"), "metade");
  assert.ok(!existsSync(path.join(next.workspace!, "README.md")));
  assert.notEqual(git(s.project, "for-each-ref", "refs/primorion"), "");
  await s.runs.cancel(id, { reason: "x", discard: true });
  assert.deepEqual([git(s.project, "for-each-ref", "refs/primorion"), git(s.project, "branch", "--list", "harness/*")], ["", ""]);
});

test("the limit of tokens stops the design between its sessions, and later sessions are short", options, async () => {
  const s = await withDesign(DESIGN(`draw("[]");`)), limited = s.runs.create({ ...s.input, maxTokens: 20 });
  const run = await s.runs.advance(limited.id, true);
  assert.equal(works(s).length, 1);
  assert.match(run.blockedReason!, /limite de tokens/i);
  await s.runs.cancel(limited.id, { reason: "x" });
  const free = s.runs.create(s.input);
  await s.runs.advance(free.id, true);
  const drawn = works(s).slice(1);
  assert.equal(drawn.length, 3, "at most two more sessions");
  for (const c of drawn.slice(1)) { assert.ok(c.prompt.length < drawn[0].prompt.length); assert.match(c.prompt, /Não leia o resto do projeto/); assert.doesNotMatch(c.prompt, /Leia README\.md/); }
});

test("a project that changed: the person knows before approving, and has two ways out", options, async () => {
  const to = async (plain: boolean) => {
    const s = await setup(`if (task === "work" && !/<<<<<<<|marcas de conflito/.test(prompt)) { ${NOTE} } else if (task === "work") fs.writeFileSync("README.md", "# Soma das duas\\n");`, [], plain), { id } = s.runs.create(s.input);
    let run = await s.runs.advance(id, true);
    assert.equal(run.node, "aprovacao", run.blockedReason ?? "");
    writeFileSync(path.join(s.project, "README.md"), "# Soma mexida por mim\n");
    if (!plain) { assert.match((await s.runs.landing(id)).refusal!, /mudanças sem commit/); await assert.rejects(s.runs.approveAndBring(id, { fingerprint: print(s, id) }), /mudanças sem commit/); assert.equal(s.runs.get(id).state, "AWAITING_APPROVAL"); git(s.project, "-c", "user.name=a", "-c", "user.email=a@a", "commit", "-qam", "meu"); }
    assert.deepEqual((await s.runs.landing(id)).conflicts, [{ folder: s.project, path: "README.md" }]);
    await assert.rejects(s.approve(id), (e: any) => /mudou depois do início/.test(e.message) && e.problems[0].message === "README.md");
    await assert.rejects(s.runs.approveAndBring(id, { fingerprint: print(s, id) }), /mudou depois do início/);
    assert.equal(s.runs.get(id).state, "AWAITING_APPROVAL");
    return { s, id };
  };
  const a = await to(true);
  let run = await a.s.runs.approveAndBring(a.id, { fingerprint: print(a.s, a.id), rest: true });
  assert.equal(run.state, "COMPLETED");
  assert.deepEqual([readFileSync(path.join(a.s.project, "novo.md"), "utf8"), readFileSync(path.join(a.s.project, "README.md"), "utf8")], ["ok", "# Soma mexida por mim\n"]);
  assert.ok(a.s.runs.waiting(run), "a file is still missing");
  // Even after that, it goes back to the agent with the folder as it is now.
  for (const { s, id } of [a, await to(false)]) {
    await s.runs.refresh(id, { reason: "" });
    assert.match(readFileSync(path.join(s.runs.get(id).workspace!, "README.md"), "utf8"), /<{7}[\s\S]*mexida por mim|<{7}[\s\S]*Soma da IA/);
    run = await s.runs.advance(id, true);
    assert.equal(run.node, "aprovacao", run.blockedReason ?? "");
    assert.match(works(s).at(-1).prompt, /marcas de conflito[\s\S]*README\.md/);
    run = await s.runs.approveAndBring(id, { fingerprint: print(s, id) });
    assert.equal(readFileSync(path.join(s.project, "README.md"), "utf8"), "# Soma das duas\n");
    assert.equal(s.runs.waiting(run), false);
  }
});

test("project with Git: one click brings the result to the open branch, nothing is sent, and a file that Git does not know is not overwritten", options, async () => {
  const s = await setup(NOTE, []), { id } = s.runs.create(s.input);
  await s.runs.advance(id, true);
  writeFileSync(path.join(s.project, "novo.md"), "meu, sem commit");
  assert.deepEqual((await s.runs.landing(id)).conflicts.map(c => c.path), ["novo.md"]);
  await assert.rejects(s.runs.approveAndBring(id, { fingerprint: print(s, id) }), /mudou depois/);
  await s.runs.decide(id, { decision: "approved", aware: true, fingerprint: print(s, id) });
  await assert.rejects(s.runs.apply(id, { fingerprint: print(s, id) }), /novo\.md\. Nada foi alterado/);
  assert.equal(readFileSync(path.join(s.project, "novo.md"), "utf8"), "meu, sem commit");
  rmSync(path.join(s.project, "novo.md"));
  await assert.rejects(s.runs.apply(id, { fingerprint: "velha" }), /mudou desde/);
  const run = await s.runs.apply(id, { fingerprint: print(s, id) });
  assert.equal(readFileSync(path.join(s.project, "novo.md"), "utf8"), "ok");
  assert.equal(git(s.project, "status", "--porcelain"), "");
  await assert.rejects(s.runs.apply(id, { fingerprint: print(s, id) }), /já foi aplicado/);
  assert.match(s.runs.report(id), /juntado no projeto/);
  assert.equal((await s.runs.clean(id)).workspace, null);
  assert.ok(!existsSync(run.workspace!));
  assert.deepEqual((await s.runs.diff(id)).files, []);
});

test("rules learned from an error go with every stage of the runs created after them, and count when they do not help", options, async () => {
  const s = await setup(`if (task === "work") fs.writeFileSync("teste.mjs", "process.exit(1) // " + round);`), approve = (scope?: string) => { const i = s.incidents.list().find(x => x.signature.endsWith(":tests-testes"))!; for (const act of [{ action: "propose", name: "Zero", rule: "sempre testar com zero", plan: "p" }, { action: "regression", result: "passed", evidence: "ok" }, { action: "submit" }, { action: "approve", reason: "ok", scope }]) s.incidents.act(i.id, act); };
  const fail = async () => { const { id } = s.runs.create(s.input); await s.runs.advance(id, true); await s.approve(id); await s.runs.advance(id, true); return id; };
  await fail();
  approve();
  const [rule] = s.incidents.rules.list();
  assert.deepEqual([rule!.on, rule!.scope, rule!.returned, rule!.projectName], [true, "projeto", 0, "Soma"]);
  const before = s.calls().length, id = await fail();
  for (const c of s.calls().slice(before)) assert.match(c.prompt, /<regras_aprendidas>\n- Zero: sempre testar com zero/);
  assert.equal(s.incidents.rules.get(rule!.id).returned, 1);
  s.incidents.rules.change(rule!.id, { on: false });
  assert.equal(s.runs.create(s.input).snapshot.rules!.length, 0);
  assert.equal(s.runs.get(id).snapshot.rules!.length, 1, "frozen with the run");
  s.incidents.rules.change(rule!.id, { on: true, scope: "todos" });
  for (const r of s.runs.list()) if (r.state !== "COMPLETED") await s.runs.cancel(r.id, { reason: "x" });
  s.catalog.removeProject(s.saved.id, false);
  assert.deepEqual([s.incidents.rules.get(rule!.id).projectRemoved, s.incidents.rules.of("p-outro").length], [true, 1], "it outlives the project");
  const big = s.incidents.report({ title: "Outro", detail: "d", severity: "low" });
  for (const act of [{ action: "propose", name: "N", rule: "x".repeat(4000), plan: "p" }, { action: "regression", result: "passed", evidence: "ok" }, { action: "submit" }, { action: "approve", reason: "ok" }]) s.incidents.act(big.id, act);
  const more = s.incidents.report({ title: "Mais um", detail: "d", severity: "low" });
  for (const act of [{ action: "propose", name: "N", rule: "y".repeat(4000), plan: "p" }, { action: "regression", result: "passed", evidence: "ok" }, { action: "submit" }]) s.incidents.act(more.id, act);
  assert.throws(() => s.incidents.act(more.id, { action: "approve", reason: "ok" }), /8\.000 letras/);
  assert.equal(s.incidents.get(more.id).proposal!.state, "in-review", "refused as a whole");
});

test("a flow where someone writes after the tests is refused when saved; one that only reads there can finish", options, async () => {
  for (const reads of [false, true]) {
    const s = await setup(WRITE(GOOD)), w = s.catalog.get("workflow", "implementacao");
    const extra = s.catalog.save("agent", null, 0, { ...s.catalog.get("agent", reads ? "planejamento" : "engenharia").body, name: "Documenta" });
    const flow = { ...w.body, nodes: [...w.body.nodes, { ...w.body.nodes.find(n => n.id === "implementar")!, id: "documentar", name: "Documentar", agentId: extra.id }], edges: [...w.body.edges.map(e => e.from === "testes" && e.on === "success" ? { ...e, to: "documentar" } : e), { from: "documentar", to: "revisao", on: "success" as const }] };
    if (!reads) { assert.match(s.catalog.checkWorkflow(flow).map(p => p.message).join(), /“Documentar” escreve depois de “Testes”/); assert.throws(() => s.catalog.save("workflow", w.id, w.version, flow), /problemas/); continue; }
    s.catalog.save("workflow", w.id, w.version, flow);
    s.catalog.saveProject(s.saved.id, { ...s.saved, team: s.catalog.list("agent").map(a => a.id) });
    const run = await drive(s, s.runs.create(s.input).id);
    assert.equal(run.state, "COMPLETED", run.blockedReason ?? "");
  }
});

test("a question after the last round is not lost, and a run without any change never concludes", options, async () => {
  const s = await setup(`if (task === "work") answer({ resumo: "parei", pendencias: [], perguntas: [{ pergunta: "Qual banco " + round + "?", motivo: "m", opcoes: ["a", "b"] }] });`, []), { id } = s.runs.create(s.input);
  let run = await s.runs.advance(id, true);
  for (let n = 0; n < 3; n++) { assert.equal(run.stopped, "pergunta"); await s.runs.answerQuestions(id, { round: s.runs.questions(id)[0]!.round, answers: ["a"] }); run = await s.runs.advance(id, true); }
  assert.deepEqual([run.state, run.stopped, run.resumeNode], ["BLOCKED", "pergunta", "implementar"]);
  assert.match(run.blockedReason!, /Qual banco 4\?/);
});

test("the fifth run waits for its turn, and time with the program closed is not work", options, async () => {
  const s = await setup(`if (task === "plan") Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);`), ids = [1, 2, 3, 4, 5].map(() => s.runs.create(s.input).id);
  const all = Promise.all(ids.map(id => s.runs.advance(id, false)));
  while (!s.runs.detail(ids[4]!).queued) await new Promise(r => setTimeout(r, 20));
  assert.equal(s.runs.detail(ids[0]!).current?.tokens, null, "nothing said yet, nothing invented");
  assert.deepEqual((await all).map(r => r.state), ids.map(() => "EXECUTING"));
  const [id] = ids as [string];
  die(s, id, Date.now() - 8 * 3600_000);
  assert.ok(s.runs.used(id).ms < 60_000);
});

test("a request can change before it starts, and be made again from one that stopped", options, async () => {
  const s = await setup(NOTE, []), first = s.runs.create(s.input);
  assert.equal(s.runs.twin(s.input)?.id, first.id);
  const changed = s.runs.request(first.id, { title: "Outro nome", criteria: "novo critério", deliver: "documentos" });
  assert.deepEqual([changed.id, changed.title, changed.criteria, changed.snapshot.deliver, changed.objective], [first.id, "Outro nome", "novo critério", "documentos", "Somar"]);
  assert.equal(s.runs.twin(s.input), null);
  await s.runs.advance(first.id, true);
  assert.throws(() => s.runs.request(first.id, { title: "x" }), /já começou/);
  assert.match(s.calls()[0].prompt, /Outro nome[\s\S]*novo critério/);
  await s.runs.cancel(first.id, { reason: "x" });
  const next = s.runs.again(first.id, { objective: "Somar três" });
  assert.deepEqual([next.from, next.state, next.objective, next.title], [first.id, "PENDING", "Somar três", "Outro nome"]);
  assert.deepEqual(s.runs.stages(first.id).length > 0, true);
});

test("checking documents says what it is, and an extra folder that is gone only stops who needs it", options, async () => {
  const s = await setup(NOTE, []), extra = path.join(s.dir, "sumiu");
  mkdirSync(extra);
  const project = s.catalog.saveProject(s.saved.id, { ...s.saved, parts: [{ name: "Extra", kind: "outro", path: extra, checks: [] }] }), part = project.parts[0]!;
  rmSync(extra, { recursive: true });
  assert.throws(() => s.runs.create({ ...s.input, partIds: [part.id] }), /“Extra” não está disponível/);
  const { id } = s.runs.create(s.input);
  assert.match(events(s, id), /Ficou de fora, porque não encontrei: Extra/);
  const run = await s.runs.advance(id, true);
  assert.equal(run.node, "aprovacao", run.blockedReason ?? "");
  const gate = s.runs.stages(id).find(x => x.kind === "gate")!;
  assert.deepEqual([gate.tests!.kind, gate.detail], ["documentos", "Conferência de documentos: tudo certo"]);
  s.catalog.saveProject(project.id, { ...project, description: "ainda dá para salvar" });
  const m = s.catalog.createModule(project.id, { name: "M", description: "d", targets: [{ kind: "outro", partId: part.id }] });
  assert.throws(() => s.catalog.removePart(project.id, part.id, false), /usada por “M”/);
  assert.deepEqual(s.catalog.removePart(project.id, part.id, true).parts, []);
  assert.equal(s.catalog.modules().find(x => x.id === m.id)!.targets[0]!.partId, "principal");
});

test("help to write a request: questions and criteria from a copy, no run, can be cancelled", options, async () => {
  const s = await setup(`if (schema.properties.criterios) { if (/DEMORE/.test(prompt)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60000); fs.existsSync("projeto/README.md") || process.exit(9);
    answer({ perguntas: /vazio/.test(prompt) ? [] : [1, 2, 3, 4].map(n => ({ pergunta: "Pergunta " + n, motivo: "m", opcoes: ["a", "b"] })), criterios: /vazio/.test(prompt) ? [" "] : ["Soma dois números", "Soma dois números", "Mostra o total"] }); }`);
  const helper = new RequestAdvisor(s.catalog, s.real), never = new AbortController().signal;
  const first = await helper.advise(s.saved.id, { objective: "somar" }, never);
  assert.deepEqual([first.questions.map(q => q.question), first.criteria, first.tokens], [["Pergunta 1", "Pergunta 2", "Pergunta 3"], ["Soma dois números", "Mostra o total"], 15]);
  const second = await helper.advise(s.saved.id, { objective: "somar", answers: [{ question: "Pergunta 1", answer: "a" }] }, never);
  assert.deepEqual(second.questions, []);
  assert.match(s.calls().at(-1).prompt, /já respondeu:\n- Pergunta 1 a/);
  await assert.rejects(helper.advise(s.saved.id, { objective: "vazio" }, never), /sem nenhum critério/);
  await assert.rejects(helper.advise(s.saved.id, { objective: "x".repeat(4001) }, never), /limite/);
  const stop = new AbortController(), slow = helper.advise(s.saved.id, { objective: "DEMORE" }, stop.signal);
  await assert.rejects(helper.advise(s.saved.id, { objective: "outra" }, never), /Já há uma ajuda/);
  setTimeout(() => stop.abort(), 1500);
  await assert.rejects(slow, /Interrompido/);
  await assert.rejects(new RequestAdvisor(s.catalog, s.real, 1500).advise(s.saved.id, { objective: "DEMORE" }, never), /Tempo esgotado/);
  assert.equal(s.runs.list().length, 0);
  assert.equal(git(s.project, "worktree", "list").split("\n").length, 1, "no copy is left");
});
