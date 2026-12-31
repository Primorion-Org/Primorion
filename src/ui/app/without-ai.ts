import type { State } from "./api.ts";

/** What keeps the AIs from working, said for who does not program, and the one place that solves it. */
export function withoutAi(state: State): Readonly<{ what: string; label: string; to: string }> | null {
  if (state.real.ready || state.settings.paused) return null;
  if (state.real.ais.some(a => a.ready)) return { what: "A sua IA está pronta, mas ainda não pode trabalhar nos projetos.", label: "Permitir em Configurações", to: "configuracoes/ias" };
  if (/desligada/.test(state.real.reason) && !/npm run/.test(state.real.reason)) return { what: "As suas IAs estão desligadas.", label: "Ligar em Configurações", to: "configuracoes/ias" };
  return { what: "Falta ativar uma IA neste computador.", label: "Ativar uma IA", to: "configuracoes/diagnostico" };
}
