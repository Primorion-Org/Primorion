/** Why a request stopped, in a few words, and what solves it. Used by the conversation, by the corner and by whoever answers about a request. */
import { AI_IDS, AI_NAME, type ProviderName } from "./ais.ts";

export type Cause = Readonly<{ kind: "conta"; ai: ProviderName; /** One sentence, without the full stop. */ text: string } | { kind: "outra"; text: string }>;
/** The program whose account each AI uses, as the Diagnóstico calls it. opencode has none. */
export const SIGN_IN: Readonly<Partial<Record<ProviderName, string>>> = { "claude-code": "claude", codex: "codex", gemini: "agy" };
const MOST = 160;
export function causeOf(run: Readonly<{ state: string; blockedReason: string | null }>): Cause | null {
  const reason = run.state === "BLOCKED" ? run.blockedReason?.trim() : ""; if (!reason) return null;
  const ai = /entrar na conta|não está conectad/i.test(reason) ? AI_IDS.find(id => id in SIGN_IN && reason.includes(AI_NAME[id])) : undefined;
  if (ai) return { kind: "conta", ai, text: `Falta entrar na conta do ${AI_NAME[ai]}` };
  const fixes = /^Limite de (-?\d+) tentativas de correção/.exec(reason)?.[1];
  if (fixes) return { kind: "outra", text: Number(fixes) > 0 ? `Ainda não passou depois de ${fixes} ${fixes === "1" ? "correção" : "correções"}` : "Não passou, e este pedido não pode corrigir sozinho" };
  // The step comes first in the reason, and it is already said beside it.
  const said = reason.replace(/^(?!Falha |Não )[^:.“]{2,60}: (?=\p{Lu})/u, ""), first = /^[\s\S]*?[.!?](?=\s+\p{Lu}|$)/u.exec(said)?.[0] ?? said, text = first.replace(/\s+/g, " ").replace(/\.$/, "");
  return { kind: "outra", text: text.length > MOST ? `${text.slice(0, MOST - 1).trimEnd()}…` : text };
}
/** For the middle of a sentence. */
export const lower = (text: string) => /^\p{Lu}[\p{Ll}\s]/u.test(text) && !AI_IDS.some(id => text.startsWith(AI_NAME[id])) && !/^Primorion/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text;
