/** What a service answers, read little by little: the lines, the words of a JSON that is not complete, and what it says when it refuses. Nothing here shows the text of the service to the person. */
import type { Told } from "../integrations/quota.ts";
import { block, type Said } from "./prompt.ts";

/** Too much for one answer: it is another thing that is coming. */
const MOST = 4 * 1024 * 1024;
export class Broken extends Error {}
/** One line at a time. Throws when the connection falls. */
export async function* linesOf(body: ReadableStream<Uint8Array> | null): AsyncGenerator<string> {
  if (!body) return;
  const decoder = new TextDecoder(); let rest = "", size = 0;
  for await (const piece of body as unknown as AsyncIterable<Uint8Array>) {
    size += piece.byteLength; if (size > MOST) throw new Broken("grande");
    const parts = (rest + decoder.decode(piece, { stream: true })).split(/\r?\n/); rest = parts.pop()!; yield* parts;
  }
  rest += decoder.decode(); if (rest) yield rest;
}
/** The body of a refusal: only up to what a refusal needs. */
export async function textOf(response: Response, most = 64 * 1024): Promise<string> {
  let out = ""; const decoder = new TextDecoder();
  if (response.body) for await (const piece of response.body as unknown as AsyncIterable<Uint8Array>) { out += decoder.decode(piece, { stream: true }); if (out.length > most) break; }
  return out.slice(0, most);
}
export const jsonOf = (text: string): any => { try { return JSON.parse(text); } catch { return null; } };

