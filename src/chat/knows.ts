/**
 * What the Primorion already knows, answered at once and without any AI: how the requests are, what stopped,
 * what waits for the person, an account that left and what is known of the limits.
 * It only answers alone when what the person wants is clear. In doubt the AI answers, and this is shown while it thinks.
 * Nothing here is guessed: each line comes from what is kept in this computer.
 */
export type Waits = "start" | "resume" | "questions" | "design" | "checks" | "result" | "apply" | "attention";
export type KnownRun = Readonly<{ id: string; title: string; projectId: string; project: string; waits: Waits | null; stopped: string | null; reason: string | null; working: boolean; done: boolean; step: string | null }>;
export type KnownAi = Readonly<{ id: string; name: string; ready: boolean; reason: string; /** Since when its account is missing. */ out: number | null; /** Only of the ones by key: how the quota of today is. */ quota?: "ok" | "perto" | "acabou" }>;
export type Facts = Readonly<{ runs: readonly KnownRun[]; ais: readonly KnownAi[]; paused: boolean }>;
export type Link = Readonly<{ path: string; label: string }>;
/** `sure`: it is what the person asked, and no AI is needed. */
export type Quick = Readonly<{ kind: Kind; text: string; links: readonly Link[]; sure: boolean }>;
type Kind = "problema" | "situacao" | "espera" | "conta" | "limite";

