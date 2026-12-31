/**
 * Configuration catalog: projects plus versioned agents, skills, MCP servers
 * and workflows. Every save creates an immutable revision; runs keep the
 * revisions they started with. Configuration never grants execution.
 */
import { choosePlace, choosePiece, SHOWS } from "./seasons.ts";
import { isColour, PARTS, themesOf, type Colours, type ColourTheme, type SavedTheme } from "./themes.ts";
import { SOUND_IDS, soundChoice, VOLUMES, type Volume } from "./sounds.ts";
import { parseWear } from "./wear.ts";
import { hiddenMcps } from "../integrations/mcp/known.ts";
import { FACTORY_AGENTS, FACTORY_SKILLS, REGRESSION, SCOPE, SCOPE_TITLE } from "./factory.ts";
import { DESIGN_AGENT, SKILL_MODELS } from "./templates.ts";
import { installed, needs, STORE } from "./store.ts";
import { mcpCommand, mcpHere, type McpOffer } from "./mcps.ts";
import { createHash, randomUUID } from "node:crypto";
import { rmdirSync } from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { MAIN_PART, PART_KINDS, projectParts, slugify, type Module, type Part, type PartKind } from "./parts.ts";
import { newFolder } from "../integrations/git/run-workspace.ts";
import { resolveProjectRoot } from "../context/project-reader.ts";
import { transaction } from "../persistence/database.ts";
import { containsSecret, tellsSecret } from "../telemetry/secrets.ts";
import {
  activeWorkflow, around, DEFAULT_WORKFLOW, DESIGN_WORKFLOW, NODE_KINDS, validateWorkflow,
  type EdgeCondition, type NodeKind, type Workflow, type WorkflowProblem,
} from "../workflows/definition.ts";

import { AI_IDS, FIRST_APPROVED, type ProviderName } from "./ais.ts";

export type Kind = "agent" | "skill" | "mcp" | "workflow";
export type Policy = "allow" | "approval" | "deny";
export type { ProviderName };
export type Agent = Readonly<{
  name: string; role: string; instructions: string; skills: readonly string[]; mcps: readonly string[];
  bindings: readonly Readonly<{ provider: ProviderName; model: string }>[];
  permissions: Readonly<{ read: Policy; write: Policy; network: Policy }>;
  /** Draws screens: what it describes becomes a FigCraft file and pictures. */
  design?: boolean;
}>;
export type Skill = Readonly<{ name: string; description: string; files: readonly Readonly<{ path: string; content: string }>[] }>;
export type Mcp = Readonly<{
  name: string; transport: "stdio" | "http"; target: string; scope: string; enabled: boolean;
  tools: readonly Readonly<{ name: string; description: string; policy: Policy }>[];
}>;
export type Bodies = { agent: Agent; skill: Skill; mcp: Mcp; workflow: Workflow };
export type Revision<K extends Kind = Kind> = Readonly<{
  kind: K; id: string; version: number; body: Bodies[K]; digest: string; createdAt: number;
}>;
export type Project = Readonly<{
  id: string; name: string; description: string; rootPath: string | null; workflowId: string;
  team: readonly string[]; archived: boolean;
  /** Operator consent for agents to work on a separate branch of this project. */
  allowAgents: boolean;
  /** Commands that prove the result, run only after approval in each execution. */
  checks: readonly string[];
  /** What `rootPath` holds, and the other folders of the project. */
  mainKind: PartKind; parts: readonly Part[]; createdAt: number; updatedAt: number;
}>;

/** These texts travel in backups and prompts, so a key pasted in them would leave with them. */
function noSecrets(texts: readonly string[], what: string): void {
  if (texts.some(tellsSecret)) invalid(`${what} parece ter uma senha ou chave no texto. Ela iria para o backup e para as IAs. Guarde-a no .env da pasta do projeto.`);
}
export class CatalogError extends Error {
  readonly code: "invalid" | "not-found" | "conflict";
  readonly problems: readonly WorkflowProblem[];
  /** What the screen needs to offer a way out, such as the project that has the folder. */
  readonly extra: Readonly<Record<string, unknown>>;
  constructor(code: CatalogError["code"], message: string, problems: readonly WorkflowProblem[] = [], extra: Readonly<Record<string, unknown>> = {}) {
    super(message);
    this.code = code;
    this.problems = problems;
    this.extra = extra;
  }
}
const invalid = (message: string): never => { throw new CatalogError("invalid", message); };

type Rec = Record<string, unknown>;
export function record(value: unknown, label: string): Rec {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Rec : invalid(`${label} inválido.`);
}
export function text(value: unknown, label: string, max: number, optional = false): string {
  if (optional && (value === undefined || value === null)) return "";
  if (typeof value !== "string" || value.includes("\0")) return invalid(`${label} inválido.`);
  const out = value.trim();
  if (!out && !optional) return invalid(`Preencha ${label.toLowerCase()}.`);
  if (value.length > max) return invalid(`${label} passa do limite de ${max} caracteres.`);
  return out;
}
export function choice<T extends string>(value: unknown, options: readonly T[], label: string): T {
  return options.includes(value as T) ? value as T : invalid(`${label} inválido.`);
}
function list<T>(value: unknown, label: string, max: number, each: (item: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > max) return invalid(`${label}: lista inválida ou acima de ${max} itens.`);
  return Array.from(value, each);
}
function unique<T>(items: T[], key: (item: T) => string, label: string): T[] {
  return new Set(items.map(key)).size === items.length ? items : invalid(`${label}: há itens repetidos.`);
}
const KINDS = Object.keys(PART_KINDS) as PartKind[];
function commands(value: unknown): string[] {
  const checks = list(value ?? [], "Verificações", 12, item => {
    const command = text(item, "Verificação", 300);
    return /[\r\n]/.test(command) ? invalid("Escreva um comando por linha.") : command;
  });
  if (containsSecret(checks.join("\n"))) invalid("Uma verificação parece conter uma credencial. Remova-a antes de salvar.");
  return checks;
}
const POLICIES = ["allow", "approval", "deny"] as const;
const slug = (value: unknown, label = "Identificador"): string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value) ? value : invalid(`${label} inválido.`);
export { slugify };
const integer = (value: unknown, label: string, min: number, max: number): number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? value as number : invalid(`${label} deve ficar entre ${min} e ${max}.`);

