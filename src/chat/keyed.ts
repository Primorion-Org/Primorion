/**
 * The AIs that only converse: the services by key and the Ollama of this computer. What the person set for each one, the test and who
 * answers. A key goes only in the header, only to the closed address of its service, and never to a screen, a file in the clear or an error.
 * No service enters in the place of another by itself, and none of them opens a folder or changes something.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AiKeys } from "../integrations/keys.ts";
import { SecretError } from "../integrations/mcp/secrets.ts";
import { clockAt, nextDay, type Quota, type QuotaView } from "../integrations/quota.ts";
import { cannotFit, pictureOf } from "./anexos.ts";
import { bestOf, KEYED, modelsOf, readsImages, type KeyedAi, type Model } from "./providers.ts";
import { about, answerOf, Broken, groqTold, jsonOf, linesOf, messagesOf, refusalOf, textOf, withPictures, wordsOf, type Refusal } from "./stream.ts";
import type { Talker, TalkQuestion, TalkReply } from "./talker.ts";
import type { Sight } from "./visao.ts";

export class AiError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
type Tested = Readonly<{ at: number; ok: boolean; text: string }>;
type Bad = Readonly<{ at: number; why: string }>;
/** `proven`: the models that already answered here. `bad`: the ones that did not, out of the way for some days. `gone`: a service that left, still to be told. */
type Kept = { model: string | null; models: readonly Model[]; tested: Tested | null; knows: string[]; proven: string[]; bad: Readonly<Record<string, Bad>>; gone?: boolean };
/** How long a model that did not answer stays out of the way. */
export const AWAY = 3 * 86_400_000;
export type KeyedState = Readonly<{ id: string; saved: boolean; ready: boolean; model: string | null; /** Without the ones that did not answer: proven and recommended first. */ models: readonly Model[]; proven: readonly string[]; bad: readonly Readonly<{ id: string; why: string }>[]; /** The next one to try. */ offer: string | null; /** What went wrong with the model that was just asked for. Only in the answer of that test. */ failed?: string; recommended: string | null; tested: Tested | null; /** The projects whose digest may go to it. */ knows: readonly string[]; quota: QuotaView }>;

/** `dead`: the fault is of the model, in words. `closed`: the service did not let the key in. Only between the pieces of here. */
type Mark = { dead?: string; closed?: boolean };
type Asked = TalkReply & Mark;
/** What the person set, in one file beside the data. Never a key. */
export class TalkSettings {
  private readonly file: string | null;
  private readonly all: Map<string, Kept>;
  constructor(file: string | null) {
    this.file = file; let kept: any = null;
    if (file) try { kept = JSON.parse(readFileSync(file, "utf8")); } catch { /* the first time */ }
    const names = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    this.all = new Map(Object.entries(kept?.schema === 1 && kept.all && typeof kept.all === "object" ? kept.all as Record<string, any> : {}).map(([id, k]) => [id, {
      model: typeof k?.model === "string" ? k.model : null, models: Array.isArray(k?.models) ? k.models.filter((m: any) => typeof m?.id === "string") : [], tested: typeof k?.tested?.at === "number" ? k.tested : null, knows: names(k?.knows), proven: names(k?.proven), gone: k?.gone === true,
      bad: Object.fromEntries(Object.entries(k?.bad && typeof k.bad === "object" ? k.bad as Record<string, any> : {}).filter(([, b]) => typeof b?.at === "number" && typeof b?.why === "string")) as Record<string, Bad>,
    }]));
  }
  of(id: string): Readonly<Kept> { return this.all.get(id) ?? { model: null, models: [], tested: null, knows: [], proven: [], bad: {} }; }
  set(id: string, patch: Partial<Kept> | null): void {
    if (patch) this.all.set(id, { ...this.of(id), ...patch }); else this.all.delete(id);
    if (!this.file) return;
    mkdirSync(path.dirname(this.file), { recursive: true }); const fresh = `${this.file}.novo`;
    writeFileSync(fresh, JSON.stringify({ schema: 1, all: Object.fromEntries(this.all) }, null, 1)); renameSync(fresh, this.file);
  }
}

