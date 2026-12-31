/** The routes of the AIs that only converse. No answer has a key, and nothing here takes an address. */
import { record, text, type Catalog } from "../../catalog/registry.ts";
import type { KeyedAis } from "../../chat/keyed.ts";
import type { Ollama } from "../../chat/ollama.ts";
import type { AiUse } from "../../chat/usage.ts";
import { digestOf } from "../../chat/talker.ts";
import { redactSecrets } from "../../telemetry/secrets.ts";

type Page = readonly [method: string, pattern: RegExp, handler: (args: string[], input: () => Promise<unknown>, gone: AbortSignal) => unknown];
export function aiRoutes({ keyed, ollama, catalog, clock, usage }: Readonly<{ keyed: KeyedAis; ollama: Ollama; catalog: Catalog; clock: () => number; usage: () => readonly AiUse[] }>): Readonly<{ pages: readonly Page[] }> {
  return { pages: [
    ["GET", /^\/api\/ais\/keyed$/, () => ({ services: keyed.states(), left: keyed.left() })],
    ["GET", /^\/api\/ais\/usage$/, () => ({ ais: usage() })],
    ["POST", /^\/api\/ais\/left$/, () => { keyed.seenLeft(); return { left: false }; }],
    ["POST", /^\/api\/ais\/keyed\/([a-z-]+)\/retry$/, async ([id], input) => keyed.retry(id!, record(await input(), "Modelo").model)],
    ["POST", /^\/api\/ais\/keyed\/([a-z-]+)$/, async ([id], input, gone) => { const v = record(await input(), "Chave"); return keyed.connect(id!, { key: v.key, model: v.model }, gone); }],
    ["POST", /^\/api\/ais\/keyed\/([a-z-]+)\/test$/, ([id], _, gone) => keyed.test(id!, null, undefined, gone)],
    ["POST", /^\/api\/ais\/keyed\/([a-z-]+)\/remove$/, ([id]) => keyed.remove(id!)],
    ["POST", /^\/api\/ais\/keyed\/([a-z-]+)\/projects$/, async ([id], input) => { const v = record(await input(), "Permissão"), projectId = text(v.projectId, "Projeto", 64); if (v.allow === true) catalog.project(projectId); return keyed.allow(id!, projectId, v.allow === true); }],
    // What would go, word by word, before the person says yes.
    ["GET", /^\/api\/ais\/digest\/([\w-]+)$/, ([id]) => { const project = catalog.project(id!); return { text: project.rootPath && project.allowAgents ? redactSecrets(digestOf(project, clock())) : "" }; }],
    ["GET", /^\/api\/ais\/ollama$/, () => ollama.state()],
    ["POST", /^\/api\/ais\/ollama$/, async (_, input) => ollama.choose(record(await input(), "Ollama").model)],
    ["POST", /^\/api\/ais\/ollama\/pull$/, async (_, input) => ollama.pull(record(await input(), "Ollama").model)],
    ["POST", /^\/api\/ais\/ollama\/remove$/, async (_, input) => ollama.remove(record(await input(), "Ollama").model)],
    ["POST", /^\/api\/ais\/ollama\/stop$/, async () => { await ollama.stopPull(); return ollama.state(); }],
  ] };
}
