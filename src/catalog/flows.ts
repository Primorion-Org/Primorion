/** Ready flows of the Loja. Each one keeps the rules of every flow: tests where there is code, a review by another agent, a limit of attempts and the approval of the person. */
import type { Workflow, WorkflowEdge, WorkflowNode } from "../workflows/definition.ts";

type Step = readonly [id: string, name: string, agent: string, description: string];
/** Before: who prepares and writes. After: who reviews, one after the other. The places come from the order. */
function flow(name: string, description: string, before: readonly Step[], reviews: readonly Step[], attempts = 2): Workflow {
  const node = (id: string, name: string, kind: WorkflowNode["kind"], description: string, agentId: string | null, x: number, y: number, retries = 0): WorkflowNode => ({ id, name, kind, description, agentId, timeoutS: 1800, retries, x, y });
  const wide = 250, last = before.at(-1)!, after = before.length * wide + 20, edges: WorkflowEdge[] = [];
  const to = (from: string, target: string, on: WorkflowEdge["on"]) => { edges.push({ from, to: target, on }); };
  before.forEach(([id], i) => to(id, before[i + 1]?.[0] ?? "testes", "success"));
  to("testes", reviews[0]![0], "success"); to("testes", "retry", "failure"); to("retry", last[0], "success"); to("retry", "pausar", "failure");
  reviews.forEach(([id], i) => { const next = reviews[i + 1]?.[0]; to(id, next ?? "concluir", "success"); to(id, next ?? "aprovacao", "human"); to(id, "pausar", "failure"); });
  to("aprovacao", "concluir", "success"); to("aprovacao", "pausar", "failure");
  return {
    name, description, start: before[0]![0], edges,
    nodes: [
      ...before.map(([id, title, agent, text], i) => node(id, title, "agent", text, agent, 20 + i * wide, 20)), node("testes", "Testes", "gate", "Validação automática", "qualidade", after, 20),
      node("retry", "Tentar de novo", "retry", `Até ${attempts} tentativas`, null, after - wide, 220, attempts), ...reviews.map(([id, title, agent, text], i) => node(id, title, "review", text, agent, after + i * wide, 220)),
      node("pausar", "Pausar", "pause", "Checkpoint + motivo", null, Math.max(20, after - wide * 2), 420), node("concluir", "Concluir", "finish", "Salvar evidências", null, Math.max(270, after - wide), 420), node("aprovacao", "Sua aprovação", "approval", "Você decide", null, Math.max(520, after), 420),
    ],
  };
}
/** Nothing is programmed: the work ends in documents, so there is nothing to test. Who reviews can send it back, with a limit. */
const PLANNING: Workflow = {
  name: "Só planejamento", description: "Planeja, escreve os documentos, outra IA confere e você aprova. Nenhum código é escrito.", start: "plano",
  nodes: ([["plano", "Planejamento", "agent", "Entende o pedido e o projeto", "planejamento", 20, 20], ["escrever", "Escrever os documentos", "agent", "Requisitos, decisões e passos", "escritor-de-documentos", 290, 20], ["revisao", "Revisão independente", "review", "Outra IA confere", "revisao", 560, 20], ["aprovacao", "Sua aprovação", "approval", "Você decide", null, 830, 20],
    ["retry", "Tentar de novo", "retry", "Até 2 tentativas", null, 560, 220, 2], ["pausar", "Pausar", "pause", "Guarda o motivo", null, 830, 220], ["concluir", "Concluir", "finish", "Fim do caminho", null, 1100, 20]] as const)
    .map(([id, name, kind, description, agentId, x, y, retries]) => ({ id, name, kind, description, agentId, timeoutS: 1800, retries: retries ?? 0, x, y })),
  edges: ([["plano", "escrever", "success"], ["escrever", "revisao", "success"], ["revisao", "concluir", "success"], ["revisao", "aprovacao", "human"], ["revisao", "retry", "failure"], ["retry", "escrever", "success"], ["retry", "pausar", "failure"], ["aprovacao", "concluir", "success"], ["aprovacao", "pausar", "failure"]] as const).map(([from, to, on]) => ({ from, to, on })),
};
const REVIEW: Step = ["revisao", "Revisão independente", "revisao", "Outra IA confere"];
export const FLOWS = {
  "so-planejamento": PLANNING,
  "ajuste-rapido": flow("Ajuste rápido", "Para mudança pequena: programar, testar, revisar e aprovar, sem a etapa de plano.", [["implementar", "Implementar", "engenharia", "Mudança pequena"]], [REVIEW]),
  "corrigir-um-erro": flow("Corrigir um erro", "Primeiro acha a causa, depois corrige. Tenta até quatro vezes antes de parar.", [["causa", "Achar a causa", "planejamento", "Reproduzir e explicar"], ["corrigir", "Corrigir", "engenharia", "Só o necessário"]], [REVIEW], 4),
  "com-seguranca": flow("Com revisão de segurança", "O fluxo completo e, no fim, um agente que procura por onde alguém entraria sem permissão.", [["plano", "Planejamento", "planejamento", "Contexto + tarefa"], ["implementar", "Implementar", "engenharia", "Engenharia · corrigir"]], [REVIEW, ["seguranca", "Revisão de segurança", "seguranca", "Procura brechas"]]),
  "mexer-no-banco": flow("Mexer no banco de dados", "Para tabela, migração ou consulta nova: passa por quem cuida do banco antes de chegar a você.", [["plano", "Planejamento", "planejamento", "Contexto + tarefa"], ["implementar", "Implementar", "engenharia", "Engenharia · corrigir"]], [REVIEW, ["banco", "Revisão do banco", "cuidado-com-o-banco", "Dados, volta e índices"]]),
  "antes-de-publicar": flow("Antes de publicar", "A última volta antes de colocar no ar: segurança, funcionamento e dados pessoais.", [["implementar", "Implementar", "engenharia", "Últimos ajustes"]], [["seguranca", "Revisão de segurança", "seguranca", "Procura brechas"], ["publicar", "Pronto para publicar", "pronto-para-publicar", "Funcionamento e leis"]]),
  "capricho-nas-telas": flow("Capricho nas telas", "Para mudança de tela: outra IA revisa, e depois o acabamento e os textos passam por quem só cuida disso, antes de chegar a você.", [["plano", "Planejamento", "planejamento", "Contexto + tarefa"], ["implementar", "Implementar", "engenharia", "Engenharia · corrigir"]], [REVIEW, ["acabamento", "Acabamento", "acabamento", "Alinhamento e padrão"], ["texto", "Texto e clareza", "texto-e-clareza", "Escrita e avisos"]]),
} as const;
