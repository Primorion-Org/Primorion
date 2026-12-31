/**
 * Which AIs do the work of an agent. Pure code, shared by the engine and the screens, so that both say the same thing.
 * `released`: the AIs that are ready and that the person let work on projects, in the order they are known.
 */
import type { ProviderName } from "../../catalog/ais.ts";

export type Binding = Readonly<{ provider: ProviderName; model: string }>;
/** What the agents of the program and of the Loja bring. Nobody chose it, so it is a suggestion and holds nobody to these two. */
const suggested = (bindings: readonly Binding[]) => bindings.length === 2 && bindings.every(b => !b.model) && ["claude-code", "codex"].every(id => bindings.some(b => b.provider === id));
/** `chosen`: the AI that the person picked for this step. Empty: nobody can do it, and the person has to choose. */
export function whoWorks(bindings: readonly Binding[], released: readonly ProviderName[], chosen: ProviderName | null = null): readonly Binding[] {
  if (chosen) return released.includes(chosen) ? [bindings.find(b => b.provider === chosen) ?? { provider: chosen, model: "" }] : [];
  const own = bindings.filter(b => released.includes(b.provider));
  return own.length || !suggested(bindings) ? own : released.map(provider => ({ provider, model: "" }));
}
