/** What the Primorion puts in place on the first start. Also how a screen knows whether someone changed one of them. */
import type { ProviderName } from "./ais.ts";
import type { Agent, Policy, Skill } from "./registry.ts";
import { DESIGN_AGENT, SKILL_MODELS } from "./templates.ts";
import { DEFAULT_WORKFLOW, DESIGN_WORKFLOW, type Workflow } from "../workflows/definition.ts";
import { slugify } from "./parts.ts";

export const REGRESSION = "Depois de corrigir um erro, testa de novo o que já funcionava, para garantir que nada quebrou.";
export const SCOPE = "Faz o agente ler as regras do projeto e mexer só nos arquivos da tarefa.";
export const SCOPE_TITLE = "Mexer só no combinado";
export const FACTORY_SKILLS: readonly Skill[] = [
  {
    name: "test-regression", description: REGRESSION,
    files: [{ path: "SKILL.md", content: `---\nname: test-regression\ndescription: ${REGRESSION}\n---\n\n# Testes de regressão\n\n## Quando usar\nApós corrigir uma falha ou alterar uma skill.\n\n## Instruções\n1. Reproduza a falha.\n2. Isole o teste afetado.\n3. Registre o resultado.\n4. Revise as permissões.\n\nNunca ignore um teste sem justificativa.\n` }],
  },
  {
    name: "engineering-local", description: SCOPE,
    files: [{ path: "SKILL.md", content: `---\nname: engineering-local\ndescription: ${SCOPE}\n---\n\n# ${SCOPE_TITLE}\n\n## Instruções\n1. Leia AGENTS.md e README.md do projeto.\n2. Altere somente arquivos do escopo aprovado.\n3. Registre testes e pendências.\n` }],
  },
  ...SKILL_MODELS,
];
const agent = (name: string, role: string, providers: readonly ProviderName[], skills: readonly string[], write: Policy, instructions: string): Agent => ({
  name, role, instructions, skills, mcps: [], bindings: providers.map(provider => ({ provider, model: "" })),
  permissions: { read: "allow", write, network: "approval" },
});
export const FACTORY_AGENTS: readonly Agent[] = [
  agent("Planejamento", "Planejamento", ["claude-code", "codex"], [], "deny", "Divida a tarefa em etapas, riscos e critérios de aceite. Não altere arquivos."),
  agent("Engenharia", "Engenharia", ["codex", "claude-code"], ["engineering-local", "animacao-de-interface"], "allow", "Implemente a tarefa aprovada. Consulte AGENTS.md e README.md; preserve arquivos fora do escopo e registre testes e checkpoints."),
  agent("Qualidade", "Qualidade", ["codex", "claude-code"], ["test-regression"], "deny", "Rode as validações definidas pelo projeto e registre os totais reais."),
  agent("Revisão", "Revisão", ["claude-code", "codex"], [], "deny", "Revise o diff contra os critérios de aceite. Você não pode alterar o código que revisa."),
];
/** By kind and identifier, as in "agent/engenharia". */
export const FACTORY: ReadonlyMap<string, Agent | Skill | Workflow> = new Map<string, Agent | Skill | Workflow>([
  ...FACTORY_SKILLS.map(s => [`skill/${slugify(s.name)}`, s] as const), ...[...FACTORY_AGENTS, DESIGN_AGENT].map(a => [`agent/${slugify(a.name)}`, a] as const),
  ...[DEFAULT_WORKFLOW, DESIGN_WORKFLOW].map(w => [`workflow/${slugify(w.name)}`, w] as const),
]);