/** `draft`: one that the person is still drawing may have no name and no beginning. */
function parseFlow(input: unknown, draft = false): Workflow {
  const v = record(input, "Fluxo");
  return {
    name: text(v.name, "Nome", 80, draft), description: text(v.description, "Descrição", 300, true), start: draft && v.start === "" ? "" : slug(v.start, "Nó inicial"),
    nodes: list(v.nodes, "Nós", 40, item => {
      const n = record(item, "Nó");
      return {
        id: slug(n.id, "Nó"), name: text(n.name, "Nome da etapa", 60, draft), kind: choice<NodeKind>(n.kind, NODE_KINDS, "Tipo do nó"),
        description: text(n.description, "Descrição do nó", 200, true), agentId: n.agentId === null ? null : slug(n.agentId, "Agente"),
        timeoutS: integer(n.timeoutS, "Timeout (s)", 1, 7200), retries: integer(n.retries, "Retries", 0, 5),
        x: integer(n.x, "Posição", -5000, 5000), y: integer(n.y, "Posição", -5000, 5000), ...(n.off === true ? { off: true } : {}),
        ...(Array.isArray(n.skills) && n.skills.length ? { skills: unique(list(n.skills, "Skills", 30, s => slug(s, "Skill")), s => s, "Skills") } : {}),
      };
    }),
    edges: list(v.edges, "Conexões", 120, item => {
      const e = record(item, "Conexão");
      return { from: slug(e.from), to: slug(e.to), on: choice<EdgeCondition>(e.on, ["success", "failure", "human"], "Condição") };
    }),
    // Where the person passed the lines of the drawing. Only kept when there is something, so that a flow without it is written as it always was.
    ...(Array.isArray(v.routes) && v.routes.length ? { routes: unique(list(v.routes, "Caminhos das linhas", 120, item => {
      const r = record(item, "Caminho da linha"), side = (s: unknown) => choice(s, ["r", "b", "l", "t"] as const, "Lado da etapa");
      return { from: slug(r.from), on: choice<EdgeCondition>(r.on, ["success", "failure", "human"], "Condição"), to: slug(r.to), ...(r.out === undefined ? {} : { out: side(r.out) }), ...(r.in === undefined ? {} : { in: side(r.in) }),
        ...(r.bends === undefined ? {} : { bends: list(r.bends, "Trechos da linha", 12, n => integer(n, "Trecho da linha", -6000, 6000)) }), ...(r.tag === undefined ? {} : { tag: integer(r.tag, "Lugar da etiqueta", 0, 1000) }) };
    }), r => `${r.from} ${r.on}`, "Caminhos das linhas") } : {}),
  };
}
export const PARSERS: { [K in Kind]: (input: unknown) => Bodies[K] } = {
  agent(input) {
    const v = record(input, "Agente");
    const p = record(v.permissions, "Permissões");
    const bindings = unique(list(v.bindings, "Provedores", AI_IDS.length, item => {
      const b = record(item, "Provedor");
      return { provider: choice(b.provider, AI_IDS, "Provedor"), model: text(b.model, "Modelo", 80, true) };
    }), b => b.provider, "Provedores");
    if (!bindings.length) invalid("Escolha ao menos um provedor.");
    return {
      name: text(v.name, "Nome", 80), role: text(v.role, "Papel", 80), instructions: text(v.instructions, "Instruções", 8000, true),
      skills: unique(list(v.skills, "Skills", 30, s => slug(s, "Skill")), s => s, "Skills"),
      mcps: unique(list(v.mcps, "MCPs", 30, s => slug(s, "MCP")), s => s, "MCPs"), bindings,
      permissions: {
        read: choice(p.read, POLICIES, "Permissão de leitura"), write: choice(p.write, POLICIES, "Permissão de escrita"),
        network: choice(p.network, POLICIES, "Permissão de rede"),
      },
      ...(v.design === true ? { design: true } : {}),
    };
  },
  skill(input) {
    const v = record(input, "Skill");
    const files = unique(list(v.files, "Arquivos", 30, item => {
      const f = record(item, "Arquivo");
      const file = text(f.path, "Nome do arquivo", 120);
      if (!/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/){0,3}[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:md|txt|json|ya?ml)$/.test(file)) {
        invalid(`Nome de arquivo não permitido: ${file}`);
      }
      if (typeof f.content !== "string" || f.content.length > 100_000 || f.content.includes("\0")) invalid(`Conteúdo inválido em ${file}.`);
      return { path: file, content: f.content as string };
    }), f => f.path.toLowerCase(), "Arquivos");
    const main = files.find(f => f.path === "SKILL.md");
    if (!main?.content.trim()) invalid("A skill precisa de um SKILL.md com conteúdo.");
    return { name: text(v.name, "Nome", 80), description: text(v.description, "Descrição", 300, true), files };
  },
  mcp(input) {
    const v = record(input, "MCP");
    const transport = choice(v.transport, ["stdio", "http"] as const, "Transporte");
    const target = text(v.target, transport === "http" ? "Endereço" : "Comando", 500);
    if (transport === "http") {
      let url: URL | null = null;
      try { url = new URL(target); } catch { /* reported below */ }
      if (!url || !["http:", "https:"].includes(url.protocol)) invalid("Endereço precisa ser http ou https.");
      if (url!.username || url!.password || url!.search) invalid("Não coloque credenciais ou parâmetros no endereço.");
    }
    if (typeof v.enabled !== "boolean") invalid("Situação do MCP inválida.");
    return {
      name: text(v.name, "Nome", 80), transport, target, scope: text(v.scope, "Escopo", 500, true), enabled: v.enabled as boolean,
      tools: unique(list(v.tools, "Ferramentas", 60, item => {
        const t = record(item, "Ferramenta");
        return { name: text(t.name, "Ferramenta", 80), description: text(t.description, "Descrição", 200, true), policy: choice(t.policy, POLICIES, "Política") };
      }), t => t.name, "Ferramentas"),
    };
  },
  workflow: input => parseFlow(input),
};

const colours = (value: unknown, side: string): Colours => { const v = record(value, side); return Object.fromEntries(Object.entries(PARTS).map(([key, label]) => [key, isColour(v[key]) ? (v[key] as string).toLowerCase() : invalid(`${side}: a cor “${label}” não é válida.`)])) as Colours; };
export function parseTheme(input: unknown): ColourTheme {
  const v = record(input, "Tema"), wear = parseWear(v.wear);
  return { name: text(v.name, "Nome", 60), about: text(v.about, "Descrição", 200, true), light: colours(v.light, "Claro"), dark: colours(v.dark, "Escuro"), ...(Object.keys(wear).length ? { wear } : {}) };
}
export type WorkflowDraft = Readonly<{ id: string; base: number; body: Workflow; updatedAt: number }>;
const MAX_THEMES = 60;
export class Catalog {
  private readonly db: DatabaseSync;
  private readonly clock: () => number;
  constructor(db: DatabaseSync, clock: () => number) { this.db = db; this.clock = clock; }

  /** What is in use. What the person removed stays kept, because executions point to it, but it leaves every screen. */
  list<K extends Kind>(kind: K): Revision<K>[] {
    const gone = this.gone();
    return this.db.prepare(`SELECT * FROM revisions r WHERE kind=? AND version=
      (SELECT max(version) FROM revisions WHERE kind=r.kind AND id=r.id) ORDER BY created_at, rowid`).all(kind)
      .map(row => this.revision<K>(row)).filter(r => !gone.has(`${kind}/${r.id}`));
  }
  history<K extends Kind>(kind: K, id: string): Revision<K>[] {
    return this.db.prepare("SELECT * FROM revisions WHERE kind=? AND id=? ORDER BY version DESC").all(kind, id)
      .map(row => this.revision<K>(row));
  }
  get<K extends Kind>(kind: K, id: string): Revision<K> {
    const latest = this.history(kind, id)[0];
    if (!latest) throw new CatalogError("not-found", "Item não encontrado no catálogo.");
    return latest;
  }
  private revision<K extends Kind>(row: Record<string, unknown>): Revision<K> {
    return {
      kind: row.kind as K, id: String(row.id), version: Number(row.version), body: JSON.parse(String(row.body)) as Bodies[K],
      digest: String(row.digest), createdAt: Number(row.created_at),
    };
  }

