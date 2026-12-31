/**
 * What the Primorion saw of the account of each AI while using it. An activation proves the account of that day; the account may
 * leave afterwards, and only a use says so. It is kept in a small file beside the database. It blocks nothing and never chooses
 * another AI: a new use is always tried, and a good answer is what clears it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { AI_IDS, AI_NAME, type ProviderName } from "../../catalog/ais.ts";
import type { ClaudeReply } from "../../execution/claude-code/claude-cli.ts";

/** These have an account of the person. opencode uses free models, without one. */
const WITH_ACCOUNT: readonly ProviderName[] = AI_IDS.filter(id => id !== "opencode");
/** From the list of errors of code.claude.com/docs/en/errors: they speak of the sign-in, and signing in again does not solve them. */
const PASSING = /another Claude Code process|temporary network issue|blocked before it reached|load your organization/i;
const ACCOUNT = /\bnot (logged|signed) in\b|\b(log|sign)[ -]?in\b|\boauth\b|\bauthenticat(e|ed|ion)\b|\bunauthori[sz]ed\b|\bcredentials?\b|\bapi[ _-]?key\b|\bauth token\b|\b401\b/i;

/** What Claude Code wrote at the end, in its own words. Only to decide here: it is never shown nor kept. */
function lastWords(stdout: string): string {
  for (const line of stdout.trim().split("\n").reverse()) try { const v = JSON.parse(line); if (v?.type === "result") return `${v.subtype ?? ""} ${v.api_error_status ?? ""} ${typeof v.result === "string" ? v.result : ""}`; } catch { /* not the result line */ }
  return "";
}
/** The answer as the program gave it, with the cause looked at again and words for who does not use a terminal. */
export function understood(engine: ProviderName, reply: ClaudeReply): ClaudeReply {
  if (reply.outcome !== "credential") return reply;
  if (engine === "claude-code") {
    const said = lastWords(reply.process.stdout);
    if (PASSING.test(said)) return { ...reply, outcome: "transient", detail: "O serviço do Claude não respondeu desta vez. Tente de novo em alguns minutos." };
    if (!ACCOUNT.test(said)) return { ...reply, outcome: "invalid", detail: "O Claude Code terminou com erro, e não foi por falta de conta. Tente de novo." };
  }
  return isOut(engine, reply) ? { ...reply, detail: `Falta entrar na conta do ${AI_NAME[engine]}. Em Configurações, IAs, clique em “Entrar na conta”.` } : reply;
}
/** An account that Google suspended or did not let in is another problem, which has its own words. */
const isOut = (engine: ProviderName, reply: ClaudeReply) => reply.outcome === "credential" && WITH_ACCOUNT.includes(engine) && !/não liberou|bloqueou/.test(reply.detail);

export class Accounts {
  private readonly out = new Map<ProviderName, number>();
  private readonly entered = new Map<ProviderName, number>();
  private file: string | null = null;
  private clock: () => number = Date.now;
  /** Where it is kept, so that closing the Primorion does not bring “Ativada” back. */
  keepIn(file: string | null, clock: () => number): void {
    this.file = file; this.clock = clock; this.out.clear(); this.entered.clear();
    if (file) try { for (const [id, at] of Object.entries(JSON.parse(readFileSync(file, "utf8")) as object)) if (WITH_ACCOUNT.includes(id as ProviderName) && typeof at === "number") this.out.set(id as ProviderName, at); } catch { /* nothing was kept, or it does not open */ }
  }
  /** Since when the account is missing, or null. */
  since(engine: ProviderName): number | null { return this.out.get(engine) ?? null; }
  now(): number { return this.clock(); }
  /** `asked`: when this use began. One that began before the person signed in says nothing of the new account. */
  saw(engine: ProviderName, reply: ClaudeReply, asked: number): void {
    if (["answered", "limit", "budget"].includes(reply.outcome)) this.enter(engine, false);
    else if (isOut(engine, reply) && asked >= (this.entered.get(engine) ?? 0)) this.leave(engine);
  }
  leave(engine: ProviderName): void { if (!WITH_ACCOUNT.includes(engine)) return; this.out.set(engine, this.clock()); this.save(); }
  /** `now`: the person signed in or the account was looked at, and not only an answer that came. */
  enter(engine: ProviderName, now = true): void { if (now) this.entered.set(engine, this.clock()); if (this.out.delete(engine)) this.save(); }
  private save(): void { if (this.file) try { writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.out))); } catch { /* it is only not remembered after closing */ } }
}