const flat = (t: string) => ` ${t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** In the order of who wins when two fit. */
const ASKS: readonly (readonly [Kind, RegExp])[] = [
  ["conta", / (?:(?:minha|a|sua|as|minhas) contas?|conta (?:do|da|de) \p{L}+|logad[oa]|conectad[oa]s?|desconect\w+) /u],
  ["limite", / (?:limites?|cotas?|quota|franquia|quanto (?:ja )?(?:usei|gastei|gastou|resta|sobra|sobrou|falta)|tokens? (?:usei|gastei|gastos?|usados?)) /],
  ["problema", / (?:problemas?|erros?|falh\w+|alertas?|avisos?|quebr\w+|travou|travad[oa]s?|deu errado|deu ruim|parou|parad[oa]s?|o que (?:houve|aconteceu|rolou)) /],
  ["espera", / (?:(?:o que|algo|alguma coisa|tem coisa) (?:\p{L}+ ){0,4}(?:esperando|espera|falta|pendente|pendentes|aprovar|responder)|esperando (?:por )?(?:mim|eu)|precisa(?:m)? de mim|pendencias?|(?:o que|que) (?:eu )?(?:tenho|preciso|devo) (?:que |de )?fazer agora|minha vez|(?:tenho|tem|ha) (?:algo|alguma coisa) (?:para|pra) (?:eu )?(?:aprovar|responder|fazer)) /u],
  ["situacao", / (?:situacao|status|andamento|em que pe|como (?:esta|estao|anda|andam|vai|vao|ficou|ficaram) (?:\p{L}+ ){0,3}(?:pedidos?|projetos?|trabalhos?|ias?|agentes?|tarefas?|coisas|tudo|r \d+)|(?:ja )?(?:terminou|terminaram|acabou|acabaram|ficou pronto|esta pronto|estao prontos)|o que (?:esta|estao|ta|tao) (?:acontecendo|fazendo|rolando)|o que as ias (?:\p{L}+ ){0,2}fazendo|como estamos|resumo (?:do|dos|de) (?:pedidos?|projetos?|dia|hoje)) /u],
];
/** The person wants something made, or asks of what is inside the files: the AI is who answers. */
const MORE = / (?:cri[ae]\w*|fac[ao]|fazer|mud[ae]\w*|corrij\w+|corrigir|arrum\w+|consert\w+|implement\w+|adicion\w+|escrev\w+|refa[cz]\w*|explic\w+|ensin\w+|por que|porque|como (?:eu )?(?:faco|resolvo|resolver|corrijo|corrigir|arrumo|arrumar|evito|evitar|funciona)|arquivos?|codigo|funcao|linha|teste|commit|branch|pasta) /;
/** A question of what is going on: it is short, and asks. */
const asks = (text: string, plain: string) => /\?/.test(text) || / (?:qual|quais|que|como|quanto|quantos|tem|ha|houve|aconteceu|existe|algum|alguma|cade|onde|ja|me (?:diga|fala|mostra|conta)|mostr[ae]|list[ae]|ver|veja|quero (?:ver|saber)|status|situacao|andamento) /.test(plain);

const WAIT: Readonly<Record<Waits, string>> = { start: "ainda não começou", resume: "parado, esperando você continuar", questions: "tem uma pergunta para você responder", design: "espera você aprovar o design", checks: "espera você autorizar os testes", result: "espera você aprovar o resultado", apply: "pronto, falta trazer o resultado para o projeto", attention: "parou com um problema" };
const CALM: Readonly<Record<string, string>> = { interrompida: "você interrompeu", negada: "você negou", limite: "chegou ao limite que você definiu", incerta: "falta conferir o que aconteceu" };
const hour = (at: number) => new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const one = (t: string, size = 90) => { const s = t.replace(/\s+/g, " ").trim(); return s.length > size ? `${s.slice(0, size - 1).trimEnd()}…` : s; };
const many = (n: number, single: string, plural: string) => `${n} ${n === 1 ? single : plural}`;
/** It broke by itself: neither the person stopped it nor a limit that they set. */
export const broke = (r: KnownRun) => r.waits === "attention" && !Object.hasOwn(CALM, r.stopped ?? "");
const line = (r: KnownRun, where: boolean) => `- **${r.id}, “${one(r.title, 70)}”**${where ? `, no projeto ${one(r.project, 40)}` : ""}: ${r.waits === "attention" ? CALM[r.stopped ?? ""] ?? (r.reason ? one(r.reason, 220).replace(/\.$/, "") : "parou com um problema") : r.working ? `em andamento${r.step ? `, na etapa ${r.step}` : ""}` : r.waits ? WAIT[r.waits] : "sem nada pendente"}.`;
const opens = (runs: readonly KnownRun[]): Link[] => runs.slice(0, 3).map(r => ({ path: `execucoes/${r.id}`, label: `Abrir o pedido ${r.id}` }));
const AIS_SCREEN: Link = { path: "configuracoes/ias", label: "Abrir Configurações, IAs" };

/** What kind of thing was asked, or null when it is not about what the Primorion knows. */
export function kindOf(said: string): Kind | null {
  const plain = flat(said);
  return ASKS.find(([, way]) => way.test(plain))?.[0] ?? null;
}
/**
 * The answer made here, or null when the message is about something else.
 * `at`: the project of the conversation, when the person chose one.
 */
export function quickAnswer(said: string, facts: Facts, at: Readonly<{ projectId: string | null }> = { projectId: null }): Quick | null {
  const plain = flat(said), kind = kindOf(said);
  // Something to make is never a question of how things are.
  if (!kind || said.length > 400 || !asks(said, plain) || /^ (?:cri[ae]\w*|fac[ao]|faz\w*|mud[ae]\w*|implement\w+|adicion\w+|quero (?!ver|saber)|preciso (?!ver|saber)|gostaria) /.test(plain)) return null;
  // Clear: short, one question, about now, and nothing asked beyond it.
  const sure = said.length <= 160 && !MORE.test(plain) && (said.match(/\?/g)?.length ?? 0) <= 2 && !/\n\s*\S/.test(said.trim());
  const named = [...plain.matchAll(/ r (\d+)/g)].map(m => `R-${m[1]!.padStart(3, "0")}`), mine = at.projectId ? facts.runs.filter(r => r.projectId === at.projectId) : facts.runs;
  const runs = named.length ? facts.runs.filter(r => named.includes(r.id)) : mine, where = !at.projectId || named.length > 0, others = named.length || !at.projectId ? [] : facts.runs.filter(r => r.projectId !== at.projectId);
  if (named.length && !runs.length) return null;
  const broken = runs.filter(broke), waiting = runs.filter(r => r.waits && !broke(r) && r.waits !== "start"), working = runs.filter(r => r.working), out = facts.ais.filter(a => a.out !== null);
  const elsewhere = (list: readonly KnownRun[], what: (n: number) => string) => list.length ? [`Nos outros projetos: ${what(list.length)}.`] : [];
  const accounts = out.map(a => `A conta do ${a.name} não está conectada neste computador desde ${hour(a.out!)}. Entre nela de novo em Configurações, IAs.`);
  const paused = facts.paused ? ["Tudo está parado: você clicou em “Parar os agentes”. Clique em “Voltar a trabalhar” no topo da tela."] : [];
  const lines: string[] = [], links: Link[] = [];
  if (kind === "problema") {
    const cause = broken.some(r => /conta/i.test(r.reason ?? "")) || out.length > 0;
    if (broken.length) lines.push(`Sim. ${broken.length === 1 ? "Um pedido parou" : `${broken.length} pedidos pararam`} com problema:`, broken.slice(0, 6).map(r => line(r, where)).join("\n"));
    else lines.push(out.length || facts.paused ? "Nenhum pedido parou com erro, mas há algo para ver:" : `Não. Nenhum pedido ${at.projectId && !named.length ? "deste projeto " : ""}parou com erro agora.`);
    // Said once: the request that stopped already tells that it was the account.
    lines.push(...(broken.some(r => /conta/i.test(r.reason ?? "")) ? [] : accounts), ...paused);
    if (broken.length && cause) lines.push("O que resolve: entrar de novo na conta, em Configurações, IAs. Depois abra o pedido e clique em “Tentar de novo”.");
    else if (broken.length) lines.push("Abra o pedido para ver o que houve e tentar de novo.");
    if (!broken.length && waiting.length) lines.push(`${many(waiting.length, "pedido espera", "pedidos esperam")} você, sem erro:`, waiting.slice(0, 4).map(r => line(r, where)).join("\n"));
    lines.push(...elsewhere(others.filter(broke), n => many(n, "pedido parado com problema", "pedidos parados com problema")));
    links.push(...opens(broken.length ? broken : waiting), ...(cause ? [AIS_SCREEN] : []));
  } else if (kind === "espera") {
    const all = [...broken, ...waiting, ...runs.filter(r => r.waits === "start")];
    if (all.length) lines.push(`${many(all.length, "pedido espera", "pedidos esperam")} você:`, all.slice(0, 8).map(r => line(r, where)).join("\n"));
    else lines.push(`Nada espera você agora${at.projectId ? " neste projeto" : ""}.${working.length ? ` ${many(working.length, "pedido está", "pedidos estão")} em andamento.` : ""}`);
    lines.push(...accounts, ...paused, ...elsewhere(others.filter(r => r.waits), n => many(n, "pedido esperando você", "pedidos esperando você")));
    links.push(...opens(all), ...(out.length ? [AIS_SCREEN] : []));
  } else if (kind === "situacao") {
    const done = runs.filter(r => r.done).length, rest = runs.filter(r => !r.done && !r.working && !r.waits);
    if (!runs.length) lines.push(`Ainda não há nenhum pedido${at.projectId ? " neste projeto" : ""}.`);
    else {
      if (working.length) lines.push(`**Em andamento (${working.length}):**`, working.slice(0, 5).map(r => line(r, where)).join("\n"));
      if (broken.length) lines.push(`**Com problema (${broken.length}):**`, broken.slice(0, 5).map(r => line(r, where)).join("\n"));
      const pending = [...waiting, ...runs.filter(r => r.waits === "start")];
      if (pending.length) lines.push(`**Esperando você (${pending.length}):**`, pending.slice(0, 6).map(r => line(r, where)).join("\n"));
      if (!working.length && !broken.length && !pending.length) lines.push("Nada em andamento e nada esperando você.");
      if (done || rest.length) lines.push(`${done ? many(done, "pedido concluído", "pedidos concluídos") : ""}${done && rest.length ? ", " : ""}${rest.length ? many(rest.length, "encerrado sem concluir", "encerrados sem concluir") : ""}.`);
    }
    lines.push(...accounts, ...paused, ...elsewhere(others.filter(r => r.waits || r.working), n => many(n, "pedido aberto", "pedidos abertos")));
    links.push(...opens([...broken, ...waiting, ...working]), ...(out.length ? [AIS_SCREEN] : []), ...(!runs.length ? [] : [{ path: "execucoes", label: "Ver todos os pedidos" }]));
  } else if (kind === "conta") {
    if (!facts.ais.length) return null;
    lines.push(facts.ais.map(a => `- **${a.name}**: ${a.out !== null ? `a conta não está conectada desde ${hour(a.out)}` : a.ready ? "pronta para usar" : one(a.reason || "não está pronta", 160).replace(/\.$/, "")}.`).join("\n"));
    if (out.length) lines.push("Para entrar de novo, abra Configurações, IAs e clique em “Entrar na conta”.");
    lines.push(...paused); links.push(AIS_SCREEN);
  } else {
    const stopped = runs.filter(r => r.stopped === "limite" || /limite/i.test(r.reason ?? "")), keyed = facts.ais.filter(a => a.quota), limited = facts.ais.filter(a => /limite/i.test(a.reason));
    if (stopped.length) lines.push(`${many(stopped.length, "pedido parou", "pedidos pararam")} por limite:`, stopped.slice(0, 5).map(r => `- **${r.id}, “${one(r.title, 70)}”**: ${one(r.reason ?? "chegou ao limite", 200).replace(/\.$/, "")}.`).join("\n"));
    else lines.push("Nenhum pedido parou por limite.");
    if (limited.length) lines.push(limited.map(a => `- **${a.name}**: ${one(a.reason, 160)}`).join("\n"));
    if (keyed.length) lines.push(keyed.map(a => `- **${a.name}**: ${a.quota === "acabou" ? "a cota de hoje acabou" : a.quota === "perto" ? "a cota de hoje está perto do fim" : "a cota de hoje está folgada"}.`).join("\n"));
    lines.push("O limite das contas do Claude Code, do Codex e do Gemini fica no serviço de cada um, e o Primorion só fica sabendo quando ele é atingido. O que foi gasto por aqui está no Painel.");
    links.push(...opens(stopped), { path: "painel", label: "Abrir o Painel" });
  }
  const seen = new Set<string>();
  return { kind, sure, text: lines.filter(Boolean).join("\n\n"), links: links.filter(l => !seen.has(l.path) && seen.add(l.path)).slice(0, 4) };
}
/** The same, for the AI: so that it does not need to open anything to say how things are. */
export function factsFor(facts: Facts, at: Readonly<{ projectId: string | null }>): string {
  const quick = quickAnswer("qual a situação?", facts, at);
  return quick ? quick.text.replace(/\*\*/g, "") : "";
}