  checkWorkflow(input: unknown): WorkflowProblem[] {
    const flow = parseFlow(input, true), agents = this.list("agent"), problems = validateWorkflow(flow, new Set(agents.map(a => a.id)));
    if (!flow.name) problems.push({ nodeId: null, message: "O fluxo está sem nome.", todo: "Escreva em “Dados do fluxo”." });
    for (const n of flow.nodes) if (!n.name) problems.push({ nodeId: n.id, message: "Uma etapa está sem nome.", todo: "Abra a etapa e escreva." });
    // Everybody only reads: the run would end with nothing to deliver.
    const work = activeWorkflow(flow).nodes.filter(n => n.kind === "agent"), named = [...new Set(work.map(n => agents.find(a => a.id === n.agentId)?.body.name))];
    if (!problems.length && !work.some(n => agents.find(a => a.id === n.agentId)?.body.permissions.write !== "deny")) problems.push({ nodeId: work.at(-1)!.id, message: `Ninguém neste fluxo pode escrever: ${named.join(", ")} só ${named.length > 1 ? "leem e apontam" : "lê e aponta"}. No fim, não haveria nada para entregar.`, todo: "Coloque um agente que escreve, como “Escritor de documentos”, da Loja, ou “Engenharia”." });
    // Tests and review only count for what was written before them: without this the run would be refused at the very end, after spending everything.
    if (!problems.length) {
      const running = activeWorkflow(flow);
      for (const [kind, usual] of [["gate", "Testes"], ["review", "Revisão"]] as const) if (running.nodes.some(n => n.kind === kind)) {
        for (const n of work) if (agents.find(a => a.id === n.agentId)?.body.permissions.write !== "deny" && around(running, n.id, kind)) problems.push({ nodeId: n.id, message: `“${n.name}” escreve depois de “${running.nodes.find(x => x.kind === kind)?.name ?? usual}”. O que ela escrever chegaria ao fim sem ser conferido, e o pedido seria recusado na conclusão.`, todo: `Coloque “${n.name}” antes, ou faça o caminho dela passar de novo por ${kind === "gate" ? "testes" : "revisão"}.` });
      }
    }
    return problems;
  }

  /** `expectedVersion` 0 creates; otherwise it must be the version that was edited. */
  save<K extends Kind>(kind: K, id: string | null, expectedVersion: number, input: unknown, restoring = false): Revision<K> {
    const body = PARSERS[kind](input);
    const serialized = JSON.stringify(body);
    if (containsSecret(serialized)) invalid("O conteúdo parece conter uma credencial. Remova-a antes de salvar.");
    return transaction(this.db, () => {
      let target: string;
      if (id === null) {
        if (expectedVersion !== 0) invalid("Versão inválida para um item novo.");
        const base = slugify(body.name);
        target = base;
        // A flow never gets the address of the new one, nor the place of a draft that is still being drawn.
        const held = kind === "workflow" ? new Set(["novo", ...this.drafts().map(d => d.id)]) : new Set<string>();
        for (let n = 2; this.history(kind, target).length || held.has(target); n++) target = `${base}-${n}`;
      } else {
        target = slug(id);
        if (restoring && expectedVersion === 0 && !this.history(kind, target).length) { /* comes back with the name others refer to */ }
        else if (this.get(kind, target).version !== expectedVersion) {
          throw new CatalogError("conflict", "Este item foi alterado em outra janela. Recarregue antes de salvar.");
        }
      }
      if (kind === "workflow") {
        const problems = this.checkWorkflow(body);
        if (problems.length) throw new CatalogError("invalid", "O fluxo tem problemas e não foi salvo.", problems);
        for (const item of (body as Workflow).nodes.flatMap(n => n.skills ?? [])) if (!this.history("skill", item).length) invalid(`Skill inexistente: ${item}.`);
      }
      if (kind === "agent") {
        const agent = body as Agent;
        for (const [ref, label] of [["skill", agent.skills], ["mcp", agent.mcps]] as const) {
          for (const item of label) if (!this.history(ref, item).length) invalid(`Referência inexistente: ${item}.`);
        }
      }
      this.db.prepare("INSERT INTO revisions VALUES (?,?,?,?,?,?)").run(
        kind, target, expectedVersion + 1, serialized, createHash("sha256").update(serialized).digest("hex"), this.clock(),
      );
      if (kind === "workflow") this.dropDraft(target);
      if (this.gone().has(`${kind}/${target}`)) this.keep("gone", [...this.gone()].filter(g => g !== `${kind}/${target}`));
      return this.get(kind, target);
    });
  }

  private keep(key: string, values: readonly string[]): void { this.db.prepare("INSERT INTO settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").run(key, values.join(",")); }
  private gone(): ReadonlySet<string> { return new Set(String(this.db.prepare("SELECT value FROM settings WHERE key='gone'").get()?.value ?? "").split(",").filter(Boolean)); }
  /** Puts a service of the Loja among the ones that are here. The one that already is stays as it is. */
  /** Flows that the person is still drawing, with what they still lack. An execution never uses one: it takes the last version. */
  drafts(): WorkflowDraft[] { return this.db.prepare("SELECT * FROM drafts ORDER BY updated_at DESC").all().map(r => ({ id: String(r.id), base: Number(r.base), body: JSON.parse(String(r.body)) as Workflow, updatedAt: Number(r.updated_at) })); }
  /** `base`: the version that it began from, or zero for a flow that was never saved. Without `id`, a new one. */
  saveDraft(id: string | null, base: number, input: unknown): WorkflowDraft {
    const body = parseFlow(input, true), serialized = JSON.stringify(body);
    if (containsSecret(serialized)) invalid("O conteúdo parece conter uma credencial. Remova-a antes de guardar.");
    return transaction(this.db, () => {
      const all = this.drafts(); let target = id === null ? "" : slug(id);
      if (id === null) { if (all.length >= 60) throw new CatalogError("conflict", "Há rascunhos demais. Apague os que não usa, em Fluxos."); for (let n = 1; !target || all.some(d => d.id === target) || this.history("workflow", target).length; n++) target = `rascunho-${n}`; }
      else if (!this.list("workflow").some(w => w.id === target) && !all.some(d => d.id === target)) throw new CatalogError("not-found", "Este fluxo não existe mais. Use “Salvar como novo” para não perder o que está no board.");
      this.db.prepare("INSERT INTO drafts VALUES (?,?,?,?) ON CONFLICT (id) DO UPDATE SET base=excluded.base, body=excluded.body, updated_at=excluded.updated_at").run(target, integer(base, "Versão", 0, 1_000_000), serialized, this.clock());
      return { id: target, base, body, updatedAt: this.clock() };
    });
  }
  dropDraft(id: string): void { this.db.prepare("DELETE FROM drafts WHERE id=?").run(id); }
  /** A version made from a draft: the two happen together, or neither. */
  publish(id: string | null, expectedVersion: number, input: unknown, draft: string | null): Revision<"workflow"> { return transaction(this.db, () => { const saved = this.save("workflow", id, expectedVersion, input); if (draft) this.dropDraft(slug(draft)); return saved; }); }
  installMcp(offer: McpOffer): Revision<"mcp"> {
    if (!offer.launch) return invalid(offer.why ?? "Este MCP ainda não pode ser instalado.");
    const has = mcpHere(offer, this.list("mcp")); if (has) return has;
    const place = slugify(offer.name), old = this.gone().has(`mcp/${place}`) ? this.history("mcp", place)[0]!.version : 0;
    // An address with parameters is not kept here, as in the ones made by hand. Who connects reads the whole address in the Loja.
    return this.save("mcp", old ? place : null, old, { name: offer.name, transport: offer.launch.transport === "http" ? "http" : "stdio", target: offer.launch.transport === "http" ? mcpCommand(offer).split("?")[0]! : mcpCommand(offer), scope: "", enabled: false, tools: [] });
  }
  /** Skills and MCPs leave the agents and the steps that use them, and an agent leaves the teams. A step without its agent, or a project without its flow, would not work: those are still refused by `remove`. */
  detach(kind: "agent" | "skill" | "mcp", id: string): void {
    if (kind !== "agent") for (const a of this.list("agent")) if ((kind === "skill" ? a.body.skills : a.body.mcps).includes(id)) this.save("agent", a.id, a.version, { ...a.body, ...(kind === "skill" ? { skills: a.body.skills.filter(s => s !== id) } : { mcps: a.body.mcps.filter(m => m !== id) }) });
    if (kind === "skill") for (const w of this.list("workflow")) if (w.body.nodes.some(n => n.skills?.includes(id))) this.save("workflow", w.id, w.version, { ...w.body, nodes: w.body.nodes.map(n => n.skills?.includes(id) ? { ...n, skills: n.skills.filter(s => s !== id) } : n) });
    if (kind === "agent") for (const p of this.projects()) if (p.team.includes(id)) this.db.prepare("UPDATE projects SET team=? WHERE id=?").run(JSON.stringify(p.team.filter(a => a !== id)), p.id);
  }
  /** Takes an item out of use. `uninstall` first takes it from the places where it can leave. Refused while something still depends on it, saying what. Installing it again, or restoring a backup, brings it back. */
  uninstall(kind: Kind, id: string): void { transaction(this.db, () => { if (kind !== "workflow") this.detach(kind, id); this.remove(kind, id); }); }
  remove(kind: Kind, id: string): void {
    const item = this.list(kind).find(i => i.id === id) ?? (() => { throw new CatalogError("not-found", "Item não encontrado."); })();
    const users = kind === "skill" ? [...this.list("agent").filter(a => a.body.skills.includes(id)).map(a => `o agente “${a.body.name}”`), ...this.list("workflow").filter(w => w.body.nodes.some(n => n.skills?.includes(id))).map(w => `o fluxo “${w.body.name}”`)]
      : kind === "mcp" ? this.list("agent").filter(a => a.body.mcps.includes(id)).map(a => `o agente “${a.body.name}”`)
      : kind === "agent" ? [...this.list("workflow").filter(w => w.body.nodes.some(n => n.agentId === id)).map(w => `o fluxo “${w.body.name}”`), ...this.projects().filter(p => p.team.includes(id)).map(p => `a equipe do projeto “${p.name}”`)]
      : this.projects().filter(p => p.workflowId === id).map(p => `o projeto “${p.name}”`);
    if (users.length) throw new CatalogError("conflict", `“${item.body.name}” está em uso: ${users.slice(0, 3).join(", ")}${users.length > 3 ? ` e mais ${users.length - 3}` : ""}. Troque lá antes de remover.`);
    if (kind === "workflow" && this.list("workflow").length === 1) throw new CatalogError("conflict", "Este é o único fluxo. Crie ou instale outro antes de remover.");
    this.keep("gone", [...this.gone(), `${kind}/${id}`]); if (kind === "workflow") this.dropDraft(id);
  }
  /** Who made the items that came in files, by kind/id. */
  origins(): Record<string, string> { try { return JSON.parse(this.settings().origins || "{}"); } catch { return {}; } }
  setOrigin(kind: Kind, id: string, author: string): void { this.write([["origins", JSON.stringify({ ...this.origins(), [`${kind}/${id}`]: author })]]); }

