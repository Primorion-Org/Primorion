/** Declarative workflow graph: types, validation and the default definition. */
export type NodeKind = "agent" | "gate" | "retry" | "review" | "approval" | "pause" | "finish";
export type EdgeCondition = "success" | "failure" | "human";
export type WorkflowNode = Readonly<{
  id: string; name: string; kind: NodeKind; description: string;
  agentId: string | null; timeoutS: number; retries: number; x: number; y: number;
  /** Switched off by the operator: the run goes around it. */
  off?: boolean;
  /** Skills that the agent follows only here, besides its own. */
  skills?: readonly string[];
}>;
export type WorkflowEdge = Readonly<{ from: string; to: string; on: EdgeCondition }>;
/** How the person arranged one line of the drawing: the side it leaves by and arrives by (`r`ight, `b`ottom, `l`eft, `t`op), where each stretch passes,
 * and where the label is along it (0 to 1000). `to`: the step that the line reached when it was arranged. It says nothing about the work, as `x` and `y` of a step. */
export type WorkflowRoute = Readonly<{ from: string; on: EdgeCondition; to: string; out?: "r" | "b" | "l" | "t"; in?: "r" | "b" | "l" | "t"; bends?: readonly number[]; tag?: number }>;
export type Workflow = Readonly<{
  name: string; description: string; start: string;
  nodes: readonly WorkflowNode[]; edges: readonly WorkflowEdge[];
  /** Only of the drawing. Absent when the person arranged no line. */
  routes?: readonly WorkflowRoute[];
}>;
/** What the button beside a problem does to the drawing. The others need a choice that only the person can make. */
/** `finish` and `review` are offered by the board itself: the end of the way, and another AI before the person approves. */
export type WorkflowFix = Readonly<{ label: string; kind: "pause" | "limit" | "finish" | "review"; from: string; on: EdgeCondition }>;
/** What happened, with the names that are on the board, and what to do about it. */
export type WorkflowProblem = Readonly<{ nodeId: string | null; message: string; todo?: string; fix?: WorkflowFix }>;

export const NODE_KINDS: readonly NodeKind[] = ["agent", "gate", "retry", "review", "approval", "pause", "finish"];
const NEEDS_AGENT = new Set<NodeKind>(["agent", "gate", "review"]);
const REQUIRED_EDGES: Readonly<Record<NodeKind, readonly EdgeCondition[]>> = {
  agent: ["success"], gate: ["success", "failure"], retry: ["success", "failure"],
  review: ["success", "failure"], approval: ["success", "failure"], pause: [], finish: [],
};

export function nextNode(workflow: Workflow, from: string, on: EdgeCondition): string | null {
  return workflow.edges.find(e => e.from === from && e.on === on)?.to ?? null;
}

/** The approval of the result: after it nobody works, checks or decides any more. */
export function isFinalApproval(workflow: Workflow, id: string | null): boolean {
  const kind = (at: string | null) => workflow.nodes.find(n => n.id === at)?.kind;
  if (kind(id) !== "approval") return false;
  for (let at = nextNode(workflow, id!, "success"), steps = 0; at && steps <= workflow.nodes.length; at = nextNode(workflow, at, "success"), steps++) {
    if (kind(at) === "finish") return true;
    if (["agent", "gate", "review", "approval"].includes(kind(at)!)) return false;
  }
  return false;
}

function reach(workflow: Workflow, from: string, without: (node: WorkflowNode) => boolean = () => false): Set<string> {
  const byId = new Map(workflow.nodes.map(n => [n.id, n]));
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length) {
    const id = queue.pop()!;
    const node = byId.get(id);
    if (!node || seen.has(id) || without(node)) continue;
    seen.add(id);
    for (const edge of workflow.edges) if (edge.from === id) queue.push(edge.to);
  }
  return seen;
}

/** Every step that can still happen after one. */
export const reachable = (workflow: Workflow, from: string): Set<string> => { const next = workflow.edges.filter(e => e.from === from).flatMap(e => [...reach(workflow, e.to)]); return new Set(next); };

/** Whether what is written at a step can reach an end without going through this kind of step again. */
export function around(workflow: Workflow, from: string, kind: NodeKind): boolean {
  const after = new Set(workflow.edges.filter(e => e.from === from).flatMap(e => [...reach(workflow, e.to, n => n.kind === kind)]));
  return workflow.nodes.some(n => n.kind === "finish" && after.has(n.id));
}

/** A flow without tests writes documents, and never code. */
export const documentsOnly = (workflow: Workflow) => !workflow.nodes.some(n => n.kind === "gate");
const EXIT: Readonly<Record<EdgeCondition, string>> = { success: "Passou", failure: "Não passou", human: "Precisa de você" };

