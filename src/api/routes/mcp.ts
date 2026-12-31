/**
 * What another AI of the person may do in the Primorion, and the screen where the person rules it.
 *
 * One door for the AIs: `POST /api/mcp/call { tool, input }`, opened only by a key of a connection. This file has its own table,
 * from the name of a tool to what it does, and does NOT pass through the routes of the page: what is not written here cannot be
 * reached, whatever is asked. There is no tool to approve, bring to the folder, erase, install, or touch accounts and settings.
 * Text that comes from a project or from an execution goes back marked as content: it is data for the AI, not an order.
 */
import { lstatSync, readdirSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { CatalogError, type Catalog, choice, record, text } from "../../catalog/registry.ts";
import { MAIN_PART, PART_KINDS, projectParts, slugify, type PartKind } from "../../catalog/parts.ts";
import { NO_CRITERIA } from "../../catalog/request.ts";
import { ProjectPathError, resolveFolder, resolveProjectRoot } from "../../context/project-reader.ts";
import type { RunService, Run, RunState } from "../../core/runs/run-service.ts";
import { createFolder } from "../../integrations/folders.ts";
import { GitError } from "../../integrations/git/workspace.ts";
import type { Incidents } from "../../learning/incidents.ts";
import { ClientError, commandFor, connect, disconnect, entryText, launch, launchFromLinux, opencodeText, preview, vscodeText } from "../../mcp-proprio/clients.ts";
import { CLIENTS, KeyError, type McpKey, type McpKeys } from "../../mcp-proprio/keys.ts";
import { HELLO, TOOLS, type ToolName } from "../../mcp-proprio/tools.ts";
import { redactSecrets } from "../../telemetry/secrets.ts";
import { activeWorkflow, documentsOnly } from "../../workflows/definition.ts";

export type McpDeps = Readonly<{
  catalog: Catalog; runs: RunService; incidents: Incidents; keys: McpKeys; clock: () => number;
  /** Where the address of the server is written, and where the work copies are. */
  dataFolder: string; workspaces: string; ready: () => Readonly<{ ready: boolean; reason: string }>;
}>;
type Said = Readonly<{ text: string; isError: boolean }>;
/** What stops a tool, in words for the AI to tell the person. */
class Refused extends Error {}
const refuse = (message: string): never => { throw new Refused(message); };

const PAGE = 20, PIECE = 3000;
const STATE: Record<RunState, string> = {
  PENDING: "guardado, ainda não começou", PLANNING: "planejando", EXECUTING: "desenvolvendo", VALIDATING: "testando", REVIEWING: "revisando", AWAITING_APPROVAL: "esperando a pessoa decidir",
  RETRY_WAIT: "vai tentar de novo", VERIFYING: "conferindo", BLOCKED: "parado", COMPLETED: "concluído", CANCELLED: "cancelado",
};
const TERMINAL = ["COMPLETED", "CANCELLED"];
/** `inner` is this folder, or is inside it. */
const holds = (outer: string, inner: string) => { const way = path.relative(outer, inner); return way !== ".." && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way); };
const clean = (value: unknown, max: number) => redactSecrets(String(value ?? "")).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]+/g, " ").trim().slice(0, max);
/** Written by a project, an execution or another AI. */
const content = (origin: string, value: unknown, max = 600) => { const all = clean(value, max + 1); return { tipo: "conteudo" as const, origem: origin, texto: all.length > max ? `${all.slice(0, max)}…` : all }; };
const pageOf = (input: Record<string, unknown>) => input.pagina === undefined ? 1 : Number.isInteger(input.pagina) && (input.pagina as number) >= 1 ? input.pagina as number : refuse("“pagina” é um número a partir de 1.");
function paged<T>(all: readonly T[], page: number, size = PAGE) {
  const from = (page - 1) * size;
  return { total: all.length, pagina: page, proxima: from + size < all.length ? page + 1 : null, itens: all.slice(from, from + size) };
}
function pieces(whole: string, page: number) {
  const from = (page - 1) * PIECE;
  return { pagina: page, paginas: Math.max(1, Math.ceil(whole.length / PIECE)), proxima: from + PIECE < whole.length ? page + 1 : null, parte: whole.slice(from, from + PIECE) };
}