  /** `id` null creates. The name does not repeat, so two themes are never mistaken for one another. */
  saveTheme(id: string | null, input: unknown, from = ""): SavedTheme {
    const body = parseTheme(input), all = themesOf(this.settings());
    noSecrets([body.name, body.about], "O tema");
    if (id !== null && !all.some(t => t.id === id)) throw new CatalogError("not-found", "Tema não encontrado.");
    if (all.some(t => t.id !== id && slugify(t.body.name) === slugify(body.name))) throw new CatalogError("conflict", `Já existe um tema chamado “${body.name}”. Escolha outro nome.`);
    if (id === null && all.length >= MAX_THEMES) throw new CatalogError("conflict", `Você já tem ${MAX_THEMES} temas. Remova um antes de criar outro.`);
    let fresh = slugify(body.name); for (let n = 2; id === null && all.some(t => t.id === fresh); n++) fresh = `${slugify(body.name)}-${n}`;
    const saved: SavedTheme = { id: id ?? fresh, from: id === null ? from : all.find(t => t.id === id)!.from.replace(/^loja:/, "loja-editado:"), body };
    this.write([["themes", JSON.stringify(id === null ? [...all, saved] : all.map(t => t.id === id ? saved : t))]]);
    return saved;
  }
  /** Puts a theme of the Loja that was changed here back as it came. One write: it is never without the theme. */
  originalTheme(id: string): SavedTheme {
    const all = themesOf(this.settings()), now = all.find(t => t.id === id), item = STORE.find(s => s.kind === "theme" && now?.from === `loja-editado:${s.id}`);
    if (!item) throw new CatalogError("not-found", "Este tema não tem um original na Loja.");
    if (all.some(t => t.id !== id && slugify(t.body.name) === slugify(item.body.name))) throw new CatalogError("conflict", `Já existe um tema chamado “${item.body.name}”. Mude o nome dele antes.`);
    const saved: SavedTheme = { id, from: `loja:${item.id}`, body: parseTheme(item.body) };
    this.write([["themes", JSON.stringify(all.map(t => t.id === id ? saved : t))]]);
    return saved;
  }
  removeTheme(id: string): void {
    const all = themesOf(this.settings());
    if (!all.some(t => t.id === id)) throw new CatalogError("not-found", "Tema não encontrado.");
    this.write([["themes", JSON.stringify(all.filter(t => t.id !== id))], ...(this.settings().colours === id ? [["colours", ""] as [string, string]] : [])]);
  }