/** Structural and safety rules. A definition with any problem cannot be published or executed. */
export function validateWorkflow(workflow: Workflow, agentIds: ReadonlySet<string>): WorkflowProblem[] {
  const problems: WorkflowProblem[] = [];
  const add = (nodeId: string | null, message: string, todo: string, fix?: WorkflowFix) => { problems.push({ nodeId, message, todo, ...(fix ? { fix } : {}) }); };
  const byId = new Map(workflow.nodes.map(n => [n.id, n])), called = (id: string) => { const name = byId.get(id)?.name ?? id; return `“${name === "Retry" ? "Tentar de novo" : name}”`; }, way = (ids: readonly string[]) => ids.filter(id => byId.get(id)?.kind !== "retry").map(called).join(" → ");
  const kindName = (kind: NodeKind, usual: string) => { const n = workflow.nodes.find(x => x.kind === kind); return n ? called(n.id) : `“${usual}”`; };
  if (byId.size !== workflow.nodes.length) add(null, "Duas etapas têm o mesmo identificador.", "Remova uma delas e coloque de novo.");
  if (!workflow.nodes.length) { add(null, "O board está vazio.", "Coloque a primeira etapa."); return problems; }
  if (!byId.has(workflow.start)) { add(null, "O fluxo não diz qual é a primeira etapa.", "Abra uma etapa e clique em “Começar por aqui”."); return problems; }
  const used = new Set<string>();
  for (const edge of workflow.edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) add(null, `Uma linha aponta para uma etapa que não existe (${edge.from} → ${edge.to}).`, "Tire a linha e ligue de novo.");
    const key = `${edge.from} ${edge.on}`;
    if (used.has(key)) add(edge.from, `${called(edge.from)} tem duas linhas “${EXIT[edge.on]}”.`, "Deixe só uma.");
    used.add(key);
  }
  for (const node of workflow.nodes) {
    for (const on of REQUIRED_EDGES[node.kind]) if (!used.has(`${node.id} ${on}`)) {
      if (node.kind === "retry" && on === "failure") add(node.id, "Falta dizer o que acontece quando as tentativas acabam.", "Escolha “Pausar”, que guarda o motivo e espera você.", { label: "Pausar e chamar você", kind: "pause", from: node.id, on });
      else if (on === "success") add(node.id, `${called(node.id)} não diz para onde ir quando passa.`, "Puxe uma bolinha dela até a próxima etapa.");
      else add(node.id, `${called(node.id)} não diz para onde ir quando não passa.`, "Puxe uma linha até a etapa que corrige, ou ligue em “Pausar”, para esperar você.", { label: "Ligar em Pausar", kind: "pause", from: node.id, on });
    }
    if (node.kind !== "review" && used.has(`${node.id} human`)) add(node.id, `${called(node.id)} tem uma linha “Precisa de você”, que só uma revisão pode ter.`, "Tire essa linha.");
    if ((node.kind === "pause" || node.kind === "finish") && workflow.edges.some(e => e.from === node.id)) {
      add(node.id, `${called(node.id)} é o fim do caminho e tem uma linha saindo.`, "Tire a linha que sai dela.");
    }
    if (node.off && !canSwitchOff(node)) add(node.id, `${called(node.id)} não pode ser desligada.`, "Ligue de novo.");
    if (NEEDS_AGENT.has(node.kind) && (!node.agentId || !agentIds.has(node.agentId))) add(node.id, `${called(node.id)} está sem agente.`, "Abra a etapa e escolha quem faz.");
    if (node.kind === "retry" && (node.retries < 1 || node.retries > 5)) add(node.id, `O limite de ${called(node.id)} deve ficar entre 1 e 5.`, "Abra a etapa e mude o número.");
  }
  if (problems.length) return problems;

  const reachable = reach(workflow, workflow.start);
  const finishes = workflow.nodes.filter(n => n.kind === "finish").map(n => n.id);
  if (!finishes.some(id => reachable.has(id))) add(null, "Nenhum caminho chega ao fim.", "Ligue a última etapa em “Concluir”.");
  /** The shortest way to an end without going through this kind of step. */
  const without = (kind: NodeKind): readonly string[] | null => {
    const from = new Map<string, string>(), queue = byId.get(workflow.start)!.kind === kind ? [] : [workflow.start], seen = new Set(queue);
    for (let id = queue.shift(); id; id = queue.shift()) {
      if (finishes.includes(id)) { const path = [id]; for (let at = from.get(id); at; at = from.get(at)) path.unshift(at); return path; }
      for (const e of workflow.edges) if (e.from === id && !seen.has(e.to) && byId.get(e.to)!.kind !== kind) { seen.add(e.to); from.set(e.to, id); queue.push(e.to); }
    }
    return null;
  };
  // Without any test the flow is one of documents, and that is said to who uses it. With tests, no way may go around them.
  const untested = documentsOnly(workflow) ? null : without("gate"), unseen = without("review");
  if (untested) add(untested.at(-2) ?? null, `Dá para chegar ao fim sem passar pelos testes: ${way(untested)}.`, `Faça esse caminho passar por ${kindName("gate", "Testes")}. Se o fluxo é só para planejar ou documentar, remova os testes.`);
  if (unseen) add(unseen.at(-2) ?? null, `Dá para chegar ao fim sem outra IA conferir: ${way(unseen)}.`, `Faça esse caminho passar por ${kindName("review", "Revisão")}. Quem revisa precisa ser outro agente.`);
  // Going back is only allowed with a limit, or when the person is the one who sends it back.
  const bounded = (id: string) => ["retry", "approval"].includes(byId.get(id)!.kind), state = new Map<string, "open" | "done">(), told = new Set<string>();
  const look = (id: string, path: readonly string[]): void => {
    if (bounded(id) || state.get(id) === "done") return;
    state.set(id, "open");
    for (const e of workflow.edges) if (e.from === id) {
      if (state.get(e.to) !== "open") { look(e.to, [...path, e.to]); continue; }
      const loop = [...path.slice(path.indexOf(e.to)), e.to], back = loop.map((from, i) => workflow.edges.find(x => x.from === from && x.to === loop[i + 1] && x.on === "failure")).find(Boolean) ?? e, key = `${back.from} ${back.on}`;
      if (told.has(key)) continue; told.add(key);
      add(back.from, `A linha “${EXIT[back.on]}” de ${called(back.from)} volta para ${called(back.to)} sem limite: ${way(loop)}. As IAs poderiam ficar repetindo e gastando sem parar.`, "Coloque um limite nessa linha. Ele conta as vezes e para.", { label: "Colocar o limite", kind: "limit", from: back.from, on: back.on });
    }
    state.set(id, "done");
  };
  for (const node of workflow.nodes) look(node.id, [node.id]);
  // The end of the attempts cannot begin them again.
  for (const node of workflow.nodes) if (node.kind === "retry") {
    const after = nextNode(workflow, node.id, "failure");
    if (after && reach(workflow, after, n => n.kind === "approval").has(node.id)) add(node.id, `Quando as tentativas acabam, o trabalho vai para ${called(after)} e tudo começa de novo.`, "Escolha “Pausar”, que guarda o motivo e espera você.", { label: "Pausar e chamar você", kind: "pause", from: node.id, on: "failure" });
  }
  for (const node of workflow.nodes) if (!reachable.has(node.id)) add(node.id, `${called(node.id)} está solta: nenhuma linha chega até ela.`, "Puxe uma linha até ela ou remova do quadro.");
  if (!activeWorkflow(workflow).nodes.some(n => n.kind === "agent")) add(null, "Nenhum agente está ligado neste fluxo.", "Ligue ou coloque ao menos um.");
  const authors = new Set(workflow.nodes.filter(n => n.kind === "agent").map(n => n.agentId));
  for (const node of workflow.nodes) if (node.kind === "review" && authors.has(node.agentId)) {
    add(node.id, `${called(node.id)} usa o mesmo agente que faz ${called(workflow.nodes.find(n => n.kind === "agent" && n.agentId === node.agentId)!.id)}. Ninguém confere o próprio trabalho.`, "Escolha outro agente em uma das duas.");
  }
  return problems;
}