/** The most that it waits by itself for the limit of the minute, in one message. */
const PATIENCE = 90_000, ANSWER = 1200, SILENCE = 90_000;
/** A signal with a time, and what happened: the person, the time or neither. */
function limited(signal: AbortSignal, ms: number) {
  const own = new AbortController(), stop = () => own.abort(); let late = false, timer = setTimeout(() => { late = true; own.abort(); }, ms);
  if (signal.aborted) own.abort(); else signal.addEventListener("abort", stop, { once: true });
  return { signal: own.signal, late: () => late, again: (more: number) => { clearTimeout(timer); timer = setTimeout(() => { late = true; own.abort(); }, more); }, end: () => { clearTimeout(timer); signal.removeEventListener("abort", stop); } };
}
export const pause = (ms: number, signal: AbortSignal) => new Promise<void>(done => { if (signal.aborted) return done(); const end = () => { clearTimeout(t); signal.removeEventListener("abort", end); done(); }, t = setTimeout(end, ms); signal.addEventListener("abort", end, { once: true }); });

export class KeyedAis {
  private readonly keys: AiKeys;
  readonly settings: TalkSettings;
  readonly quota: Quota;
  private readonly clock: () => number;
  private readonly paused: () => boolean;
  private readonly list: readonly KeyedAi[];
  private readonly wait: typeof pause;
  private readonly testing = new Map<string, AbortController>();
  private ending = new AbortController();
  private readonly working = new Set<Promise<unknown>>();
  /** `list` is only for the tests, that put the addresses in this computer. No route changes it. */
  constructor(o: Readonly<{ keys: AiKeys; settings: TalkSettings; quota: Quota; clock?: () => number; paused?: () => boolean; list?: readonly KeyedAi[]; wait?: typeof pause }>) {
    this.keys = o.keys; this.settings = o.settings; this.quota = o.quota; this.clock = o.clock ?? Date.now; this.paused = o.paused ?? (() => false); this.list = o.list ?? KEYED; this.wait = o.wait ?? pause;
    this.retire();
  }
  /** The OpenRouter left the program: its key leaves the safe when the program opens, and that is told until the person sees it. */
  private retire(): void {
    if (!this.keys.has("openrouter")) return;
    this.keys.forget("openrouter"); this.settings.set("openrouter", null); this.settings.set("openrouter", { gone: true });
  }
  /** Whether there is something to tell of a service that left. */
  left(): boolean { return this.settings.of("openrouter").gone === true; }
  seenLeft(): void { this.settings.set("openrouter", null); }
  private ai(id: string): KeyedAi { return this.list.find(k => k.id === id) ?? (() => { throw new AiError(404, "Este serviço não existe aqui."); })(); }
  private away(id: string): Readonly<Record<string, Bad>> { return Object.fromEntries(Object.entries(this.settings.of(id).bad).filter(([, b]) => this.clock() - b.at < AWAY)); }
  /** The proven ones, then our recommended, then the rest as the list came. Without the ones that did not answer. */
  private usable(ai: KeyedAi, models: readonly Model[]): readonly Model[] {
    const { proven } = this.settings.of(ai.id), bad = this.away(ai.id), rank = (m: Model) => proven.includes(m.id) ? 0 : ai.recommended.includes(m.id) ? 1 + ai.recommended.indexOf(m.id) : 99;
    return models.filter(m => !bad[m.id]).sort((a, b) => rank(a) - rank(b));
  }
  /** What to try next: a recommended one, a proven one, a free one, any. Never the one in use nor the one that just failed. */
  private next(ai: KeyedAi, usable: readonly Model[], not: readonly (string | null)[]): string | null {
    const open = usable.filter(m => !not.includes(m.id));
    return bestOf(ai, open) ?? (open.find(m => this.settings.of(ai.id).proven.includes(m.id)) ?? open.find(m => m.free !== false) ?? open[0])?.id ?? null;
  }
  state(id: string): KeyedState {
    const ai = this.ai(id), k = this.settings.of(id), saved = this.keys.has(id), models = this.usable(ai, k.models), model = k.model && !this.away(id)[k.model] ? k.model : null, ready = saved && !!model && k.tested?.ok === true;
    return { id, saved, ready, model, models, proven: k.proven, bad: Object.entries(this.away(id)).map(([model, b]) => ({ id: model, why: b.why })), offer: ready ? null : this.next(ai, models, [model]), recommended: bestOf(ai, models), tested: k.tested, knows: k.knows, quota: this.quota.view(id, ai) };
  }
  /** The person wants to try one again before its days. */
  retry(id: string, model: unknown): KeyedState {
    this.ai(id); const { bad } = this.settings.of(id);
    this.settings.set(id, { bad: Object.fromEntries(Object.entries(bad).filter(([m]) => m !== model)) }); return this.state(id);
  }
  private drop(id: string, model: string, why: string): void { const k = this.settings.of(id); this.settings.set(id, { bad: { ...this.away(id), [model]: { at: this.clock(), why } }, proven: k.proven.filter(m => m !== model) }); }
  private prove(id: string, model: string): void { const { proven, bad } = this.settings.of(id); if (!proven.includes(model) || bad[model]) this.settings.set(id, { proven: [...new Set([model, ...proven])].slice(0, 30), bad: Object.fromEntries(Object.entries(bad).filter(([m]) => m !== model)) }); }
  states(): readonly KeyedState[] { return this.list.map(k => this.state(k.id)); }

