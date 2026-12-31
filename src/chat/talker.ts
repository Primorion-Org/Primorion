/**
 * Who answers in a conversation, whichever it is: a program of this computer
 * now, a service by key or a local model later. The conversation only knows
 * this. A new one is one more item of the list given to `Chats`.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { AIS } from "../catalog/ais.ts";
import { CatalogError, type Catalog, type Project } from "../catalog/registry.ts";
import { projectParts } from "../catalog/parts.ts";
import { listFolders, readProjectContext } from "../context/project-reader.ts";
import { consult } from "../core/runs/module-advisor.ts";
import type { RealExecutor } from "../core/runs/real-executor.ts";
import type { Bridge, ClaudeReply } from "../execution/claude-code/claude-cli.ts";
import type { QuotaView } from "../integrations/quota.ts";
import type { Copies } from "./copia.ts";
import { handOver, type Handed } from "./anexos.ts";
import { someOf } from "../telemetry/secret-files.ts";
import { talkOf, type Said } from "./prompt.ts";
import { follow } from "./steps.ts";
import type { Sight } from "./visao.ts";

export type TalkQuestion = Readonly<{
  /** What it is, the rules and the data, already without secrets. */ instructions: string;
  /** From the oldest to the newest. The last one is what the person says now. */ talk: readonly Said[];
  /** The JSON Schema of the answer. */ schema: Readonly<Record<string, unknown>>;
  /** The project whose folder it may read. Always null for who has `readsFolder: false`. */ projectId: string | null;
  /** Optional: the conversation. Who makes a copy of the folder keeps it for the next message of the same one. */ chat?: string;
  signal: AbortSignal; timeoutMs: number; /** Called when it stops preparing and begins to answer. */ thinking: () => void;
  /** Optional: the answer so far, in words and always from the beginning, for who receives it little by little. Never the raw JSON. */ said: (text: string) => void;
  /** Optional: it has to wait before answering, until this moment (the limit of the minute), or it is opening the model on this computer. `thinking` ends it. */ waits: (why: "espera" | "carregando", until: number | null) => void;
  /** Optional: how much it thinks. `leve` is the usual of a conversation. Who has no such choice ignores it. */ effort?: "leve" | "normal";
  /** Optional: the program is open and wrote its first line. */ began?: () => void;
  /** Optional, and only for who has `bridges`: the Primorion's own MCP for this answer. With it the AI opens no folder and has no other tool. See contratos.md. */ bridge?: Bridge;
  /** Optional, and only for who has `sees`: what the person attached, to be opened by the AI in the folder of the question or to go inside it. */ files?: readonly Handed[];
  /** Optional: what it is doing now, in simple words and only when it really told. */ did?: (step: string) => void; /** Optional: it was not possible to follow the steps of this answer. */ mute?: () => void;
}>;
/** What the screen says of an AI by key or of this computer, beside the field. */
export type TalkerFacts = Readonly<{ place: "chave" | "computador"; model: string; /** “ao Google”. */ sentTo: string; /** What matters before sending something of the project. */ care: string; quota: QuotaView | null; /** The projects whose digest may go to it. */ knows: readonly string[] }>;
/** `answer`: the object of the schema, or a text with it. A text that is not JSON is shown as the answer. `tokens` null: it did not say. */
export type TalkReply = Readonly<{ outcome: "respondeu"; answer: unknown; tokens: number | null }> | Readonly<{ outcome: "limite" | "conta" | "tempo" | "outro"; detail: string; tokens: number | null }>;
export type Talker = Readonly<{
  /** Kept with each message: lower case letters, numbers and hyphens. */ id: string; name: string;
  /** It opens the files of the project by itself. Without this, it may receive a digest made here, see `mayKnow`. */ readsFolder: boolean;
  /** For who does not open the folder: whether the permission of this project covers the place where this AI is. Without this, nothing of a project but its name goes to it. */ mayKnow?: (project: Project) => boolean;
  /** How many letters fit in one question, the instructions too. Without this, all that the conversation usually sends. `pictures`: how many go along, because they take room too. */ room?: (pictures: number) => number;
  /** It takes pictures, and maybe PDF. The others receive only the words of a text file. Of a service, it depends on the model in use. */ sees?: Sight;
  /** It can think little or more: the screen offers “Pensar mais”. */ thinks?: true;
  /** It can receive a bridge of the Primorion and prove that nothing else is at hand. */ bridges?: true;
  /** How long it may take, when it is not the usual. */ timeoutMs?: number; /** It only speaks at the end: the screen says so, instead of leaving the person waiting for news. */ silent?: true; facts?: () => TalkerFacts;
  /** Cheap: asked often, and never goes to the internet. */ available: () => Readonly<{ ready: boolean; reason: string }>;
  /** Asks once. An abort ends it soon, by any outcome. It may also throw. */ ask: (question: TalkQuestion) => Promise<TalkReply>;
  /** Optional: the conversation is gone, and what was kept for it may go too. */ forget?: (chat: string) => void;
}>;

