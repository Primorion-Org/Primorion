/**
 * How much of a quota was used, for any AI that is asked by the internet: the conversation now, the requests of a project later.
 * Two sources, never mixed without saying: the number that the service gives in its answers, and our own count on this computer.
 * Only what the service said about the day stops a message before it leaves. Our count may be wrong, because the same key can be used elsewhere: it warns.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export type Limits = Readonly<{ minute: number | null; day: number | null; minuteTokens: number | null; dayTokens: number | null }>;
/** What an answer told. Each number comes with the moment when it renews, when it was said. */
export type Told = Readonly<{ day?: Part; minute?: Part; minuteTokens?: Part; dayTokens?: Part }>;
export type Part = Readonly<{ limit?: number | undefined; left?: number | undefined; renewsAt?: number | undefined }>;
export type QuotaLine = Readonly<{ what: "pedidos" | "tokens"; used: number; limit: number | null; /** Whose number `used` is. */ source: "servico" | "conta"; /** Whose number `limit` is. */ limitFrom: "servico" | "pagina" | null }>;
export type QuotaView = Readonly<{
  /** Of today. */ lines: readonly QuotaLine[]; /** 80% or more is `perto`. */ level: "ok" | "perto" | "acabou"; /** When it renews, when the service said. */ renewsAt: number | null; renews: string;
  /** Answers of today whose tokens the service did not tell. */ unknown: number; /** What a message has been costing today, in tokens. */ each: number | null; /** What to say before a message that may not fit. */ tight: string;
}>;
export type Verdict = Readonly<{ go: true }> | Readonly<{ go: false; why: "minuto"; until: number }> | Readonly<{ go: false; why: "dia"; until: number | null; text: string }> | Readonly<{ go: false; why: "tamanho"; text: string }>;
type Kept = { day: string; requests: number; tokens: number; unknown: number; told: { at: number; parts: Told; /** Requests and tokens since it was told. */ requests: number; tokens: number } | null };
type Rules = Readonly<{ limits: Limits; /** Where the day turns. Null: by the clock of this computer. */ zone: string | null; renews: string }>;