  // --- What the person does ---

  /** Keeps the key and the model, and tests. A key that the service refuses is not kept, and the one of before stays. */
  async connect(id: string, input: Readonly<{ key?: unknown; model?: unknown }>, signal: AbortSignal): Promise<KeyedState> {
    const ai = this.ai(id), typed = typeof input.key === "string" ? input.key.trim() : "", model = input.model;
    if (typed && !/^[\x21-\x7e]{16,400}$/.test(typed)) throw new AiError(400, "Isto não parece uma chave. Copie de novo na página do serviço, sem espaços.");
    if (typed && ai.prefix && !typed.startsWith(ai.prefix)) { const other = this.list.find(k => k.prefix && k.prefix !== ai.prefix && typed.startsWith(k.prefix)); if (other) throw new AiError(400, `Esta chave parece ser de outro serviço: ${other.name}.`); }
    if (!typed && !this.keys.has(id)) throw new AiError(400, "Cole a chave do serviço.");
    if (model !== undefined && (typeof model !== "string" || !this.settings.of(id).models.some(m => m.id === model))) throw new AiError(400, "Escolha um modelo da lista.");
    return this.test(id, typed || null, model as string | undefined, signal);
  }
  /** One question of a few words, because the list of models alone does not prove the key in all of them. It uses one request of the quota, and the screen says so. */
  async test(id: string, typed: string | null, model: string | undefined, gone: AbortSignal): Promise<KeyedState> {
    const ai = this.ai(id);
    if (this.paused()) throw new AiError(409, "Tudo está parado. Clique em “Voltar a trabalhar” antes de testar.");
    if (this.testing.has(id)) throw new AiError(409, "Este serviço já está sendo testado. Espere terminar.");
    if (!typed && !this.keys.has(id)) throw new AiError(409, "Falta a chave deste serviço.");
    const abort = new AbortController(), stop = () => abort.abort(); gone.addEventListener("abort", stop, { once: true }); this.testing.set(id, abort);
    const all = (async () => {
      const key = typed ?? await this.opened(id), found = await this.models(ai, key, abort.signal), before = this.settings.of(id);
      if (abort.signal.aborted) throw new AiError(409, "O teste foi interrompido.");
      const refused = typeof found === "string";
      const models = refused ? before.models : found, usable = this.usable(ai, models), wanted = model ?? before.model;
      const chosen = wanted && usable.some(m => m.id === wanted) ? wanted : this.next(ai, usable, []);
      let problem = refused ? found : !models.length ? `A lista de modelos ${ai.name} veio vazia. Tente mais tarde.` : chosen ? "" : "Nenhum modelo desta lista respondeu nos últimos dias. Tente de novo um deles, ou tente mais tarde.", dead = "";
      // What the service had said was about the other key or the other model.
      if (!problem && (typed || chosen !== before.model)) this.quota.forgetTold(id);
      if (!problem) {
        const reply = await this.ask(ai, key, chosen!, { messages: [{ role: "user", content: "Responda só com a palavra: pronto" }], letters: 40, signal: abort.signal, timeoutMs: 60_000, said: () => {}, waits: () => {}, thinking: () => {}, patience: 0 });
        if (reply.outcome !== "respondeu") {
          problem = reply.outcome === "tempo" ? "O serviço não respondeu a tempo. Tente de novo, ou escolha outro modelo." : reply.detail;
          // A key that already answered and is refused only for this model: it is the model that is closed to it.
          dead = reply.dead ?? (reply.closed && !typed && before.proven.length ? "o serviço não libera este modelo para a sua chave." : "");
        }
      }
      if (abort.signal.aborted) throw new AiError(409, "O teste foi interrompido.");
      // A new key that is refused is not kept. Any other problem is of the moment: the key stays, to test again.
      if (typed && problem === WORDS.key(ai)) throw new AiError(400, problem);
      if (typed) { try { await this.keys.keep(id, typed); } catch (e) { throw e instanceof SecretError ? new AiError(409, e.message) : e; } }
      if (dead) this.drop(id, chosen!, dead);
      // Only a model that answered takes the place of one that was answering.
      const stays = !!problem && !typed && !refused && before.tested?.ok === true && !!before.model && chosen !== before.model;
      if (stays) this.settings.set(id, { models });
      else this.settings.set(id, { model: dead ? null : chosen ?? before.model, models, tested: { at: this.clock(), ok: !problem, text: dead ? `${chosen} não respondeu: ${dead}` : problem } });
      if (!problem) this.prove(id, chosen!);
      const now = this.state(id);
      return !problem || !chosen ? now : { ...now, failed: `${chosen} não respondeu: ${dead || problem}`, offer: this.next(ai, now.models, [chosen, now.ready ? now.model : null]) };
    })();
    this.working.add(all);
    try { return await all; } finally { this.working.delete(all); this.testing.delete(id); gone.removeEventListener("abort", stop); }
  }
  /** The key, the model and the permissions leave. What was used today stays counted, because the service counts it too. */
  async remove(id: string): Promise<KeyedState> { this.ai(id); this.testing.get(id)?.abort(); await Promise.allSettled(this.working); this.keys.forget(id); this.settings.set(id, null); this.quota.forgetTold(id); return this.state(id); }
  /** The yes for one project and one service. */
  allow(id: string, projectId: string, yes: boolean): KeyedState {
    this.ai(id); if (yes && !this.keys.has(id)) throw new AiError(409, "Conecte o serviço antes.");
    const { knows } = this.settings.of(id); this.settings.set(id, { knows: yes ? [...new Set([...knows, projectId])] : knows.filter(p => p !== projectId) }); return this.state(id);
  }
  /** “Parar os agentes” and the end of the program. The conversations are stopped by who has them. */
  async stop(): Promise<void> { this.ending.abort(); this.ending = new AbortController(); for (const a of this.testing.values()) a.abort(); await Promise.allSettled(this.working); }