/** The ones whose manual has a choice of how much to think: `--effort` in Claude Code and in the Antigravity, `model_reasoning_effort` in the Codex. */
const LIGHT: readonly string[] = ["claude-code", "codex", "gemini"], refused = new Set<string>(), strikes = new Map<string, number>();
export const closedFolders = (real: RealExecutor) => path.join(real.workspaces.at, "_conversas");
/** The ones whose manual says that they read a picture and a PDF from the folder. */
const OPENS: Sight = { kinds: ["imagem", "pdf"], way: "pasta" }, SEES: Readonly<Record<string, Sight>> = { "claude-code": OPENS, gemini: OPENS };
/** The AIs already activated on this computer, by the same closed way of every question: they only read, and only a copy. */
export function programs(catalog: Catalog, real: RealExecutor, copies?: Copies): readonly Talker[] {
  // The ones that the person approved for projects come first.
  return [...AIS].sort((a, b) => Number(real.isApproved(b.id)) - Number(real.isApproved(a.id))).map(({ id, name }): Talker => ({
    id, name, readsFolder: true, thinks: true, ...(id === "claude-code" ? { bridges: true as const } : {}), ...(SEES[id] ? { sees: SEES[id] } : {}), available: () => real.availabilityOf(id), ...(copies ? { forget: (chat: string) => void copies.drop(chat).catch(() => {}) } : {}),
    ask: async ({ instructions, talk, schema, projectId, chat, signal, timeoutMs, thinking, said, did, mute, effort, began, bridge, files = [] }) => {
      if (bridge && id !== "claude-code") throw new CatalogError("conflict", `${name} não pode consultar por esta ponte. Escolha o Claude Code.`);
      // Little thinking is asked only of who has that choice written in its own manual. One that refuses it once is not asked again.
      const light = effort === "leve" && LIGHT.includes(id) && !refused.has(id);
      const mark = randomUUID(), over = new AbortController(), options = { schema, timeoutMs, signal, ...(light ? { effort: "low" as const } : {}) }, words = talkOf(talk), rules = `(Número desta resposta, só para uso interno: ${mark})\n\n${instructions}`;
      const begin = () => { thinking(); if (did) void follow(mark, { did, said, lost: () => mute?.(), ...(began ? { began } : {}) }, over.signal).catch(() => {}); };
      const asking = async (question: Parameters<RealExecutor["ask"]>[1]) => {
        const reply = await real.ask(id, question);
        // With a bridge nothing is tried again in another way: the locks of that call are not negotiable.
        if (bridge || !light || reply.outcome !== "invalid" || signal.aborted || !reply.process.treeEnded) { if (light && reply.outcome === "answered") strikes.delete(id); return reply; }
        // It did not end well with the choices of a quick conversation: this version may not know them. The same question goes again as it always went.
        const { effort: _, tools: __, ...plain } = question, again = await real.ask(id, plain);
        // Refused at once and with nothing used, or twice in a row: it is not asked that way again until the Primorion opens again.
        if (again.outcome === "answered") { const n = (strikes.get(id) ?? 0) + 1; strikes.set(id, n); if (n >= 2 || !reply.tokens && reply.process.elapsedMs < 20_000) refused.add(id); }
        return again.tokens === null || reply.tokens === null ? again : { ...again, tokens: again.tokens + reply.tokens };
      };
      try {
        if (projectId && copies && chat && !bridge) {
          // The copy of this conversation: made once, and only brought up to date afterwards.
          const copy = await copies.open(chat, projectId); let ended = false, takeAway = () => {};
          try {
            if (signal.aborted) { ended = true; throw new CatalogError("conflict", "Interrompido por você."); }
            takeAway = handOver(files, copy.folder); begin();
            // Said where the person sees the steps: what the AI does not receive, and why.
            if (copy.apart.length) did?.(`Fora da cópia (podem ter senhas ou dados de pessoas): ${someOf(copy.apart, 3)}`);
            const reply = await asking({ ...options, cwd: copy.folder, budgetUsd: 2, prompt: [rules, `As pastas:\n${copy.folders}`, words].join("\n\n") });
            ended = reply.process.treeEnded;
            return replied(reply);
          } finally { takeAway(); copy.close(ended); }
        }
        if (projectId && !bridge) return replied(await consult(catalog, real, id, projectId, options, ({ folders }) => { begin(); return [rules, `As pastas:\n${folders}`, words]; }, true));
        // Nothing to read: a folder of its own, empty.
        const folder = path.join(closedFolders(real), randomUUID().slice(0, 8)); let ended = false;
        mkdirSync(folder, { recursive: true }); if (!bridge) handOver(files, folder); begin();
        try {
          const reply = await asking({ ...options, ...(bridge || light && !files.length ? { tools: false as const } : {}), ...(bridge ? { bridge } : {}), cwd: realpathSync.native(folder), budgetUsd: 2, prompt: `${rules}\n\n${words}` });
          ended = reply.process.treeEnded;
          return replied(reply);
        } finally { if (ended) try { rmSync(folder, { recursive: true, force: true }); } catch { /* it goes at the next start */ } }
      } finally { over.abort(); }
    },
  }));
}
const replied = (reply: ClaudeReply): TalkReply => reply.outcome === "answered" ? { outcome: "respondeu", answer: reply.answer, tokens: reply.tokens }
  : { outcome: reply.outcome === "limit" || reply.outcome === "budget" ? "limite" : reply.outcome === "credential" ? "conta" : reply.process.status === "timeout" ? "tempo" : "outro", detail: reply.detail, tokens: reply.tokens };