const DAY = 86_400_000, MINUTE = 60_000, number = (n: number) => n.toLocaleString("pt-BR");
const dayOf = (at: number, zone: string | null) => new Intl.DateTimeFormat("en-CA", { ...(zone ? { timeZone: zone } : {}), year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
/** The first moment of the next day there, also in the days with 23 or 25 hours. */
export function nextDay(at: number, zone: string | null): number {
  const today = dayOf(at, zone); let from = at, to = at + 26 * 3_600_000;
  while (to - from > 1) { const half = (from + to) / 2; if (dayOf(half, zone) === today) from = half; else to = half; }
  return Math.round(to / 1000) * 1000;
}
export const clockAt = (at: number, now: number) => `${dayOf(at, null) === dayOf(now, null) ? "hoje" : dayOf(at, null) === dayOf(now + DAY, null) ? "amanhã" : new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;

export class Quota {
  private readonly file: string | null;
  private readonly clock: () => number;
  private readonly all: Map<string, Kept>;
  /** When each request of the last minute left, only in memory. */
  private readonly recent = new Map<string, number[]>();
  constructor(file: string | null, clock: () => number = Date.now) {
    this.file = file; this.clock = clock; let kept: unknown = null;
    if (file) try { kept = JSON.parse(readFileSync(file, "utf8")); } catch { /* the first time, or a broken file: it counts again */ }
    const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0, all = kept && typeof kept === "object" && (kept as { schema?: unknown }).schema === 1 ? (kept as { all?: Record<string, Kept> }).all ?? {} : {};
    this.all = new Map(Object.entries(all).filter(([, k]) => k && typeof k.day === "string" && whole(k.requests) && whole(k.tokens) && whole(k.unknown)).map(([id, k]) => [id, { ...k, told: k.told && whole(k.told.at) && typeof k.told.parts === "object" ? k.told : null }]));
  }
  private save(): void {
    if (!this.file) return;
    // To lose the count is no reason to lose the answer.
    try { mkdirSync(path.dirname(this.file), { recursive: true }); const fresh = `${this.file}.novo`; writeFileSync(fresh, JSON.stringify({ schema: 1, all: Object.fromEntries(this.all) })); renameSync(fresh, this.file); } catch { /* it is counted in memory */ }
  }
  private today(id: string, zone: string | null): Kept {
    const day = dayOf(this.clock(), zone), old = this.all.get(id);
    if (old?.day === day) return old;
    const fresh: Kept = { day, requests: 0, tokens: 0, unknown: 0, told: old?.told && this.clock() - old.told.at < DAY ? old.told : null };
    this.all.set(id, fresh); return fresh;
  }
  /** What the service said, less what was used since. Nothing once its moment has passed. */
  private left(kept: Kept, part: keyof Told, by: "requests" | "tokens"): number | null {
    const t = kept.told, p = t?.parts[part];
    if (!t || p?.left === undefined || (p.renewsAt !== undefined ? p.renewsAt <= this.clock() : this.clock() - t.at > (part.startsWith("minute") ? MINUTE : DAY))) return null;
    return Math.max(0, p.left - t[by]);
  }
  private minute(id: string) { const from = this.clock() - MINUTE, list = (this.recent.get(id) ?? []).filter(at => at > from); this.recent.set(id, list); return list; }

  /** Before sending: `tokens` is about how much it takes, with the answer. */
  may(id: string, { limits, zone, renews }: Rules, tokens: number): Verdict {
    const now = this.clock(), kept = this.today(id, zone), told = kept.told?.parts, size = told?.minuteTokens?.limit ?? limits.minuteTokens;
    if (size !== null && tokens > size) return { go: false, why: "tamanho", text: `Esta mensagem precisa de cerca de ${number(tokens)} tokens, e o limite é ${number(size)} por minuto.` };
    const when = (at: number | undefined) => at ? `Renova ${clockAt(at, now)}.` : renews ? `Renova ${renews}.` : "O serviço não informou quando renova.";
    const requests = this.left(kept, "day", "requests"), dayTokens = this.left(kept, "dayTokens", "tokens");
    if (requests === 0) return { go: false, why: "dia", until: told!.day!.renewsAt ?? null, text: `Acabaram os pedidos de hoje. ${when(told!.day!.renewsAt)}` };
    if (dayTokens !== null && dayTokens < tokens) return { go: false, why: "dia", until: told!.dayTokens!.renewsAt ?? null, text: `Hoje restam ${number(dayTokens)} tokens, e esta mensagem precisa de cerca de ${number(tokens)}. ${when(told!.dayTokens!.renewsAt)}` };
    // The minute only waits. What the service said comes first, and then our count of requests. The tokens of a minute are only guessed here, and a guess does not hold anyone.
    const waits: number[] = [], list = this.minute(id), some = this.left(kept, "minute", "requests"), pieces = this.left(kept, "minuteTokens", "tokens");
    if (some === 0) waits.push(told!.minute!.renewsAt ?? kept.told!.at + MINUTE);
    if (pieces !== null && pieces < tokens) waits.push(told!.minuteTokens!.renewsAt ?? kept.told!.at + MINUTE);
    const most = told?.minute?.limit ?? limits.minute;
    if (most !== null && list.length >= most) waits.push(list[list.length - most]! + MINUTE);
    const until = Math.max(0, ...waits); return until > now ? { go: false, why: "minuto", until } : { go: true };
  }
  /** After an answer. `tokens` null: the service did not say, and `about` is what we think, to take from what the service had said that was left. */
  used(id: string, rules: Rules, tokens: number | null, about = 0): void {
    const kept = this.today(id, rules.zone);
    kept.requests++; if (tokens === null) kept.unknown++; else kept.tokens += tokens;
    if (kept.told) { kept.told.requests++; kept.told.tokens += tokens ?? about; }
    this.minute(id).push(this.clock()); this.save();
  }
  /** What an answer said of the limits. Said by the answer of a request, it already counts it: call this after `used`. */
  told(id: string, rules: Rules, parts: Told): void {
    if (!Object.keys(parts).length) return;
    const kept = this.today(id, rules.zone), before = kept.told, now = this.clock();
    // What this one does not repeat stays, already less what was used.
    const old = before && now - before.at < DAY ? Object.fromEntries(Object.entries(before.parts).map(([k, p]) => [k, { ...p, ...(p.left === undefined ? {} : { left: Math.max(0, p.left - (k.endsWith("okens") ? before.tokens : before.requests)) }), renewsAt: p.renewsAt ?? before.at + (k.startsWith("minute") ? MINUTE : DAY) }]).filter(([, p]) => (p as Part).renewsAt! > now)) : {};
    kept.told = { at: now, parts: { ...old, ...parts }, requests: 0, tokens: 0 }; this.save();
  }
  /** Another key or another model: what was said was about the other one. */
  forgetTold(id: string): void { const k = this.all.get(id); if (k) { k.told = null; this.save(); } this.recent.delete(id); }
  view(id: string, { limits, zone, renews }: Rules): QuotaView {
    const now = this.clock(), kept = this.today(id, zone), told = kept.told?.parts, lines: QuotaLine[] = []; let ended = false;
    const line = (what: QuotaLine["what"], part: "day" | "dayTokens", by: "requests" | "tokens", page: number | null) => {
      const left = this.left(kept, part, by), said = told?.[part]?.limit ?? null, limit = said ?? page, limitFrom = said !== null ? "servico" as const : page !== null ? "pagina" as const : null;
      ended ||= left === 0;
      lines.push(left !== null && limit !== null ? { what, used: Math.max(0, limit - left), limit, source: "servico", limitFrom } : { what, used: kept[by], limit, source: "conta", limitFrom });
    };
    line("pedidos", "day", "requests", limits.day); line("tokens", "dayTokens", "tokens", limits.dayTokens);
    const share = Math.max(ended ? 1 : 0, ...lines.map(l => l.limit ? l.used / l.limit : 0)), known = kept.requests - kept.unknown, each = known > 0 && kept.tokens ? Math.round(kept.tokens / known) : null;
    const tokens = lines[1]!, rest = tokens.limit === null ? null : tokens.limit - tokens.used, at = share < 0.8 ? null : told?.day?.left !== undefined && told.day.renewsAt && told.day.renewsAt > now ? told.day.renewsAt : zone ? nextDay(now, zone) : null;
    const tight = share >= 1 ? "" : rest !== null && each !== null && rest < each ? `Restam cerca de ${number(rest)} tokens hoje, e cada mensagem tem usado ${number(each)}. A próxima pode não caber.` : "";
    return { lines, level: share >= 1 ? "acabou" : share >= 0.8 || tight ? "perto" : "ok", renewsAt: at, renews, unknown: kept.unknown, each, tight };
  }
}