  private async opened(id: string): Promise<string> { try { return await this.keys.key(id); } catch (e) { throw e instanceof SecretError ? new AiError(409, e.message) : e; } }

  // --- Who answers ---

  talkers(): readonly Talker[] {
    return this.list.filter(ai => this.keys.has(ai.id)).map((ai): Talker => ({
      id: ai.id, name: ai.name, readsFolder: false,
      mayKnow: project => this.settings.of(ai.id).knows.includes(project.id),
      available: () => { const s = this.state(ai.id); return s.ready ? { ready: true, reason: "" } : { ready: false, reason: s.tested?.text || `Falta testar ${ai.name}, em Configurações, IAs.` }; },
      facts: () => { const s = this.state(ai.id); return { place: "chave", model: s.model ?? "", sentTo: ai.sentTo, care: ai.care, quota: s.quota, knows: s.knows }; },
      ...(this.sight(ai) ? { sees: this.sight(ai)! } : {}),
      // The rules, the talk, the pictures and the answer have to fit in the model and in the limit of the minute.
      room: pictures => { const s = this.settings.of(ai.id), size = Math.min(s.models.find(m => m.id === s.model)?.size ?? Infinity, ai.limits.minuteTokens ?? Infinity); return size === Infinity ? Infinity : Math.max(6000, (size - ANSWER - 700 - pictures * ai.images.tokens) * 3); },
      ask: q => this.answer(ai, q),
    }));
  }
  /** Pictures only when the model in use reads them. No PDF: the pages of the way of the OpenAI do not say that it goes. */
  private sight(ai: KeyedAi): Sight | null { const { model, models } = this.settings.of(ai.id); return model && readsImages(ai, model, models) ? { kinds: ["imagem"], way: "junto", many: ai.images.many, most: ai.images.most } : null; }
  private async answer(ai: KeyedAi, q: TalkQuestion): Promise<Asked> {
    const model = this.settings.of(ai.id).model;
    if (!model) return { outcome: "outro", detail: `Escolha um modelo ${ai.name} em Configurações, IAs.`, tokens: null };
    let key: string; try { key = await this.keys.key(ai.id); } catch (e) { if (e instanceof SecretError) return { outcome: "conta", detail: e.message, tokens: null }; throw e; }
    const messages = messagesOf(q.instructions, q.schema, q.talk), sight = this.sight(ai), files = sight ? q.files ?? [] : [], pictures = files.flatMap(f => pictureOf(f, sight!) ?? []);
    if (pictures.length < files.length) return { outcome: "outro", detail: cannotFit(files.find(f => !pictureOf(f, sight!))!.name, ai.name), tokens: null };
    const reply = await this.ask(ai, key, model, { messages: withPictures(messages, pictures), pictures: pictures.length, letters: messages.reduce((n, m) => n + m.content.length, 0), signal: q.signal, timeoutMs: q.timeoutMs, said: q.said, waits: q.waits, thinking: q.thinking, patience: PATIENCE });
    if (reply.outcome === "respondeu") this.prove(ai.id, model);
    else if (reply.dead) { this.drop(ai.id, model, reply.dead); this.settings.set(ai.id, { tested: { at: this.clock(), ok: false, text: `${model} não respondeu: ${reply.dead} Escolha outro em Configurações, IAs.` } }); }
    return reply;
  }