  /** Without the ones that the person removed. Their executions point to them, so the line stays in the file. */
  projects(): Project[] { const gone = this.gone(); return this.everyProject().filter(p => !gone.has(`project/${p.id}`)); }
  removedProjects(): ReadonlySet<string> { return new Set([...this.gone()].filter(g => g.startsWith("project/")).map(g => g.slice(8))); }
  private everyProject(): Project[] {
    return this.db.prepare("SELECT * FROM projects ORDER BY archived, created_at, rowid").all().map(row => ({
      id: String(row.id), name: String(row.name), description: String(row.description),
      rootPath: row.root_path === null ? null : String(row.root_path), workflowId: String(row.workflow_id),
      team: JSON.parse(String(row.team)) as string[], archived: row.archived === 1, allowAgents: row.allow_agents === 1, checks: JSON.parse(String(row.checks)) as string[],
      mainKind: String(row.main_kind) as PartKind, parts: JSON.parse(String(row.parts)) as Part[],
      createdAt: Number(row.created_at), updatedAt: Number(row.updated_at),
    }));
  }
  project(id: string): Project {
    return this.projects().find(p => p.id === id) ?? (() => { throw new CatalogError("not-found", "Projeto não encontrado."); })();
  }
  /** Also one that was removed: what it did can still be read. */
  anyProject(id: string): Project { return this.everyProject().find(p => p.id === id) ?? this.project(id); }
  /** `created` keeps the identifiers of folders this class just made. */
  saveProject(id: string | null, input: unknown, created: readonly Part[] = []): Project {
    const v = record(input, "Projeto");
    const name = text(v.name, "Nome", 120);
    const description = text(v.description, "Descrição", 1500, true);
    noSecrets([name, description, ...commands(v.checks)], "O projeto");
    const folder = text(v.rootPath, "Pasta", 500, true);
    const rootPath = folder ? resolveProjectRoot(folder) : null;
    const workflowId = this.get("workflow", slug(v.workflowId, "Fluxo")).id;
    const agents = new Set(this.list("agent").map(a => a.id));
    const team = unique(list(v.team, "Equipe", 40, a => slug(a, "Agente")), a => a, "Equipe");
    if (team.some(a => !agents.has(a))) invalid("A equipe tem um agente que não existe.");
    const allowAgents = v.allowAgents === true;
    if (allowAgents && !rootPath) invalid("Vincule uma pasta antes de permitir agentes.");
    const checks = commands(v.checks);
    const before = id === null ? null : this.project(id);
    const mainKind = v.mainKind === undefined ? before?.mainKind ?? "completo" : choice(v.mainKind, KINDS, "Conteúdo da pasta");
    const parts = v.parts === undefined ? before?.parts ?? [] : list(v.parts, "Pastas", 12, (item): Part => {
      const p = record(item, "Pasta");
      const known = [...before?.parts ?? [], ...created].find(x => x.id === p.id);
      return {
        id: known?.id ?? `f-${randomUUID().slice(0, 8)}`, name: text(p.name, "Nome da pasta", 60), kind: choice(p.kind, KINDS, "Conteúdo da pasta"),
        path: known && known.path === p.path ? known.path : resolveProjectRoot(text(p.path, "Pasta", 500)), checks: commands(p.checks),
      };
    });
    if (parts.length && !rootPath) invalid("Vincule a pasta principal antes das outras.");
    this.checkParts({ rootPath, mainKind, checks, parts });
    if (id !== null) for (const m of this.modules(id)) {
      if (m.targets.some(t => t.partId !== MAIN_PART && !parts.some(p => p.id === t.partId))) invalid(`Uma das pastas removidas é usada pelo módulo “${m.name}”.`);
    }
    return transaction(this.db, () => {
      const mine = new Set([rootPath, ...parts.map(p => p.path)].filter(Boolean));
      const same = this.projects().find(p => p.id !== id && projectParts(p).some(x => mine.has(x.path)));
      if (same) throw new CatalogError("conflict", `Esta pasta já está vinculada ao projeto “${same.name}”.`);
      const now = this.clock();
      if (id !== null) {
        this.project(id);
        this.db.prepare("UPDATE projects SET name=?, description=?, root_path=?, workflow_id=?, team=?, allow_agents=?, checks=?, main_kind=?, parts=?, updated_at=? WHERE id=?")
          .run(name, description, rootPath, workflowId, JSON.stringify(team), allowAgents ? 1 : 0, JSON.stringify(checks), mainKind, JSON.stringify(parts), now, id);
        return this.project(id);
      }
      const fresh = `p-${randomUUID().slice(0, 8)}`;
      this.db.prepare(`INSERT INTO projects (id, name, description, root_path, workflow_id, team, created_at, updated_at, allow_agents, checks, main_kind, parts)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(fresh, name, description, rootPath, workflowId, JSON.stringify(team), now, now, allowAgents ? 1 : 0, JSON.stringify(checks), mainKind, JSON.stringify(parts));
      return this.project(fresh);
    });
  }
  /** Names become folder names in a run; no folder may contain another. */
  private checkParts(project: Pick<Project, "rootPath" | "mainKind" | "checks" | "parts">): void {
    const all = projectParts(project);
    for (const a of all) for (const b of all) {
      const inner = path.relative(a.path, b.path);
      if (a !== b && !inner.startsWith("..") && !path.isAbsolute(inner)) invalid(inner ? `“${b.name}” fica dentro de “${a.name}”. Vincule pastas que não contenham uma à outra.` : `“${a.name}” e “${b.name}” são a mesma pasta.`);
    }
    const twice = all.find((p, i) => all.findIndex(x => slugify(x.name) === slugify(p.name)) !== i);
    if (twice) invalid(`Já há uma pasta chamada “${twice.name}” neste projeto. Use outro nome.`);
  }

  modules(projectId?: string): Module[] {
    return this.db.prepare("SELECT * FROM modules WHERE (? IS NULL OR project_id=?) ORDER BY created_at, rowid").all(projectId ?? null, projectId ?? null).map(r => ({
      id: String(r.id), projectId: String(r.project_id), name: String(r.name), description: String(r.description), criteria: String(r.criteria), targets: JSON.parse(String(r.targets)), createdAt: Number(r.created_at),
    }));
  }
  /** Registers a feature. New folders are created now and join the project. */
  createModule(projectId: string, input: unknown): Module {
    const v = record(input, "Módulo");
    const project = this.project(projectId);
    if (project.archived) throw new CatalogError("conflict", "O projeto está arquivado.");
    if (!project.rootPath) invalid("Vincule uma pasta ao projeto antes de criar módulos.");
    const name = text(v.name, "Nome", 60);
    const description = text(v.description, "Descrição", 3000);
    const criteria = text(v.criteria, "Critérios de aceite", 4000, true);
    noSecrets([name, description, criteria], "O módulo");
    if (this.modules(projectId).some(m => slugify(m.name) === slugify(name))) invalid("Já existe um módulo com este nome.");
    const existing = projectParts(project);
    const added: Part[] = [];
    const undo: (() => void)[] = [];
    try {
      const targets = list(v.targets, "Local do módulo", 4, item => {
        const t = record(item, "Local");
        const kind = choice(t.kind, KINDS, "Conteúdo da pasta");
        if (t.partId !== undefined) {
          const part = existing.find(p => p.id === t.partId) ?? invalid("Uma das pastas escolhidas não existe no projeto.");
          return { kind, partId: part.id };
        }
        const target = path.resolve(text(t.path, "Pasta nova", 500));
        if (!path.isAbsolute(String(t.path).trim())) invalid("Informe o caminho completo da pasta nova.");
        // Refused before it is created: a folder inside another one of the project would belong to both.
        this.checkParts({ ...project, parts: [...project.parts, ...added, { id: "", name: path.basename(target), kind, path: target, checks: [] }] });
        undo.push(newFolder(target));
        const part = { id: `f-${randomUUID().slice(0, 8)}`, name: path.basename(target), kind, path: resolveProjectRoot(target), checks: commands(t.checks) };
        added.push(part);
        return { kind, partId: part.id, created: true };
      });
      if (!targets.length) invalid("Escolha onde o módulo fica.");
      unique(targets, t => `${t.partId}/${t.kind}`, "Local do módulo");
      return transaction(this.db, () => {
        if (added.length) this.saveProject(projectId, { ...project, parts: [...project.parts, ...added] }, added);
        const id = `m-${randomUUID().slice(0, 8)}`;
        this.db.prepare("INSERT INTO modules (id, project_id, name, description, targets, created_at, criteria) VALUES (?,?,?,?,?,?,?)").run(id, projectId, name, description, JSON.stringify(targets), this.clock(), criteria);
        return this.modules(projectId).find(m => m.id === id)!;
      });
    } catch (error) {
      for (const step of undo.reverse()) step();
      throw error;
    }
  }
  /** Folders that the module made leave the project with it, unless another module uses them. On disk only an empty one goes, and never while an execution is open. */
  removeModule(id: string, busy = false): readonly Readonly<{ path: string; deleted: boolean }>[] {
    const module = this.modules().find(m => m.id === id) ?? (() => { throw new CatalogError("not-found", "Módulo não encontrado."); })();
    const mine = new Set(module.targets.filter(t => t.created).map(t => t.partId));
    for (const other of this.modules(module.projectId)) if (other.id !== id) for (const t of other.targets) mine.delete(t.partId);
    const parts = this.everyProject().find(p => p.id === module.projectId)?.parts ?? [];
    transaction(this.db, () => {
      this.db.prepare("DELETE FROM modules WHERE id=?").run(id);
      if (mine.size) this.db.prepare("UPDATE projects SET parts=?, updated_at=? WHERE id=?").run(JSON.stringify(parts.filter(p => !mine.has(p.id))), this.clock(), module.projectId);
    });
    return parts.filter(p => mine.has(p.id)).map(p => { let deleted = false; if (!busy) try { rmdirSync(p.path); deleted = true; } catch { /* it has something in it, or is not there */ } return { path: p.path, deleted }; });
  }

  /** Removes the registration from daily use. Files and history are never touched. */
  archiveProject(id: string, archived: boolean): Project {
    this.project(id);
    this.db.prepare("UPDATE projects SET archived=?, updated_at=? WHERE id=?").run(archived ? 1 : 0, this.clock(), id);
    return this.project(id);
  }

  /** Takes the project off every screen, for good. Its folder is never touched. `busy`: whether an execution of it is open. `waiting`: approved results that are still only in the copy. */
  removeProject(id: string, busy: boolean, waiting: readonly string[] = []): void {
    const project = this.project(id);
    if (busy) throw new CatalogError("conflict", `“${project.name}” tem um pedido aberto. Conclua ou cancele antes de remover.`);
    if (waiting.length) throw new CatalogError("conflict", `“${project.name}” tem resultado aprovado que ainda não foi para a pasta: ${waiting.join(", ")}. Traga antes, ou confirme que quer remover assim mesmo.`);
    this.keep("gone", [...this.gone(), `project/${id}`]);
  }

  /** The removed project that had this folder, the most recent first. */
  removedAt(folder: string): Project | null {
    const gone = this.removedProjects();
    return this.everyProject().filter(p => gone.has(p.id) && projectParts(p).some(x => x.path === folder)).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
  }
  /** A removed project comes back with its modules and executions. Agents stay off until the person allows them again. */
  bringBack(id: string): Project {
    if (!this.removedProjects().has(id)) throw new CatalogError("not-found", "Este projeto não foi removido.");
    const back = this.anyProject(id), mine = new Set(projectParts(back).map(p => p.path)), same = this.projects().find(p => projectParts(p).some(x => mine.has(x.path)));
    if (same) throw new CatalogError("conflict", `A pasta dele já está vinculada ao projeto “${same.name}”.`);
    this.keep("gone", [...this.gone()].filter(g => g !== `project/${id}`));
    this.db.prepare("UPDATE projects SET allow_agents=0, archived=0, updated_at=? WHERE id=?").run(this.clock(), id);
    return this.project(id);
  }
  /** Takes an extra folder off the project, in one step. Nothing changes on disk. A module that would be left without any goes to the main one. */
  removePart(id: string, partId: string, sure: boolean): Project {
    const project = this.project(id), part = project.parts.find(p => p.id === partId) ?? (() => { throw new CatalogError("not-found", "Esta pasta não está no projeto."); })();
    const users = this.modules(id).filter(m => m.targets.some(t => t.partId === partId));
    if (users.length && !sure) throw new CatalogError("conflict", `“${part.name}” é usada por ${users.map(m => `“${m.name}”`).join(", ")}. Confirme para tirar também de lá.`);
    return transaction(this.db, () => {
      for (const m of users) {
        const kept = m.targets.filter(t => t.partId !== partId);
        this.db.prepare("UPDATE modules SET targets=? WHERE id=?").run(JSON.stringify(kept.length ? kept : [{ kind: m.targets[0]!.kind, partId: MAIN_PART }]), m.id);
      }
      this.db.prepare("UPDATE projects SET parts=?, updated_at=? WHERE id=?").run(JSON.stringify(project.parts.filter(p => p.id !== partId)), this.clock(), id);
      return this.project(id);
    });
  }

  settings(): Record<string, string> {
    const saved = Object.fromEntries(this.db.prepare("SELECT key, value FROM settings").all().map(r => [String(r.key), String(r.value)]));
    return { projectsRoot: "", theme: "system", density: "comfortable", width: "part", menu: "", size: "100", seen: "", read: "", pace: "decisao", opening: "window", updates: "avisar", off: "", approved: FIRST_APPROVED.join(","), closed: "", paused: "", setup: "", season: "on", motion: "on", titleBar: "primorion", pieces: "", hiddenMcps: "[]", colours: "", themes: "[]", projectImages: "{}", author: "", ...saved };
  }
  /** Only what was sent changes, so a tab opened earlier does not bring its old choices back. */
  saveSettings(input: unknown): Record<string, string> {
    const v = record(input, "Preferências");
    const next: [string, string][] = [];
    if (v.projectsRoot !== undefined) { const folder = text(v.projectsRoot, "Pasta de projetos", 500, true); next.push(["projectsRoot", folder ? resolveProjectRoot(folder) : ""]); }
    if (v.theme !== undefined) next.push(["theme", choice(v.theme, ["system", "light", "dark"] as const, "Tema")]);
    if (v.density !== undefined) next.push(["density", choice(v.density, ["comfortable", "compact"] as const, "Densidade")]);
    if (v.width !== undefined) next.push(["width", choice(v.width, ["part", "full"] as const, "Largura das telas")]);
    if (v.menu !== undefined) next.push(["menu", choice(v.menu, ["", "open", "small"] as const, "Menu")]);
    if (v.size !== undefined) next.push(["size", choice(v.size, ["80", "90", "100", "110", "125", "150"] as const, "Tamanho da interface")]);
    // Which version was already presented, and which news were read: one answer for the program and the browser.
    for (const key of ["seen", "read"] as const) if (v[key] !== undefined) { const version = text(v[key], "Versão", 24, true); next.push([key, !version || /^\d+\.\d+\.\d+(-teste\.\d+)?$/.test(version) ? version : invalid("Versão inválida.")]); }
    if (v.pace !== undefined) next.push(["pace", choice(v.pace, ["etapa", "decisao", "fim"] as const, "Ritmo")]);
    if (v.opening !== undefined) next.push(["opening", choice(v.opening, ["window", "browser"] as const, "Onde abrir")]);
    if (v.season !== undefined) next.push(["season", choice(v.season, ["on", "off"] as const, "Tema de época")]);
    if (v.place !== undefined) { const p = record(v.place, "Lugar"), pieces = choosePlace(this.settings(), text(p.id, "Lugar", 40), choice(p.show, SHOWS, "Como aparece")); next.push(["pieces", pieces ?? invalid("Este lugar não existe.")]); }
    if (v.piece !== undefined) {
      const p = record(v.piece, "Componente do tema"), pieces = choosePiece(this.settings(), text(p.theme, "Tema", 40), text(p.id, "Componente", 40, true), choice(p.show, SHOWS, "Como aparece"));
      next.push(["pieces", pieces ?? invalid("Este tema não tem esse componente.")]);
    }
    if (v.colours !== undefined) { const id = text(v.colours, "Tema", 64, true); next.push(["colours", !id || themesOf(this.settings()).some(t => t.id === id) ? id : invalid("Este tema não está instalado.")]); }
    if (v.author !== undefined) { const author = text(v.author, "Seu nome", 60, true); noSecrets([author], "O nome"); next.push(["author", author]); }
    if (v.titleBar !== undefined) next.push(["titleBar", choice(v.titleBar, ["primorion", "windows"] as const, "Barra da janela")]);
    if (v.motion !== undefined) next.push(["motion", choice(v.motion, ["system", "on", "off"] as const, "Movimento na tela")]);
    if (v.sounds !== undefined) next.push(["sounds", choice(v.sounds, ["on", "off"] as const, "Sons")]);
    if (v.soundsFront !== undefined) next.push(["soundsFront", choice(v.soundsFront, ["on", "off"] as const, "Sons com o Primorion na frente")]);
    if (v.soundsVolume !== undefined) next.push(["soundsVolume", choice(v.soundsVolume, Object.keys(VOLUMES) as Volume[], "Volume")]);
    // One switch at a time: the others stay as they are now.
    if (v.sound !== undefined) { const s = record(v.sound, "Som"), id = choice(s.id, SOUND_IDS, "Som"), off = soundChoice(this.settings()).off.filter(o => o !== id); next.push(["soundsOff", (s.on === false ? [...off, id] : off).join(",")]); }
    if (v.setup !== undefined) next.push(["setup", choice(v.setup, ["", "ia", "depois", "feita"] as const, "Primeira abertura")]);
    if (v.updates !== undefined) next.push(["updates", choice(v.updates, ["avisar", "baixar", "manual"] as const, "Atualizações")]);
    if (!next.length) invalid("Nenhuma preferência informada.");
    this.write(next);
    return this.settings();
  }

  /**
   * Choices that are kept the moment they are made: which AIs are off, which may work on projects and which boxes are closed.
   * The screen sends one switch (`ai`, with `off` or `approved`) or one box (`box`), and the others stay as they are now.
   * Whole lists come only from a backup. “Parar os agentes” is not a preference: see `setPaused`.
   */
  setPreference(input: unknown): Record<string, string> {
    const v = record(input, "Preferência");
    if (v.paused !== undefined) invalid("A pausa geral só muda em “Parar os agentes” e “Voltar a trabalhar”.");
    const next: [string, string][] = [];
    const turn = (key: "off" | "approved" | "closed", item: string, inside: unknown) => {
      if (typeof inside !== "boolean") invalid("Informe ligado ou desligado.");
      const now = this.settings()[key]!.split(",").filter(i => i && i !== item);
      if (inside && now.length >= 100) invalid("Caixas fechadas: acima de 100 itens.");
      next.push([key, [...now, ...(inside ? [item] : [])].join(",")]);
    };
    // One choice with three answers: off, only conversations, conversations and projects.
    if (v.use !== undefined) {
      const ai = choice(v.ai, AI_IDS, "IA"), use = choice(v.use, ["off", "talk", "projects"] as const, "Uso da IA");
      turn("off", ai, use === "off"); turn("approved", ai, use === "projects");
    } else if (v.ai !== undefined) turn(v.approved === undefined ? "off" : "approved", choice(v.ai, AI_IDS, "IA"), v.approved === undefined ? v.off : v.approved);
    else if (v.off !== undefined) next.push(["off", unique(list(v.off, "IAs desligadas", AI_IDS.length, p => choice(p, AI_IDS, "IA")), p => p, "IAs desligadas").join(",")]);
    if (v.box !== undefined) turn("closed", slug(v.box, "Caixa"), v.closed);
    else if (v.closed !== undefined) next.push(["closed", unique(list(v.closed, "Caixas fechadas", 100, c => slug(c, "Caixa")), c => c, "Caixas fechadas").join(",")]);
    // An MCP of another program that the person does not want to see here. The settings of that program are not touched.
    if (v.mcp !== undefined) {
      const key = text(v.mcp, "MCP", 200), now = hiddenMcps(this.settings()).filter(k => k !== key);
      if (typeof v.hidden !== "boolean") invalid("Informe se o MCP fica escondido.");
      if (v.hidden && now.length >= 200) invalid("MCPs escondidos: acima de 200 itens.");
      next.push(["hiddenMcps", JSON.stringify(v.hidden ? [...now, key] : now)]);
    }
    if (v.opening !== undefined) next.push(["opening", choice(v.opening, ["window", "browser"] as const, "Onde abrir")]);
    if (v.updates !== undefined) next.push(["updates", choice(v.updates, ["avisar", "baixar", "manual"] as const, "Atualizações")]);
    if (!next.length) invalid("Nenhuma preferência informada.");
    this.write(next);
    return this.settings();
  }
  private write(values: readonly (readonly [string, string])[]): void {
    transaction(this.db, () => { for (const [key, value] of values) this.db.prepare("INSERT INTO settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").run(key, value); });
  }
  isOff(provider: ProviderName): boolean { return this.settings().off!.split(",").includes(provider); }

  /** Working on projects is a permission apart: a backup never gives it. */
  isApproved(provider: ProviderName): boolean { return this.settings().approved!.split(",").includes(provider); }

  /** “Parar os agentes”. Whoever turns it on also has to end what is running, so only the server calls this. */
  setPaused(paused: boolean): void {
    if (typeof paused !== "boolean") invalid("Situação da pausa inválida.");
    this.write([["paused", paused ? "sim" : ""]]);
  }
  /** Which image each project shows, by its version. The image itself is a file: see `api/routes/projects.ts`. */
  setProjectImage(id: string, version: string | null): void {
    let all: Record<string, string> = {}; try { all = JSON.parse(this.settings().projectImages!); } catch { /* it begins again */ }
    const { [this.project(id).id]: _, ...rest } = all; this.write([["projectImages", JSON.stringify(version ? { ...rest, [id]: version } : rest)]]);
  }
  isPaused(): boolean { return this.settings().paused === "sim"; }

  restore(kind: Kind, id: unknown, input: unknown): "added" | "updated" | "same" {
    const target = slug(id), current = this.history(kind, target)[0];
    if (current && JSON.stringify(PARSERS[kind](input)) === JSON.stringify(current.body)) return "same";
    this.save(kind, target, current?.version ?? 0, input, true);
    return current ? "updated" : "added";
  }
  /** Agents stay off until the operator allows them again: a file cannot give that permission. */
  restoreProject(input: unknown, modules: readonly unknown[]): "added" | "same" {
    const v = record(input, "Projeto");
    const all = this.projects(), id = text(v.id, "Projeto", 64);
    if (all.some(p => p.id === id || (p.rootPath !== null && p.rootPath === v.rootPath))) return "same";
    if (!/^p-[0-9a-f]{8}$/.test(id)) invalid("Projeto inválido.");
    // Removed here before: the line is still in the file, with its modules and executions.
    if (this.removedProjects().has(id)) { this.bringBack(id); return "added"; }
    const known = list(v.parts ?? [], "Pastas", 12, p => record(p, "Pasta") as unknown as Part);
    // Modules point to folders by these: a repeated one would send work to the wrong folder.
    if (known.some(p => typeof p.id !== "string" || !/^f-[0-9a-f]{8}$/.test(p.id)) || new Set(known.map(p => p.id)).size !== known.length) invalid("As pastas deste projeto têm identificadores repetidos ou inválidos.");
    const fresh = this.saveProject(null, { ...v, allowAgents: false }, known).id;
    this.db.prepare("UPDATE projects SET id=?, archived=? WHERE id=?").run(id, v.archived === true ? 1 : 0, fresh);
    const parts = new Set([MAIN_PART, ...this.project(id).parts.map(p => p.id)]);
    for (const item of modules) {
      const m = record(item, "Módulo");
      noSecrets([m.name, m.description, m.criteria].filter(t => typeof t === "string"), `O módulo “${String(m.name).slice(0, 60)}”`);
      const targets = list(m.targets, "Local do módulo", 4, t => { const x = record(t, "Local"); return { kind: choice(x.kind, KINDS, "Conteúdo da pasta"), partId: parts.has(String(x.partId)) ? String(x.partId) : invalid("Um módulo usa uma pasta que não existe."), ...(x.created === true ? { created: true } : {}) }; });
      this.db.prepare("INSERT INTO modules (id, project_id, name, description, targets, created_at, criteria) VALUES (?,?,?,?,?,?,?)").run(`m-${randomUUID().slice(0, 8)}`, id, text(m.name, "Nome", 60), text(m.description, "Descrição", 3000), JSON.stringify(targets), this.clock(), text(m.criteria, "Critérios de aceite", 4000, true));
    }
    return "added";
  }
  restoreSettings(input: unknown): void {
    const v = record(input, "Preferências");
    let { projectsRoot } = this.settings();
    try { projectsRoot = v.projectsRoot ? resolveProjectRoot(String(v.projectsRoot)) : projectsRoot; } catch { /* the folder is from another computer */ }
    // The themes of the person come back, and one with the same name as another here stays as it is here.
    const mine = themesOf(v as Record<string, string>);
    for (const t of Array.isArray(mine) ? mine.slice(0, MAX_THEMES) : []) try { this.saveTheme(null, t?.body, text(t?.from, "Origem", 80, true)); } catch (e) { if (!(e instanceof CatalogError)) throw e; }
    const colours = typeof v.colours === "string" && themesOf(this.settings()).some(t => t.id === v.colours) ? v.colours : undefined;
    this.saveSettings({ theme: v.theme, density: v.density, width: v.width, pace: v.pace, projectsRoot, colours });
    // The name that goes with what the person shares. A name from the file that is not valid does not lose the rest.
    if (v.author) try { this.saveSettings({ author: v.author }); } catch (e) { if (!(e instanceof CatalogError)) throw e; }
    this.setPreference({ off: String(v.off ?? "").split(",").filter(Boolean), closed: String(v.closed ?? "").split(",").filter(Boolean) });
  }

  /** The first versions of the two default skills did not say what they were for. Skills the operator edited stay as they are. */
  private explainDefaults(): void {
    for (const [id, before, after, titles] of [["test-regression", "Regressão local", REGRESSION, null], ["engineering-local", "Implementação dentro do escopo do projeto", SCOPE, ["# Engenharia local", `# ${SCOPE_TITLE}`]]] as const) {
      const skill = this.list("skill").find(s => s.id === id);
      if (skill?.version !== 1 || skill.body.description !== before) continue;
      this.save("skill", id, 1, { ...skill.body, description: after, files: skill.body.files.map(f => ({ ...f, content: f.content.replace(`description: ${before}`, `description: ${after}`).replace(titles?.[0] ?? "", titles?.[1] ?? "") })) });
    }
  }
  /**
   * Skills that arrived after the first start. Each is recognized by the identifier it got when it
   * arrived, which never changes: a renamed one is not brought back. A name the operator already
   * uses for another skill is left alone too.
   */
  /** Installs an item of the Store with the skills it needs. What is already here stays as it is. */
  install(id: string): Revision<"agent"> | Revision<"skill"> | Revision<"workflow"> | SavedTheme {
    const item = STORE.find(i => i.id === id);
    if (!item) return invalid("Este item não existe na Loja.");
    return transaction(this.db, () => {
      if (item.kind === "theme") return installed(item, themesOf(this.settings())) ?? this.saveTheme(null, item.body, `loja:${item.id}`);
      const has = installed(item, this.list(item.kind) as Revision<"agent">[]);
      if (has) return has;
      // Removed before: it comes back in its old place, as it is in the Loja today.
      const place = slugify(item.body.name), old = this.gone().has(`${item.kind}/${place}`) ? this.history(item.kind, place)[0]!.version : 0;
      const put = <K extends "agent" | "skill" | "workflow">(kind: K, body: Bodies[K]) => this.save(kind, old ? place : null, old, body);
      if (item.kind === "skill") return put("skill", item.body);
      const came = new Map(needs(item).map(s => [s.id, this.install(s.id).id]));
      if (item.kind === "agent") return put("agent", { ...item.body, skills: [...came.values()] });
      return put("workflow", { ...item.body, nodes: item.body.nodes.map(n => ({ ...n, agentId: came.get(n.agentId ?? "") ?? n.agentId })) });
    });
  }
  private addSkills(): void {
    for (const skill of SKILL_MODELS) {
      if (this.history("skill", slugify(skill.name)).length || this.list("skill").some(s => slugify(s.body.name) === slugify(skill.name))) continue;
      const { id } = this.save("skill", null, 0, skill);
      // Who writes screens starts using it, as a new version, unless the operator already chose other skills.
      const writer = this.list("agent").find(a => a.id === "engenharia");
      if (writer?.body.skills.join() === "engineering-local") this.save("agent", writer.id, writer.version, { ...writer.body, skills: [...writer.body.skills, id] });
    }
  }
  /** The step of planning, the attempts and the approval had other names than the pieces they come from. Once, so that a name that the person writes later stays. */
  private renameSteps(): void {
    if (this.db.prepare("SELECT 1 FROM settings WHERE key='steps-named'").get()) return;
    this.keep("steps-named", ["1"]);
    for (const w of this.list("workflow")) {
      const nodes = w.body.nodes.map(n => n.name === "Plano" && n.agentId === "planejamento" ? { ...n, name: "Planejamento" } : n.name === "Retry" && n.kind === "retry" ? { ...n, name: "Tentar de novo" } : n.name === "Aprovação humana" && n.kind === "approval" ? { ...n, name: "Sua aprovação" } : n);
      if (nodes.every((n, i) => n === w.body.nodes[i])) continue;
      // One that no longer passes the rules keeps its names: opening the program never fails because of this.
      try { this.save("workflow", w.id, w.version, { ...w.body, nodes }); } catch (error) { if (!(error instanceof CatalogError)) throw error; }
    }
  }
  /** The design step arrived later. Once, and never over an agent or workflow that the operator already has with these names. */
  private addDesign(): void {
    // The first drawing of this workflow had crossed lines. Only the places change, and only if nobody touched it.
    const drawn = this.list("workflow").find(w => w.id === slugify(DESIGN_WORKFLOW.name));
    if (drawn?.version === 1 && drawn.body.nodes.find(n => n.id === "implementar")?.y === 220) this.save("workflow", drawn.id, 1, { ...drawn.body, nodes: drawn.body.nodes.map(n => { const place = DESIGN_WORKFLOW.nodes.find(d => d.id === n.id); return place ? { ...n, x: place.x, y: place.y } : n; }) });
    const taken = (kind: "agent" | "workflow", name: string) => this.history(kind, slugify(name)).length > 0 || this.list(kind).some(x => slugify(x.body.name) === slugify(name));
    if (taken("agent", DESIGN_AGENT.name) || taken("workflow", DESIGN_WORKFLOW.name)) return;
    const team = new Set(this.list("agent").map(a => a.id));
    this.save("agent", null, 0, DESIGN_AGENT);
    if (validateWorkflow(DESIGN_WORKFLOW, new Set([...team, slugify(DESIGN_AGENT.name)])).length) return;
    this.save("workflow", null, 0, DESIGN_WORKFLOW);
  }
  /** First start only: a working team and workflow, so the first project can run. */
  seed(): void {
    transaction(this.db, () => {
      if (this.list("workflow").length) { this.renameSteps(); this.explainDefaults(); this.addSkills(); this.addDesign(); return; }
      for (const skill of FACTORY_SKILLS) this.save("skill", null, 0, skill);
      for (const agent of FACTORY_AGENTS) this.save("agent", null, 0, agent);
      this.save("workflow", null, 0, DEFAULT_WORKFLOW);
      this.addDesign();
    });
  }
}