/** Models that think aloud put it before the answer. It is not the answer. */
const thought = (text: string) => text.replace(/^\s*<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/i, "").trimStart();
/** The value of “texto” in a JSON that may still be arriving, or null. */
function field(json: string): string | null {
  const at = /"texto"\s*:\s*"/.exec(json); if (!at) return null;
  let end = at.index + at[0].length; const from = end;
  while (end < json.length && json[end] !== '"') end += json[end] === "\\" ? 2 : 1;
  // An escape cut in the middle waits for the next piece.
  const raw = json.slice(from, Math.min(end, json.length)).replace(/(?<!\\)((?:\\\\)*)\\(?:u[0-9a-fA-F]{0,3})?$/, "$1").replace(/[\u0000-\u001f]/g, c => c === "\n" ? "\\n" : c === "\t" ? "\\t" : " ");
  const text = jsonOf(`"${raw}"`); return typeof text === "string" ? text : null;
}
/** What to show while it arrives: words, and never the JSON. */
export function wordsOf(raw: string): string {
  const text = thought(raw), plain = text.replace(/^```(?:json)?\s*/i, "");
  return plain.startsWith("{") ? field(plain) ?? "" : /^`{0,3}(?:j(?:s(?:on?)?)?)?$/i.test(text.trim()) ? "" : text;
}
/** The whole answer. The JSON goes as it came, for the conversation to read. One that is broken gives only its words. */
export function answerOf(raw: string, cut: boolean): unknown {
  const text = thought(raw).trim(), from = text.indexOf("{"), whole = from >= 0 ? jsonOf(text.slice(from, text.lastIndexOf("}") + 1)) : null, note = cut ? "\n\n(A resposta foi cortada aqui, porque chegou ao tamanho máximo do modelo.)" : "";
  if (whole && typeof whole === "object" && "texto" in whole) return whole;
  const words = field(text); if (words) return { texto: words + note };
  return /^(?:```(?:json)?\s*)?\{/.test(text) ? { texto: "" } : text && { texto: text + note };
}
/** The talk in the form that all of them take: the rules first, then who said what, never two in a row of the same one. */
export function messagesOf(instructions: string, schema: object, talk: readonly Said[]): { role: "system" | "user" | "assistant"; content: string }[] {
  const out: { role: "system" | "user" | "assistant"; content: string }[] = [{ role: "system", content: `${instructions}\n\n${FORM}\n${JSON.stringify(schema)}` }];
  for (const s of talk) {
    const role = s.author === "ia" ? "assistant" as const : "user" as const, content = s.author === "primorion" ? block("aviso_do_primorion", s.text) : s.text, last = out.at(-1)!;
    if (last.role === role) last.content += `\n\n${content}`; else out.push({ role, content });
  }
  const last = out.at(-1)!; if (last.role === "user") last.content += "\n\n(Responda só com o objeto JSON.)";
  return out;
}
/** The pictures go in the last thing that the person said, in the form of the OpenAI: the words, and each one as a data URL. */
export function withPictures(messages: readonly Readonly<{ role: string; content: string }>[], pictures: readonly Readonly<{ type: string; data: string }>[]): object[] {
  const at = messages.findLastIndex(m => m.role === "user");
  return !pictures.length ? [...messages] : messages.map((m, i) => i !== at ? m : { role: m.role, content: [{ type: "text", text: m.content }, ...pictures.map(p => ({ type: "image_url", image_url: { url: `data:${p.type};base64,${p.data}` } }))] });
}
const FORM = "Responda só com um objeto JSON, sem nada antes nem depois, começando por “texto”. Ele segue este esquema:";
/** About how many tokens a text has. In Portuguese, a little more than it really is. */
export const about = (letters: number) => Math.ceil(letters / 3);

/** “2m59.56s”, “7.66s”, “120ms” or “1h2m”, in milliseconds. A number alone is in seconds. */
export function span(text: string | null | undefined): number | undefined {
  const plain = text?.trim(); if (!plain) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(plain)) return Math.ceil(Number(plain) * 1000);
  if (!/^(?:\d+(?:\.\d+)?(?:ms|h|m|s))+$/.test(plain)) return undefined;
  return Math.ceil([...plain.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)].reduce((n, [, v, u]) => n + Number(v) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[u as "ms"], 0));
}
const count = (text: string | null | undefined) => text && /^\d{1,15}$/.test(text.trim()) ? Number(text) : undefined;
const tidy = <T extends object>(part: T): T | undefined => { const kept = Object.fromEntries(Object.entries(part).filter(([, v]) => v !== undefined)); return Object.keys(kept).length ? kept as T : undefined; };
/** The limits in the headers of the Groq: the requests are of the day, and the tokens are of the minute. */
export function groqTold(headers: Headers, now: number): Told {
  const read = (of: string) => { const limit = count(headers.get(`x-ratelimit-limit-${of}`)), left = count(headers.get(`x-ratelimit-remaining-${of}`)), all = span(headers.get(`x-ratelimit-reset-${of}`)); return { limit, left, all }; };
  const day = read("requests"), minute = read("tokens");
  // Their day has no hour to turn: each request comes back by itself, so with none left the next one is close.
  const next = day.left === 0 && day.limit ? Math.min(day.all ?? Infinity, 86_400_000 / day.limit) : day.all;
  const d = tidy({ limit: day.limit, left: day.left, renewsAt: next === undefined ? undefined : now + next }), m = tidy({ limit: minute.limit, left: minute.left, renewsAt: minute.all === undefined ? undefined : now + minute.all });
  return { ...(d?.limit ? { day: d } : {}), ...(m?.limit ? { minuteTokens: m } : {}) };
}

export type Refusal = Readonly<{ kind: "chave" | "permissao" | "minuto" | "dia" | "cheio" | "credito" | "modelo" | "tamanho" | "fora" | "desvio" | "outro"; /** Milliseconds to wait, when it said. */ wait?: number | undefined; told?: Told; /** Of a model that does not serve: why, in words. */ why?: string }>;
/** Why it refused, by the number and by the words of each service. The words only choose the kind: they never go to the screen. */
export function refusalOf(status: number, headers: Headers, body: string, now: number): Refusal {
  if (status >= 300 && status < 400) return { kind: "desvio" };
  const json = jsonOf(body), error = (Array.isArray(json) ? json[0] : json)?.error ?? {}, words = `${body.slice(0, 20_000)}`.toLowerCase(), has = (r: RegExp) => r.test(words);
  const inside = error?.metadata?.headers && typeof error.metadata.headers === "object" ? new Map(Object.entries(error.metadata.headers).map(([k, v]) => [k.toLowerCase(), String(v)])) : new Map<string, string>(), head = (name: string) => headers.get(name) ?? inside.get(name) ?? null;
  const details: any[] = Array.isArray(error?.details) ? error.details : [], delay = details.map(d => span(d?.retryDelay)).find(n => n !== undefined), after = head("retry-after"), date = after && !/^[\d.]+$/.test(after) ? Date.parse(after) : NaN, reset = Number(head("x-ratelimit-reset")), later = Number.isFinite(reset) && reset > now && reset < now + 40 * 86_400_000 ? reset - now : undefined;
  const wait = (Number.isFinite(date) ? Math.max(0, date - now) : span(after)) ?? delay ?? later;
  if (status === 401 || has(/api_key_invalid|api key not valid|invalid[ _]api[ _]key|api key expired/)) return { kind: "chave" };
  if (status === 402) return { kind: "credito" };
  if (status === 413 || (status === 400 || status === 422) && has(/context[ _]length|context window|too large|too long|maximum context|reduce the length|exceeds the maximum number of tokens|input token count/)) return { kind: "tamanho" };
  if (status === 429) {
    if (has(/request too large/)) return { kind: "tamanho" };
    const quotas = details.flatMap(d => Array.isArray(d?.violations) ? d.violations : []), daily = quotas.find(v => /perday/i.test(String(v?.quotaId)) && /request/i.test(String(v?.quotaId))), limit = count(String(daily?.quotaValue ?? ""));
    if (quotas.some(v => /perday/i.test(String(v?.quotaId))) || has(/per[ -]day|\brpd\b|\btpd\b|daily limit/)) {
      // Refused by the tokens of the day says nothing of the requests.
      const requests = !!daily || !has(/tokens per day|\btpd\b/), cap = limit ?? count(head("x-ratelimit-limit"));
      return { kind: "dia", wait, told: { [requests ? "day" : "dayTokens"]: { ...(requests && cap ? { limit: cap } : {}), left: 0, ...(wait ? { renewsAt: now + wait } : {}) } } };
    }
    return { kind: error?.metadata?.provider_code !== undefined || error?.metadata?.provider_name !== undefined ? "cheio" : "minuto", wait };
  }
  // A model that does not converse, or that the service no longer runs. The words of the service only choose ours.
  if ([400, 403, 422, 500, 503].includes(status) && has(/not a chat model|does(?: not|n't) support (?:chat|messages)|chat completions? (?:is |are )?not supported|not supported for (?:chat|generatecontent)/)) return { kind: "modelo", why: "ele não é um modelo de conversa." };
  if (status === 404 || status === 410 || has(/degraded function|cannot be invoked/) || (status === 400 || status === 403 || status === 422) && has(/model_not_found|model_decommissioned|decommissioned|model.{0,40}(?:not found|does not exist|no longer|not supported|not available|unavailable)|not a valid model|unsupported model/)) return { kind: "modelo" };
  if (status === 403) return { kind: "permissao" };
  return { kind: status === 408 || status >= 500 ? "fora" : "outro", wait };
}