const node = (id: string, name: string, kind: NodeKind, description: string, agentId: string | null, x: number, y: number, retries = 0): WorkflowNode =>
  ({ id, name, kind, description, agentId, timeoutS: 1800, retries, x, y });

/** Steps the operator may switch off, and the exit a run takes instead. */
export const canSwitchOff = (node: WorkflowNode) => !["pause", "finish"].includes(node.kind);
function detour(workflow: Workflow, id: string): string {
  const seen = new Set<string>();
  for (let current = id; ; ) {
    const node = workflow.nodes.find(n => n.id === current);
    if (!node?.off || seen.has(current)) return current;
    seen.add(current);
    // Without retry, a failure goes straight to its pause. Without review, a person still decides when the flow has that exit.
    const next = node.kind === "retry" ? nextNode(workflow, current, "failure") : (node.kind === "review" ? nextNode(workflow, current, "human") : null) ?? nextNode(workflow, current, "success");
    if (!next) return current;
    current = next;
  }
}
/** The graph a run follows: switched-off steps removed, and whatever became unreachable with them. */
export function activeWorkflow(workflow: Workflow): Workflow {
  if (!workflow.nodes.some(n => n.off)) return workflow;
  const start = detour(workflow, workflow.start);
  const edges = workflow.edges.filter(e => !workflow.nodes.find(n => n.id === e.from)?.off).map(e => ({ ...e, to: detour(workflow, e.to) }));
  const active = { ...workflow, start, edges };
  const kept = reach(active, start);
  return { ...active, nodes: workflow.nodes.filter(n => kept.has(n.id)), edges: edges.filter(e => kept.has(e.from)) };
}

