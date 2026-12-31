/** What the Primorion counted today of each connected AI: the messages of the conversations and the steps of the requests. Only reading, nothing new is kept. */
import type { DatabaseSync } from "node:sqlite";
import type { QuotaView } from "../integrations/quota.ts";
import type { Talker } from "./talker.ts";

export type AiUse = Readonly<{ id: string; name: string; place: "programa" | "chave" | "computador"; messages: number; tokens: number; /** Answers that did not say their tokens. */ unknown: number; /** Of the services by key: what they inform or publish. */ quota: QuotaView | null }>;

export function usageOf(db: DatabaseSync, talkers: readonly Talker[], now: number): readonly AiUse[] {
  const from = new Date(now).setHours(0, 0, 0, 0), count = new Map<string, { messages: number; tokens: number; unknown: number }>();
  const add = (ai: unknown, tokens: unknown) => {
    if (typeof ai !== "string") return;
    const one = count.get(ai) ?? { messages: 0, tokens: 0, unknown: 0 }; count.set(ai, one);
    one.messages++; if (typeof tokens === "number") one.tokens += tokens; else one.unknown++;
  };
  // What failed before reaching the AI has no tokens and no answer, and does not count.
  for (const m of db.prepare("SELECT ai, tokens FROM chat_messages WHERE author='ia' AND at>=? AND (state='pronta' OR tokens IS NOT NULL)").all(from)) add(m.ai, m.tokens);
  for (const o of db.prepare("SELECT body FROM stage_outputs WHERE kind='agent' AND at>=?").all(from)) { try { const v = JSON.parse(String(o.body)); add(v.provider, v.tokens); } catch { /* a broken line is not counted */ } }
  return talkers.flatMap((t): AiUse[] => {
    const facts = t.facts?.(), counted = count.get(t.id);
    // A program that is not active and did nothing today is not connected.
    if (!facts && !counted && !t.available().ready) return [];
    return [{ id: t.id, name: t.name, place: facts?.place ?? "programa", ...(counted ?? { messages: 0, tokens: 0, unknown: 0 }), quota: facts?.quota ?? null }];
  });
}