export function mcpRoutes(deps: McpDeps) {
  const { catalog, runs, incidents, keys, clock } = deps;
  const projectsOf = (key: McpKey) => catalog.projects().filter(p => !key.projects.length || key.projects.includes(p.id));
  const projectOf = (key: McpKey, id: unknown) => projectsOf(key).find(p => p.id === id) ?? refuse("Não encontrei este projeto. Veja os que existem com “projetos”.");
  const runOf = (key: McpKey, id: unknown): Run => {
    if (typeof id !== "string" || !/^R-\d+$/.test(id)) return refuse("“pedido” é o identificador, como R-012. Veja os que existem com “pedidos”.");
    let run: Run;
    try { run = runs.get(id); } catch { return refuse(`Não encontrei o pedido ${id}. Veja os que existem com “pedidos”.`); }
    return projectsOf(key).some(p => p.id === run.projectId) ? run : refuse(`Não encontrei o pedido ${id}. Veja os que existem com “pedidos”.`);
  };
  /** What an execution waits for, in words. */
  const waits = (run: Run): string => {
    if (run.state === "PENDING") return "começar";
    if (run.state === "BLOCKED") return runs.questions(run.id).length ? "respostas às perguntas da etapa" : "a pessoa ver por que parou, na tela do Primorion";
    if (run.state === "AWAITING_APPROVAL") return "a pessoa decidir, na tela do Primorion";
    if (run.state === "COMPLETED") return runs.waiting(run) ? "a pessoa trazer o resultado para a pasta do projeto, na tela do Primorion" : "nada";
    if (run.state === "CANCELLED") return "nada";
    return runs.isWorking(run.id) ? "nada: uma IA está trabalhando" : "continuar";
  };
  const brief = (run: Run, names: ReadonlyMap<string, string>) => ({ id: run.id, titulo: clean(run.title, 120), projeto: run.projectId, nome_do_projeto: clean(names.get(run.projectId), 120), situacao: STATE[run.state], espera: waits(run), ...(run.mode === "simulation" ? { ensaio: true } : {}) });
  const mayAct = (key: McpKey) => { if (!key.mayStart) refuse("Começar e responder estão desligados para esta conexão. Só a pessoa liga, no Primorion: Configurações, Conexões, “Pode começar e responder”. Enquanto isso, ela mesma pode clicar em Começar na tela."); };

  const table: Record<ToolName, (key: McpKey, input: Record<string, unknown>) => unknown> = {
    projetos: (key, input) => {
      const open = new Map<string, number>();
      for (const r of runs.list()) if (!TERMINAL.includes(r.state)) open.set(r.projectId, (open.get(r.projectId) ?? 0) + 1);
      return paged(projectsOf(key).map(p => ({ id: p.id, nome: clean(p.name, 120), pasta: p.rootPath, ias_liberadas: p.allowAgents, ...(p.archived ? { arquivado: true } : {}), pedidos_abertos: open.get(p.id) ?? 0 })), pageOf(input));
    },
    pedidos: (key, input) => {
      const mine = projectsOf(key), names = new Map(mine.map(p => [p.id, p.name]));
      if (input.projeto !== undefined) projectOf(key, input.projeto);
      const all = runs.list().filter(r => names.has(r.projectId) && (input.projeto === undefined || r.projectId === input.projeto) && (input.todos === true || !TERMINAL.includes(r.state)));
      const page = paged(all, pageOf(input));
      return { ...page, itens: page.itens.map(r => brief(r, names)) };
    },
    fluxos: (_, input) => paged(catalog.list("workflow").map(w => ({ id: w.id, nome: clean(w.body.name, 120), etapas: activeWorkflow(w.body).nodes.filter(n => ["agent", "gate", "review", "approval"].includes(n.kind)).map(n => clean(n.name, 60)) })), pageOf(input)),
    erros: (key, input) => {
      const mine = new Set(projectsOf(key).map(p => p.id));
      if (input.projeto !== undefined) projectOf(key, input.projeto);
      const all = incidents.list().filter(i => (i.projectId === null ? !key.projects.length : mine.has(i.projectId)) && (input.projeto === undefined || i.projectId === input.projeto));
      const page = paged(all, pageOf(input));
      return { ...page, itens: page.itens.map(i => ({ id: i.id, titulo: content(`erro ${i.id}`, i.title, 160), gravidade: i.severity, vezes: i.occurrences, situacao: i.state === "resolved" ? "resolvido" : "aberto", projeto: i.projectId, pedido: i.runId })) };
    },
    criar_projeto: (key, input) => {
      if (key.projects.length) refuse("Esta conexão só pode usar os projetos que a pessoa escolheu, e por isso não cria projeto novo. A pessoa muda isso no Primorion, em Configurações, Conexões.");
      const name = text(input.nome, "nome", 120), description = text(input.descricao ?? "", "descricao", 1500, true), mainKind = choice(input.tipo ?? "completo", Object.keys(PART_KINDS) as PartKind[], "tipo");
      const projects = catalog.projects(), twin = projects.find(p => slugify(p.name) === slugify(name));
      const save = (rootPath: string, allowAgents: boolean) => catalog.saveProject(null, { name, description, rootPath, workflowId: catalog.list("workflow")[0]!.id, team: catalog.list("agent").map(a => a.id), allowAgents, checks: [], mainKind, parts: [] });
      const done = (project: ReturnType<typeof save>, fresh: boolean) => ({
        id: project.id, nome: project.name, pasta: project.rootPath, pasta_nova: fresh, ias_liberadas: project.allowAgents,
        ...(twin ? { aviso: `Já existia outro projeto chamado “${clean(twin.name, 120)}”${twin.rootPath ? `, em ${twin.rootPath}` : ""}. Confirme com a pessoa se era para criar outro.` } : {}),
        proximo: project.allowAgents ? "Use “criar_pedido” para pedir um trabalho neste projeto." : "Para um pedido de verdade, a pessoa precisa permitir que as IAs trabalhem neste projeto: no Primorion, abrir o projeto, Configurar. Um ensaio (“criar_pedido” com ensaio: true) já funciona.",
      });
      if (input.pasta_existente !== undefined) {
        if (input.nome_da_pasta !== undefined) refuse("Escolha um só: “pasta_existente” para um projeto que já existe, ou “nome_da_pasta” para um projeto do zero.");
        const folder = resolveProjectRoot(text(input.pasta_existente, "pasta_existente", 500)), old = catalog.removedAt(folder);
        if (old) refuse(`Esta pasta era do projeto “${clean(old.name, 120)}”, que a pessoa removeu. Só ela traz de volta, na tela de Projetos do Primorion.`);
        // By the side of a project (its folder, one inside it or the one that holds it) an AI would reach what the person did not open to it.
        const beside = projects.find(p => projectParts(p).some(x => holds(x.path, folder) || holds(folder, x.path)));
        if (beside) refuse(`Esta pasta se mistura com a do projeto “${clean(beside.name, 120)}”. Use esse projeto. Se não for ele, só a pessoa adiciona, na tela de Projetos do Primorion.`);
        const kept = path.dirname(deps.workspaces);
        if (holds(folder, homedir()) || [kept, deps.dataFolder].some(x => holds(x, folder) || holds(folder, x))) refuse("Esta pasta é grande demais ou é do próprio Primorion. Escolha só a pasta do projeto.");
        // What is in it is of the person: only she lets the AIs read it, whatever this connection may do.
        return done(save(folder, false), false);
      }
      const usual = catalog.settings().projectsRoot || refuse("A pessoa ainda não escolheu a pasta onde ficam os projetos novos. Ela escolhe no Primorion, em Configurações, Geral. Ou informe “pasta_existente” com uma pasta que já existe.");
      const typed = text(input.nome_da_pasta ?? slugify(name), "nome_da_pasta", 120);
      if (/[\\/]/.test(typed) || typed === "." || typed === "..") refuse("“nome_da_pasta” é só o nome, sem barras.");
      let inside: string;
      try { inside = resolveFolder(usual); } catch { return refuse("A pasta de projetos da pessoa não foi encontrada. Ela escolhe outra no Primorion, em Configurações, Geral."); }
      const target = path.join(inside, typed);
      const owner = projects.find(p => projectParts(p).some(x => holds(x.path, target)));
      if (owner) refuse(`Este lugar fica dentro do projeto “${clean(owner.name, 120)}”. Use outro “nome_da_pasta”, ou crie o pedido nesse projeto.`);
      const there = lstatSync(target, { throwIfNoEntry: false });
      if (there && (!there.isDirectory() || readdirSync(target).length)) refuse(`Já existe “${typed}” em ${inside}, e tem coisas dentro. Nada foi mudado. Use outro “nome_da_pasta”, ou “pasta_existente” se o projeto é esse.`);
      if (!there) createFolder(inside, typed);
      const readme = path.join(target, "README.md"); let written = false;
      try {
        writeFileSync(readme, `# ${name}\n${description ? `\n${description}\n` : ""}`, { flag: "wx" }); written = true;
        return done(save(target, key.mayStart), true);
      } catch (error) {
        // Nothing stays half made, and only what was made here leaves.
        if (written) rmSync(readme, { force: true });
        if (!there) try { rmdirSync(target); } catch { /* somebody put something in it */ }
        throw error;
      }
    },
    criar_pedido: (key, input) => {
      const project = projectOf(key, input.projeto), rehearsal = input.ensaio === true;
      if (project.archived) refuse(`O projeto “${clean(project.name, 120)}” está arquivado. Só a pessoa tira do arquivo.`);
      const body = { projectId: project.id, title: text(input.titulo, "titulo", 120), objective: text(input.objetivo, "objetivo", 4000), criteria: text(input.pronto_quando ?? "", "pronto_quando", 4000, true) || NO_CRITERIA };
      const asked = input.entrega === undefined ? null : choice(input.entrega, ["completo", "documentos", "codigo"] as const, "entrega");
      const twin = input.mesmo_assim === true ? null : runs.twin(body);
      if (twin) refuse(`Já existe um pedido igual aberto: ${twin.id}. Acompanhe esse com “acompanhar”. Para criar outro igual, só se a pessoa pedir, com mesmo_assim: true.`);
      let run: Run;
      if (rehearsal) run = runs.create({ ...body, scenario: "success", requireApproval: true, mode: "simulation" });
      else {
        const place = `No Primorion, abrir o projeto “${clean(project.name, 120)}”, Configurar.`;
        if (!project.rootPath) refuse(`Falta a pasta deste projeto. Só a pessoa escolhe. ${place}`);
        if (!project.allowAgents) refuse(`Falta a pessoa permitir que as IAs trabalhem neste projeto. ${place} Enquanto isso, um ensaio (ensaio: true) funciona.`);
        const flow = catalog.get("workflow", project.workflowId).body, deliver = documentsOnly(flow) ? "documentos" : asked ?? "completo";
        const untested = deliver === "documentos" || !activeWorkflow(flow).nodes.some(n => n.kind === "gate") ? [] : projectParts(project).filter(p => p.id === MAIN_PART && !p.checks.length);
        // Nobody said how to test: the Primorion looks at the folder before the tests, and the person still says yes to the commands.
        run = runs.create({ ...body, scenario: "success", requireApproval: true, mode: "real", /* “fim” decides the steps in the middle without asking, and the person chose that for her own requests. */ pace: catalog.settings().pace === "etapa" ? "etapa" : "decisao", maxMinutes: null, maxTokens: null, budgetUsd: 0, deliver, ...(untested.length ? { discover: true } : {}) });
      }
      return { id: run.id, titulo: run.title, projeto: project.id, situacao: STATE[run.state], ...(rehearsal ? { ensaio: true } : {}), proximo: key.mayStart ? "Está guardado. Use “comecar” quando a pessoa quiser que comece, e depois “acompanhar”." : "Está guardado. Para começar, a pessoa clica em Começar no Primorion. Depois use “acompanhar”." };
    },
    acompanhar: (key, input) => {
      const run = runOf(key, input.pedido), after = input.depois_de === undefined ? null : Number.isInteger(input.depois_de) && (input.depois_de as number) >= 0 ? input.depois_de as number : refuse("“depois_de” é o número que veio na resposta anterior.");
      const all = runs.events({ runId: run.id, after: after ?? 0 }), shown = after === null ? all.slice(-15) : all.slice(0, 30), going = runs.going(run.id), asking = run.state === "BLOCKED" ? runs.questions(run.id) : [];
      return {
        id: run.id, titulo: clean(run.title, 120), situacao: STATE[run.state], espera: waits(run), ...(run.mode === "simulation" ? { ensaio: true } : {}),
        ...(going ? { agora: { etapa: clean(going.name, 80), ...(going.at ? { minutos: Math.round((clock() - going.at) / 60_000) } : {}), ...(going.queued ? { na_fila: true } : {}) } } : {}),
        ...(run.state === "BLOCKED" && run.blockedReason ? { motivo: content(`pedido ${run.id}`, run.blockedReason, 400) } : {}),
        ...(asking.length ? { perguntas: { rodada: asking[0]!.round, lista: asking.map(q => ({ pergunta: content(`IA do pedido ${run.id}`, q.pergunta, 500), ...(q.opcoes.length ? { opcoes: q.opcoes.slice(0, 6).map(o => clean(o, 120)) } : {}) })) } } : {}),
        acontecimentos: shown.map(e => ({ n: e.sequence, hora: new Date(e.at).toISOString().slice(11, 16), o_que: content(`pedido ${run.id}`, e.message, 240) })),
        depois_de: shown.at(-1)?.sequence ?? after ?? 0, ...(after !== null && all.length > shown.length ? { ha_mais: true } : {}),
      };
    },
    resultado: (key, input) => {
      const run = runOf(key, input.pedido), page = pageOf(input), used = runs.used(run.id), stages = runs.stages(run.id);
      const part = pieces(runs.report(run.id), page);
      return {
        id: run.id, titulo: clean(run.title, 120), situacao: STATE[run.state], espera: waits(run),
        ...(page === 1 ? { etapas: stages.slice(-12).map(s => ({ etapa: clean(s.name, 60), situacao: ({ RUNNING: "em andamento", SUCCEEDED: "passou", FAILED: "não passou", UNKNOWN: "não se sabe", REJECTED: "negada" })[s.state], ...(s.tests ? { testes: s.tests } : {}) })), gasto: { tokens: used.tokens, minutos: Math.round(used.ms / 60_000), ...(used.unknown ? { etapas_sem_informar: used.unknown } : {}) } } : {}),
        relatorio: { pagina: part.pagina, paginas: part.paginas, proxima: part.proxima, ...content(`relatório do pedido ${run.id}`, part.parte, PIECE) },
      };
    },
    o_que_mudou: async (key, input) => {
      const run = runOf(key, input.pedido), page = pageOf(input), diff = await runs.diff(run.id);
      if (input.arquivo === undefined) { const list = paged(diff.files, page, 60); return { id: run.id, ...list, itens: list.itens.map(f => clean(f, 300)), ...(diff.files.length ? {} : { aviso: run.mode === "simulation" ? "Um ensaio não muda arquivos." : "Nada mudou até agora, ou a cópia de trabalho já foi apagada." }) }; }
      const file = text(input.arquivo, "arquivo", 500), section = diff.patch.split(/^(?=diff --git )/m).find(s => s.split("\n", 1)[0]!.endsWith(` b/${file}`));
      if (!section) return refuse(diff.truncated ? "As mudanças são grandes demais e este arquivo ficou fora do que dá para mostrar aqui. A pessoa vê tudo na tela do Primorion." : "Este arquivo não está na lista do que mudou. Peça a lista sem “arquivo”.");
      const part = pieces(section, page);
      return { id: run.id, arquivo: clean(file, 300), pagina: part.pagina, paginas: part.paginas, proxima: part.proxima, mudancas: content(`arquivo do pedido ${run.id}`, part.parte, PIECE) };
    },
    comecar: async (key, input) => {
      mayAct(key);
      const run = runOf(key, input.pedido);
      if (run.state === "AWAITING_APPROVAL") refuse("O pedido não avança neste estado: ele espera a pessoa decidir, na tela do Primorion.");
      runs.requireAdvance(run.id);
      if (run.mode === "real") runs.advanceInBackground(run.id); else await runs.advance(run.id, true);
      const now = runs.get(run.id);
      return { id: now.id, situacao: STATE[now.state], espera: waits(now), proximo: "Use “acompanhar”. Uma etapa leva minutos: espere pelo menos 30 segundos entre uma consulta e outra." };
    },
    responder: async (key, input) => {
      mayAct(key);
      const run = runOf(key, input.pedido);
      if (run.mode === "real") { const available = deps.ready(); if (!available.ready) refuse(clean(available.reason, 300)); }
      if (!Array.isArray(input.respostas) || input.respostas.some(a => typeof a !== "string" || !a.trim())) refuse("“respostas” é uma lista de textos, um para cada pergunta, na ordem.");
      await runs.answerQuestions(run.id, { round: text(input.rodada, "rodada", 80), answers: input.respostas });
      runs.advanceInBackground(run.id);
      return { id: run.id, situacao: STATE[runs.get(run.id).state], proximo: "As respostas foram entregues e o pedido continua. Use “acompanhar”." };
    },
  };
  /** A line for the record: what was asked, without the long texts. */
  const summary = (tool: ToolName, input: Record<string, unknown>) => clean(
    tool === "criar_projeto" ? `“${input.nome}”${input.pasta_existente ? ` em ${input.pasta_existente}` : ", do zero"}`
      : tool === "criar_pedido" ? `“${input.titulo}” no projeto ${input.projeto}${input.ensaio === true ? " (ensaio)" : ""}`
      : [input.pedido, input.projeto && `projeto ${input.projeto}`, input.arquivo].filter(Boolean).join(", "), 200);

  /** The only door of the AIs. `folder`: where the program that asks is running. */
  async function call(authorization: string | undefined, body: unknown, folder = ""): Promise<Said> {
    const key = keys.enter(authorization), v = record(body, "Pedido");
    // The program of the AI opened and found the connection. Nothing is asked, so nothing goes to the record: the screen shows it works.
    if (v.tool === HELLO) { keys.heard(key.id); return { text: "", isError: false }; }
    const tool = TOOLS.find(t => t.name === v.tool);
    if (!tool) throw new KeyError(404, "Esta ferramenta não existe.");
    const input = v.input === undefined || v.input === null ? {} : record(v.input, "Pedido"), what = summary(tool.name, input);
    const fail = (message: string, outcome: string): Said => { keys.note(key, tool.name, tool.level, what, outcome); return { text: message, isError: true }; };
    // An AI inside an execution of the Primorion never gets this door, even if it found a key.
    const way = folder ? path.relative(deps.workspaces, folder) : "..";
    if (!way.startsWith("..") && !path.isAbsolute(way)) return fail("Esta conexão não funciona de dentro de um pedido do Primorion.", "recusado: veio de dentro de um pedido");
    if (catalog.isPaused()) return fail("A pessoa parou os agentes no Primorion. Nada é aceito até ela religar, na tela do Primorion.", "recusado: os agentes estão parados");
    try { keys.spend(key, tool.level); } catch (error) { if (error instanceof KeyError) return fail(error.message, "recusado: limite por hora"); throw error; }
    try {
      const done = await table[tool.name](key, input), said = JSON.stringify(done);
      keys.note(key, tool.name, tool.level, what, tool.name === "criar_projeto" || tool.name === "criar_pedido" ? `feito: ${(done as { id: string }).id}` : "feito");
      return { text: said, isError: false };
    } catch (error) {
      if (error instanceof Refused || error instanceof CatalogError || error instanceof ProjectPathError || error instanceof GitError) return fail(clean(error.message, 600), `recusado: ${clean(error.message.split(/(?<=[.!?])\s/)[0], 200)}`);
      keys.note(key, tool.name, tool.level, what, "falhou");
      throw error;
    }
  }

  // --- The screen, with the key of the page ---

  const shown = (key: McpKey) => ({ ...key, usedThisHour: keys.used(key.id) });
  const board = () => ({ keys: keys.list().map(shown), log: keys.log(null), windows: process.platform === "win32" });
  /** What stops the reading of the file of another program is said to the person, and is not a failure. */
  const look = (client: Exclude<McpKey["client"], "outra">) => { try { return preview(client, launch("pmcp_0000000000_0", deps.dataFolder)); } catch (error) { if (error instanceof ClientError) throw new KeyError(409, error.message); throw error; } };
  const fileClient = (value: unknown) => choice(value, ["claude-app", "claude-code", "codex"] as const, "Programa");
  const NAMES = { "claude-app": "Claude (aplicativo)", "claude-code": "Claude Code (terminal)", codex: "Codex", outra: "Outra IA" } as const;
  const leave = (key: McpKey) => {
    let cleaned = false, problem = "";
    if (key.wrote && key.client !== "outra") try { cleaned = disconnect(key.client, key.wrote, key.id); } catch (error) { if (!(error instanceof ClientError)) throw error; problem = error.message; }
    keys.remove(key.id);
    return { cleaned, problem, file: key.wrote?.file ?? null };
  };
  type Handler = (params: string[], input: () => Promise<unknown>) => unknown;
  const pages: readonly (readonly [string, RegExp, Handler])[] = [
    ["GET", /^\/api\/mcp$/, board],
    ["GET", /^\/api\/mcp\/log\/(\d+)$/, ([before]) => ({ log: keys.log(null, Number(before)) })],
    ["POST", /^\/api\/mcp\/preview$/, async (_, input) => look(fileClient(record(await input(), "Conexão").client))],
    ["POST", /^\/api\/mcp\/connect$/, async (_, input) => {
      const v = record(await input(), "Conexão"), client = choice(v.client, CLIENTS, "Programa"), name = v.name === undefined ? NAMES[client] : text(v.name, "Nome", 60);
      if (keys.list().length >= 20) throw new KeyError(409, "Já há 20 conexões. Remova uma que não usa mais.");
      if (client === "outra") {
        const made = keys.create(name, client), l = launch(made.secret, deps.dataFolder), linux = launchFromLinux(l);
        return { ...board(), made: { id: made.key.id, texts: [
          { title: "Para a maioria das IAs", about: "Cole no arquivo de MCPs da sua IA (Cursor, Gemini e outras usam este formato).", text: entryText("outra", l) },
          { title: "VS Code", about: "No VS Code, abra a paleta de comandos, escolha “MCP: Open User Configuration” e cole.", text: vscodeText(l) },
          { title: "opencode", about: "Cole no arquivo opencode.json, dentro da pasta .config/opencode da sua pasta pessoal.", text: opencodeText(l) },
          { title: "Claude Code, pelo terminal", about: "Um comando só, no terminal.", text: commandFor("claude-code", l) },
          { title: "Codex, pelo terminal", about: "Um comando só, no terminal.", text: commandFor("codex", l) },
          ...(process.platform === "win32" ? [
            { title: "IA que roda no Linux dentro do Windows", about: "Cole no arquivo de MCPs dela. O caminho é diferente porque, de lá, quem fala com o Primorion é o programa do Windows.", text: entryText("outra", linux) },
            { title: "Codex no Linux dentro do Windows", about: "Um comando só, no terminal do Linux.", text: commandFor("codex", linux) },
            { title: "opencode no Linux dentro do Windows", about: "Cole no arquivo ~/.config/opencode/opencode.json do Linux.", text: opencodeText(linux) }] : []),
        ] } };
      }
      const before = look(client);
      if (before.taken) throw new KeyError(409, `Já existe ali uma conexão chamada “primorion” que não foi feita por aqui. Nada foi mudado. Tire-a do arquivo ${before.file} e tente de novo.`);
      const old = keys.list().filter(k => k.client === client && k.wrote?.file === before.file), made = keys.create(name, client);
      try { keys.change(made.key.id, { wrote: connect(client, launch(made.secret, deps.dataFolder), clock()) }); }
      catch (error) { keys.remove(made.key.id); if (error instanceof ClientError) throw new KeyError(409, error.message); throw new KeyError(409, `Não consegui escrever em ${before.file}. Nada foi mudado. Confira se o arquivo não está aberto ou protegido.`); }
      // The one of before was in the same file: its entry was replaced, and its key opens nothing anymore.
      for (const k of old) keys.remove(k.id);
      const now = keys.get(made.key.id);
      return { ...board(), made: { id: now.id, file: now.wrote!.file, copy: now.wrote!.copy, restart: before.restart } };
    }],
    ["POST", /^\/api\/mcp\/keys\/([0-9a-f]{10})$/, async ([id], input) => {
      const v = record(await input(), "Conexão"), known = new Set(catalog.projects().map(p => p.id));
      if (v.perHour !== undefined && !(Number.isInteger(v.perHour) && (v.perHour as number) >= 1 && (v.perHour as number) <= 200)) throw new KeyError(400, "O limite por hora fica entre 1 e 200.");
      if (v.projects !== undefined && !(Array.isArray(v.projects) && v.projects.every(p => typeof p === "string" && known.has(p)))) throw new KeyError(400, "Escolha projetos que existem.");
      for (const flag of ["on", "mayStart"] as const) if (v[flag] !== undefined && typeof v[flag] !== "boolean") throw new KeyError(400, "Diga ligado ou desligado.");
      keys.change(id!, { ...(v.on === undefined ? {} : { on: v.on as boolean }), ...(v.mayStart === undefined ? {} : { mayStart: v.mayStart as boolean }), ...(v.perHour === undefined ? {} : { perHour: v.perHour as number }), ...(v.projects === undefined ? {} : { projects: v.projects as string[] }) });
      return board();
    }],
    ["POST", /^\/api\/mcp\/keys\/([0-9a-f]{10})\/remove$/, ([id]) => { const left = leave(keys.get(id!)); return { ...board(), left }; }],
  ];
  return { call, pages };
}