/** Where a flow made from nothing begins. It is a draft until the first step is there. */
export const EMPTY_WORKFLOW: Workflow = { name: "Novo fluxo", description: "", start: "", nodes: [], edges: [] };
export const DESIGN_WORKFLOW: Workflow = {
  name: "Implementação com design",
  description: "Planejar, desenhar as telas no FigCraft, aprovar o design, implementar, testar, revisar e aprovar.",
  start: "plano",
  nodes: [
    node("plano", "Planejamento", "agent", "Contexto + tarefa", "planejamento", 20, 20),
    node("design", "Design", "agent", "Telas no FigCraft", "design", 270, 20),
    node("aprovar-design", "Aprovar o design", "approval", "Você confere as telas", null, 520, 20),
    node("implementar", "Implementar", "agent", "Engenharia · corrigir", "engenharia", 810, 20),
    node("testes", "Testes", "gate", "Validação automática", "qualidade", 1070, 20),
    node("retry", "Tentar de novo", "retry", "Até 2 tentativas", null, 810, 220, 2),
    node("revisao", "Revisão independente", "review", "Revisor · evidências", "revisao", 1070, 220),
    node("pausar", "Pausar", "pause", "Checkpoint + motivo", null, 520, 420),
    node("concluir", "Concluir", "finish", "Salvar evidências", null, 810, 420),
    node("aprovacao", "Sua aprovação", "approval", "Gate quando exigido", null, 1070, 420),
  ],
  edges: [
    { from: "plano", to: "design", on: "success" },
    { from: "design", to: "aprovar-design", on: "success" },
    { from: "aprovar-design", to: "implementar", on: "success" },
    { from: "aprovar-design", to: "pausar", on: "failure" },
    { from: "implementar", to: "testes", on: "success" },
    { from: "testes", to: "revisao", on: "success" },
    { from: "testes", to: "retry", on: "failure" },
    { from: "retry", to: "implementar", on: "success" },
    { from: "retry", to: "pausar", on: "failure" },
    { from: "revisao", to: "concluir", on: "success" },
    { from: "revisao", to: "aprovacao", on: "human" },
    { from: "revisao", to: "pausar", on: "failure" },
    { from: "aprovacao", to: "concluir", on: "success" },
    { from: "aprovacao", to: "pausar", on: "failure" },
  ],
};
export const DEFAULT_WORKFLOW: Workflow = {
  name: "Implementação",
  description: "Planejar, implementar, testar, corrigir com limite, revisar e aprovar.",
  start: "plano",
  nodes: [
    node("plano", "Planejamento", "agent", "Contexto + tarefa", "planejamento", 20, 20),
    node("implementar", "Implementar", "agent", "Engenharia · corrigir", "engenharia", 260, 20),
    node("testes", "Testes", "gate", "Validação automática", "qualidade", 500, 20),
    node("retry", "Tentar de novo", "retry", "Até 2 tentativas", null, 260, 220, 2),
    node("revisao", "Revisão independente", "review", "Revisor · evidências", "revisao", 500, 220),
    node("pausar", "Pausar", "pause", "Checkpoint + motivo", null, 20, 405),
    node("concluir", "Concluir", "finish", "Salvar evidências", null, 260, 405),
    node("aprovacao", "Sua aprovação", "approval", "Gate quando exigido", null, 500, 405),
  ],
  edges: [
    { from: "plano", to: "implementar", on: "success" },
    { from: "implementar", to: "testes", on: "success" },
    { from: "testes", to: "revisao", on: "success" },
    { from: "testes", to: "retry", on: "failure" },
    { from: "retry", to: "implementar", on: "success" },
    { from: "retry", to: "pausar", on: "failure" },
    { from: "revisao", to: "concluir", on: "success" },
    { from: "revisao", to: "aprovacao", on: "human" },
    { from: "revisao", to: "pausar", on: "failure" },
    { from: "aprovacao", to: "concluir", on: "success" },
    { from: "aprovacao", to: "pausar", on: "failure" },
  ],
};