/** The object of an answer that may have come as text, with or without the marks of a block of code. */
export function objectOf(answer: unknown): unknown {
  if (typeof answer !== "string") return answer;
  const plain = answer.trim(), inside = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(plain)?.[1] ?? plain;
  for (const text of [inside, plain.slice(plain.indexOf("{"), plain.lastIndexOf("}") + 1)]) try { const v = JSON.parse(text); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* the next way */ }
  return { texto: plain };
}
export const DIGEST = 24_000;
/** The project in words, for who cannot open its folder: its documents, without secrets, and the names of its folders. */
export function digestOf(project: Project, now: number, most = DIGEST): string {
  let left = most;
  const take = (text: string, most: number) => { const cut = text.slice(0, Math.min(most, left)); left -= cut.length; return cut.length < text.length ? `${cut}\n(cortado aqui)` : cut; };
  return projectParts(project).map(part => {
    const { status, documents } = readProjectContext(part.path, now);
    if (status !== "loaded") return `## ${part.name}\nEsta pasta não foi encontrada.`;
    const folders = listFolders(part.path, 40).map(f => { const inner = listFolders(path.join(part.path, f), 15); return `- ${f}${inner.length ? `: ${inner.join(", ")}` : ""}`; });
    return [`## ${part.name}`, folders.length ? take(`Pastas:\n${folders.join("\n")}`, 4000) : "Sem outras pastas dentro.", ...documents.filter(d => d.status === "loaded" && left > 0).map(d => `### ${d.name}\n${take(d.text, 8000)}`)].join("\n\n");
  }).join("\n\n");
}