  /** The list of models of the service, or what went wrong, in words. */
  private async models(ai: KeyedAi, key: string, signal: AbortSignal): Promise<readonly Model[] | string> {
    const time = limited(signal, 20_000);
    try {
      const response = await fetch(`${ai.base}/models`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, redirect: "manual", signal: time.signal });
      if (!response.ok) return this.told(ai, "", refusalOf(response.status, response.headers, await textOf(response), this.clock())).detail;
      const json = jsonOf(await textOf(response, 8 * 1024 * 1024)), list = Array.isArray(json) ? json : json?.data;
      return Array.isArray(list) ? modelsOf(ai, list) : WORDS.odd(ai);
    } catch { return time.late() ? WORDS.late(ai) : WORDS.net(ai); } finally { time.end(); }
  }

  private async ask(ai: KeyedAi, key: string, model: string, q: Readonly<{ messages: object[]; letters: number; patience: number; pictures?: number }> & Pick<TalkQuestion, "signal" | "timeoutMs" | "said" | "waits" | "thinking">): Promise<Asked> {
    const pictures = q.pictures ?? 0, need = about(q.letters) + pictures * ai.images.tokens + (q.letters > 1000 ? ANSWER : 20), until = this.clock() + q.timeoutMs; let left = q.patience, usage = true, busy = 0, again = 0;
    const gone: TalkReply = { outcome: "outro", detail: "Interrompido.", tokens: null }, fail = (outcome: "limite" | "conta" | "outro", detail: string): TalkReply => ({ outcome, detail, tokens: null });
    /** False when it is more than the person should wait. */
    const hold = async (to: number): Promise<boolean> => {
      const ms = to - this.clock(); if (ms > left || to >= until) return false;
      if (ms > 0) { left -= ms; q.waits("espera", to); await this.wait(ms, q.signal); } q.thinking(); return true;
    };
    for (;;) {
      if (q.signal.aborted) return gone;
      const may = this.quota.may(ai.id, ai, need);
      if (!may.go) {
        if (may.why === "tamanho") return fail("outro", `${pictures ? WORDS.bigPicture : WORDS.big} ${may.text}`);
        if (may.why === "dia") return fail("limite", `${ai.name}: ${may.text}`);
        if (!await hold(may.until)) return fail("limite", WORDS.minute(ai, may.until, this.clock()));
        continue;
      }
      const time = limited(q.signal, Math.min(SILENCE, Math.max(1, until - this.clock())));
      try {
        const response = await fetch(`${ai.base}/chat/completions`, { method: "POST", redirect: "manual", signal: time.signal, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify({ model, messages: q.messages, stream: true, ...(usage ? { stream_options: { include_usage: true } } : {}) }) });
        const told = groqTold(response.headers, this.clock());
        if (!response.ok) {
          const body = await textOf(response);
          // Not all of them know this field. Without it, the number of tokens may not come.
          if (usage && [400, 422].includes(response.status) && /stream_options|include_usage/i.test(body)) { usage = false; continue; }
          // It is about the picture, and not about the model: that one goes on serving for words.
          if (pictures && [400, 415, 422].includes(response.status) && /image|vision|multimodal|modalit|content must be a string/i.test(body)) return fail("outro", WORDS.picture(ai, model));
          const no = refusalOf(response.status, response.headers, body, this.clock());
          // The end of the day only closes the door when it is known when it opens again. Where the day has an hour to turn, the seconds that come with the refusal are of another limit.
          const spent = no.told && Object.fromEntries(Object.entries(no.told).flatMap(([k, p]) => { const renewsAt = ai.zone ? nextDay(this.clock(), ai.zone) : p.renewsAt; return renewsAt ? [[k, { ...p, renewsAt }]] : []; }));
          this.quota.told(ai.id, ai, { ...told, ...spent });
          if ((no.kind === "minuto" || no.kind === "cheio") && q.patience) {
            const to = this.clock() + Math.max(1000, no.wait ?? 15_000 * ++busy);
            if (busy <= 3 && ++again <= 5 && await hold(to)) continue;
            return fail("limite", no.kind === "cheio" ? WORDS.full(ai) : WORDS.minute(ai, to, this.clock()));
          }
          return pictures && no.kind === "tamanho" ? fail("outro", WORDS.bigPicture) : this.told(ai, model, no);
        }
        return await this.receive(ai, key, response, need, time, until, q, told);
      } catch (e) {
        if (q.signal.aborted) return gone;
        if (time.late()) return this.clock() >= until ? { outcome: "tempo", detail: "", tokens: null } : fail("outro", WORDS.late(ai));
        return fail("outro", e instanceof Broken ? WORDS.odd(ai) : WORDS.net(ai));
      } finally { time.end(); }
    }
  }
  private async receive(ai: KeyedAi, key: string, response: Response, need: number, time: ReturnType<typeof limited>, until: number, q: Pick<TalkQuestion, "said" | "signal" | "thinking">, told: ReturnType<typeof groqTold>): Promise<Asked> {
    const hide = (text: string) => text.replaceAll(key, "[REDIGIDO]"), kind = response.headers.get("content-type") ?? "";
    let raw = "", tokens: number | null = null, end = "", closed = false, odd = 0, some = false, shown = 0, stopped: Refusal | null = null, cut = false;
    const take = (json: any) => {
      if (json?.error) { stopped = refusalOf(Number(json.error.code) || 500, new Headers(), JSON.stringify(json), this.clock()); return; }
      const choice = json?.choices?.[0], piece = choice?.delta?.content ?? choice?.message?.content, usage = json?.usage ?? json?.x_groq?.usage;
      if (typeof piece === "string") raw += piece; some ||= !!choice;
      if (typeof choice?.finish_reason === "string") end = choice.finish_reason;
      if (Number.isSafeInteger(usage?.total_tokens) && usage.total_tokens >= 0) tokens = usage.total_tokens;
    };
    try {
      if (/application\/json/i.test(kind)) { take(jsonOf(await textOf(response, 4 * 1024 * 1024))); closed = some; }
      else for await (const line of linesOf(response.body)) {
        time.again(Math.min(SILENCE, Math.max(1, until - this.clock())));
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim(); if (data === "[DONE]") { closed = true; break; }
        const json = jsonOf(data); if (!json) { odd++; continue; }
        take(json); if (stopped) break;
        const now = Date.now(); if (raw && now - shown > 250) { shown = now; q.said(hide(wordsOf(raw))); }
      }
    } catch (e) {
      // Counted all the same: the service counts what it began to answer.
      if (q.signal.aborted || time.late() || e instanceof Broken) { this.quota.used(ai.id, ai, tokens, need); this.quota.told(ai.id, ai, told); throw e; }
      cut = true;
    }
    this.quota.used(ai.id, ai, tokens, need); this.quota.told(ai.id, ai, told);
    if (stopped) return { ...this.told(ai, this.settings.of(ai.id).model ?? "", stopped), tokens };
    if (cut || !closed && !end) return { outcome: "outro", detail: some || raw ? "A resposta parou no meio: a conexão com o serviço caiu. Tente de novo." : WORDS.odd(ai), tokens };
    if (!raw.trim()) return { outcome: "outro", detail: odd ? WORDS.odd(ai) : /content_filter|safety/i.test(end) ? "O serviço não quis responder a esta mensagem, pela regra dele." : end === "length" ? "O modelo gastou todo o espaço pensando e não respondeu. Tente de novo, ou escolha outro modelo." : "A IA respondeu sem nenhum texto. Tente de novo.", tokens };
    return { outcome: "respondeu", answer: answerOf(hide(raw), end === "length"), tokens };
  }
  /** A refusal in words for the person. */
  private told(ai: KeyedAi, model: string, no: Refusal): Extract<TalkReply, { detail: string }> & Mark {
    const now = this.clock(), say = (outcome: "limite" | "conta" | "outro", detail: string) => ({ outcome, detail, tokens: null });
    switch (no.kind) {
      case "chave": return say("conta", WORDS.key(ai));
      case "permissao": return { ...say("conta", `${ai.name} não deixou esta chave ser usada. Confira a chave e a conta na página do serviço.`), closed: true };
      case "credito": return say("limite", `Acabou o crédito ou a cota desta chave. Confira a conta na página do serviço: ${ai.name}.`);
      case "dia": return say("limite", `${ai.name}: acabou o limite de hoje. ${ai.zone ? `Renova ${ai.renews}.` : no.wait ? `Renova ${clockAt(now + no.wait, now)}.` : "O serviço não informou quando renova."} Você pode esperar ou escolher outra IA.`);
      case "minuto": return say("limite", WORDS.minute(ai, now + (no.wait ?? 60_000), now));
      case "cheio": return say("limite", WORDS.full(ai));
      case "modelo": return { ...say("outro", `O modelo${model ? ` ${model}` : ""} não está mais disponível. Escolha outro em Configurações, IAs.`), dead: no.why ?? "o serviço diz que ele não existe ou não está disponível." };
      case "tamanho": return say("outro", WORDS.big);
      case "desvio": return say("outro", "O serviço mandou a mensagem para outro endereço. Por segurança, o Primorion parou, e a sua chave não foi para lá.");
      case "fora": return say("outro", `${ai.name} está com problema agora. Tente em alguns minutos, ou escolha outra IA.`);
      default: return say("outro", `${ai.name} não aceitou o pedido. Teste de novo em Configurações, IAs, ou escolha outro modelo.`);
    }
  }
}
const WORDS = {
  key: (ai: KeyedAi) => `A chave não foi aceita: ${ai.name}. Crie outra na página do serviço e cole de novo.`,
  net: (ai: KeyedAi) => `Não consegui falar com o serviço: ${ai.name}. Confira a sua internet e tente de novo.`,
  late: (ai: KeyedAi) => `O serviço demorou demais para responder: ${ai.name}. Tente de novo, ou escolha outro modelo.`,
  odd: (ai: KeyedAi) => `O serviço respondeu algo que não dá para ler: ${ai.name}. Tente em alguns minutos.`,
  full: (ai: KeyedAi) => `Este modelo está muito procurado agora: ${ai.name}. Tente em alguns minutos, ou escolha outro modelo.`,
  minute: (ai: KeyedAi, until: number, now: number) => `${ai.name}: chegou ao limite por minuto. Tente ${until - now < 3_600_000 ? `em ${until - now <= 90_000 ? `${Math.max(1, Math.ceil((until - now) / 1000))} s` : `${Math.ceil((until - now) / 60_000)} min`}` : clockAt(until, now)}.`,
  picture: (ai: KeyedAi, model: string) => `O modelo ${model} não aceitou a imagem: ${ai.name}. Responda com outra IA que lê imagem, ou pergunte de novo sem ela.`,
  bigPicture: "Com a imagem, a mensagem ficou grande demais para esta IA. Envie menos imagens, comece outra conversa, ou escolha outra IA que lê imagem.",
  big: "A conversa ficou grande demais para esta IA. Comece outra conversa, ou escolha uma IA que aceite mais texto.",
} as const;
