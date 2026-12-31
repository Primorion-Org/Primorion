/**
 * The Ollama: models that run on this computer, so nothing leaves it. Its own way is used, and not the one of the services, because the size of
 * the talk has to be told: with the usual one it cuts the beginning, where the rules are. A model of its cloud is not of this computer, and does not enter here.
 */
import { statfs } from "node:fs/promises";
import { freemem, homedir, totalmem } from "node:os";
import { cannotFit, pictureOf } from "./anexos.ts";
import { AiError, type TalkSettings } from "./keyed.ts";
import type { Model } from "./providers.ts";
import { about, answerOf, Broken, jsonOf, linesOf, messagesOf, textOf, wordsOf } from "./stream.ts";
import type { Talker, TalkQuestion, TalkReply } from "./talker.ts";
import type { Sight } from "./visao.ts";

export const OLLAMA = { id: "ollama", name: "Ollama", site: "https://ollama.com/download", port: 11434 } as const;
const GB = 1024 ** 3;
export type Fit = "bom" | "lento" | "nao";
/** By the memory only: an estimate, and never a lock. The model, the talk and a little more have to fit beside what the person has open. */
export function fitOf(size: number, memory: number): Fit { const need = size * 1.2 + GB; return need <= memory * 0.45 && size <= 6.5 * GB ? "bom" : need <= memory * 0.75 ? "lento" : "nao"; }
/** The ones that it offers to download. The sizes are the biggest ones of the official page, and the real one appears when the download begins. */
export const OFFERS: readonly Readonly<{ id: string; gb: number; about: string; from: string; on: string }>[] = [
  { id: "qwen3:1.7b", gb: 1.4, about: "Pequeno e rápido. Para perguntas simples.", from: "https://ollama.com/library/qwen3/tags", on: "2026-12-28" },
  { id: "qwen3:4b", gb: 2.5, about: "Pequeno, com respostas melhores.", from: "https://ollama.com/library/qwen3/tags", on: "2026-12-28" },
  { id: "qwen3:8b", gb: 5.2, about: "Médio. Pede um computador bom.", from: "https://ollama.com/library/qwen3/tags", on: "2026-12-28" },
  { id: "gemma4:e2b", gb: 7.5, about: "Do Google, feito para computadores comuns.", from: "https://ollama.com/library/gemma4/tags", on: "2026-12-28" },
  { id: "gemma4:12b", gb: 8, about: "Do Google, maior. Pede muita memória.", from: "https://ollama.com/library/gemma4/tags", on: "2026-12-28" },
];
type Local = Readonly<{ id: string; size: number; parameters: string; fit: Fit }>;
type Pull = { model: string; state: "baixando" | "pronto" | "parado" | "falhou"; done: number; total: number; text: string };
export type OllamaState = Readonly<{
  running: boolean; version: string; /** In use in the conversation. */ model: string | null; models: readonly Local[]; /** Downloaded, but not for conversation. They take room too. */ others: readonly Readonly<{ id: string; size: number }>[]; /** Models of its cloud, that do not run here. */ cloud: readonly string[]; recommended: string | null;
  memory: number; free: number; /** Of the disk of the person, or null. */ disk: number | null; offers: readonly Readonly<{ id: string; gb: number; about: string; fit: Fit; from: string; on: string; here: boolean }>[]; pull: Readonly<Pull> | null; site: string;
}>;
const LATE = 15 * 60_000;
/** Of a model whose `/api/show` says “vision” (docs.ollama.com/api/chat and docs.ollama.com/api-reference/show-model-details, 2026-12-29). They say no limit: these are ours, because each picture takes room of the memory and what does not fit cuts the beginning of the talk without a word. */
const SIGHT: Sight = { kinds: ["imagem"], way: "junto", many: 2, most: 2_500_000, side: 1280, types: ["image/png", "image/jpeg"] }, PICTURE = 2100;

export class Ollama {
  private readonly settings: TalkSettings;
  private readonly base: string;
  private readonly memory: () => Readonly<{ total: number; free: number }>;
  private readonly paused: () => boolean;
  private pulling: Pull | null = null;
  private abort: AbortController | null = null;
  private work: Promise<void> = Promise.resolve();
  /** `base` and `memory` are only for the tests. No route changes them. */
  constructor(o: Readonly<{ settings: TalkSettings; base?: string; memory?: () => Readonly<{ total: number; free: number }>; paused?: () => boolean }>) {
    this.settings = o.settings; this.base = o.base ?? `http://127.0.0.1:${OLLAMA.port}`; this.memory = o.memory ?? (() => ({ total: totalmem(), free: freemem() })); this.paused = o.paused ?? (() => false);
  }
  private async get(way: string, body?: object, ms = 4000): Promise<any> {
    const response = await fetch(`${this.base}${way}`, { ...(body ? { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } } : {}), redirect: "manual", signal: AbortSignal.timeout(ms) });
    if (!response.ok) throw new Broken(String(response.status)); return jsonOf(await textOf(response, 4 * 1024 * 1024));
  }
  /** Asked only with the screen of the AIs open. */
  async state(): Promise<OllamaState> {
    const { total, free } = this.memory(), saved = this.settings.of(OLLAMA.id).model; let version = "", tags: any = null;
    // Another program may use this door: only the Ollama says a version.
    try { version = String((await this.get("/api/version"))?.version ?? "").slice(0, 40); if (version) tags = await this.get("/api/tags"); } catch { version = ""; }
    // Chosen before the Primorion asked about pictures: it is asked now, once.
    if (version && saved && this.settings.of(OLLAMA.id).models[0]?.sees === undefined) { const now = await this.look(saved); if (now.sees !== undefined && this.settings.of(OLLAMA.id).model === saved) this.settings.set(OLLAMA.id, { models: [now] }); }
    const all: any[] = Array.isArray(tags?.models) ? tags.models.filter((m: any) => typeof m?.name === "string" && /^[\w./:@-]{1,200}$/.test(m.name)) : [], away = (m: any) => !!m.remote_host || !!m.remote_model || /[:-]cloud$/.test(m.name);
    const models = all.filter(m => !away(m) && !/embed|minilm|bge-/i.test(m.name)).map((m): Local => { const size = Number(m.size) || 0; return { id: m.name, size, parameters: String(m.details?.parameter_size ?? "").slice(0, 20), fit: fitOf(size, total) }; }).sort((a, b) => b.size - a.size);
    const others = all.filter(m => !away(m) && !models.some(x => x.id === m.name)).map(m => ({ id: String(m.name), size: Number(m.size) || 0 }));
    let disk: number | null = null; try { const d = await statfs(homedir()); disk = d.bavail * d.bsize; } catch { /* it is only not said */ }
    const here = (id: string) => models.some(m => m.id === id);
    return { running: !!version, version, model: saved, models, others, cloud: all.filter(away).map(m => m.name), recommended: models.find(m => m.fit === "bom")?.id ?? null, memory: total, free, disk, offers: OFFERS.map(o => ({ ...o, fit: fitOf(o.gb * 1e9, total), here: here(o.id) })), pull: this.pulling && { ...this.pulling }, site: OLLAMA.site };
  }
  /** Which one answers, or none. Any of the installed ones: the estimate only advises. */
  async choose(model: unknown): Promise<OllamaState> {
    if (model === null) { this.settings.set(OLLAMA.id, null); return this.state(); }
    const now = await this.state();
    if (!now.running) throw new AiError(409, "O Ollama está fechado. Abra o Ollama e tente de novo.");
    if (typeof model !== "string" || !now.models.some(m => m.id === model)) throw new AiError(400, now.cloud.includes(String(model)) ? "Este modelo roda na nuvem do Ollama, e não neste computador. Escolha um que esteja instalado aqui." : "Este modelo não está instalado.");
    this.settings.set(OLLAMA.id, { model, models: [await this.look(model)], tested: { at: Date.now(), ok: true, text: "" } });
    return this.state();
  }
  /** What the Ollama itself says of a model. `sees` stays unsaid when it did not answer, to be asked again. */
  private async look(model: string): Promise<Model> {
    let size: number | null = null, thinks = false, sees: boolean | undefined;
    try { const about = await this.get("/api/show", { model }, 10_000), info = Object.entries(about?.model_info ?? {}).find(([k]) => k.endsWith(".context_length"))?.[1], can: unknown[] = Array.isArray(about?.capabilities) ? about.capabilities : []; if (Number.isSafeInteger(info) && (info as number) > 0) size = info as number; thinks = can.includes("thinking") && !/gpt-oss/.test(model); sees = can.includes("vision"); } catch { /* the usual size serves */ }
    return { id: model, size, free: true, thinks, ...(sees === undefined ? {} : { sees }) };
  }
  /** Takes a downloaded model out of the disk, by the Ollama itself (DELETE /api/delete). Only one that its own list has. */
  async remove(model: unknown): Promise<OllamaState> {
    const now = await this.state();
    if (!now.running) throw new AiError(409, "O Ollama está fechado. Abra o Ollama e tente de novo.");
    if (typeof model !== "string" || ![...now.models, ...now.others].some(m => m.id === model)) throw new AiError(400, "Este modelo não está instalado.");
    if (this.pulling?.state === "baixando" && this.pulling.model === model) throw new AiError(409, "Este modelo ainda está sendo baixado. Pare o download antes.");
    let ok = false; try { const response = await fetch(`${this.base}/api/delete`, { method: "DELETE", redirect: "manual", signal: AbortSignal.timeout(30_000), headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model }) }); ok = response.ok || response.status === 404; void response.body?.cancel(); } catch { /* told below */ }
    if (!ok) throw new AiError(409, "O Ollama não conseguiu remover o modelo. Feche e abra o Ollama, e tente de novo.");
    if (this.settings.of(OLLAMA.id).model === model) this.settings.set(OLLAMA.id, null);
    if (this.pulling?.model === model) this.pulling = null;
    return this.state();
  }
  /** Downloads one of the offered models. It goes on with the screen closed, and stops with the program or with a click. What came already is used again. */
  async pull(model: unknown): Promise<OllamaState> {
    const offer = OFFERS.find(o => o.id === model); if (!offer) throw new AiError(400, "Escolha um modelo da lista.");
    if (this.paused()) throw new AiError(409, "Tudo está parado. Clique em “Voltar a trabalhar” antes de baixar.");
    if (this.pulling?.state === "baixando") throw new AiError(409, `Já estou baixando ${this.pulling.model}. Espere terminar, ou pare.`);
    const mine: Pull = this.pulling = { model: offer.id, state: "baixando", done: 0, total: 0, text: "" }, abort = this.abort = new AbortController();
    this.work = this.download(mine, abort).catch(() => { mine.state = "falhou"; mine.text = "O download falhou. Tente de novo."; });
    return this.state();
  }
  private async download(mine: Pull, abort: AbortController): Promise<void> {
    const layers = new Map<string, readonly [number, number]>(), fail = (text: string) => { mine.state = "falhou"; mine.text = text; }; let good = false, idle = setTimeout(() => abort.abort("parado"), 120_000);
    try {
      const response = await fetch(`${this.base}/api/pull`, { method: "POST", redirect: "manual", signal: abort.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: mine.model, stream: true }) });
      if (!response.ok) { void response.body?.cancel(); return fail("O Ollama não aceitou baixar este modelo. Atualize o Ollama e tente de novo."); }
      for await (const line of linesOf(response.body)) {
        clearTimeout(idle); idle = setTimeout(() => abort.abort("parado"), 120_000);
        const v = jsonOf(line); if (!v) continue;
        if (v.error) return fail(/space|disk/i.test(String(v.error)) ? "Faltou espaço no disco. Libere espaço e tente de novo." : /newer version/i.test(String(v.error)) ? "Este modelo pede um Ollama mais novo. Atualize o Ollama e tente de novo." : "O Ollama não conseguiu baixar. Confira a sua internet e tente de novo.");
        if (typeof v.digest === "string" && Number(v.total) > 0) { layers.set(v.digest, [Math.max(0, Number(v.completed) || 0), Number(v.total)]); const all = [...layers.values()]; mine.done = all.reduce((n, l) => n + l[0], 0); mine.total = all.reduce((n, l) => n + l[1], 0); }
        if (v.status === "success") good = true;
      }
      if (good) mine.state = "pronto"; else fail("O download parou antes do fim. Tente de novo: ele continua de onde parou.");
    } catch { if (abort.signal.aborted && abort.signal.reason !== "parado") { mine.state = "parado"; mine.text = "Você parou o download. O que já veio fica guardado."; } else fail("Perdi o contato com o Ollama. Confira se ele está aberto e tente de novo."); }
    finally { clearTimeout(idle); }
  }
  async stopPull(): Promise<void> { this.abort?.abort(); await this.work; }

  /** In tokens. More talk needs more memory, and a change makes the Ollama open the model again: so it is always the same for the same model. */
  private context(): number { const size = this.settings.of(OLLAMA.id).models[0]?.size ?? Infinity; return Math.min(this.memory().total >= 24 * GB ? 16_384 : this.memory().total >= 7 * GB ? 8192 : 4096, size); }
  talkers(): readonly Talker[] {
    const model = this.settings.of(OLLAMA.id).model;
    return !model ? [] : [{
      id: OLLAMA.id, name: OLLAMA.name, readsFolder: false, timeoutMs: LATE, mayKnow: () => true, available: () => ({ ready: true, reason: "" }),
      facts: () => ({ place: "computador", model, sentTo: "ao Ollama, neste computador", care: "Nada sai deste computador.", quota: null, knows: [] }),
      // The size of the context, less the answer, in letters.
      ...(this.settings.of(OLLAMA.id).models[0]?.sees ? { sees: SIGHT } : {}), room: pictures => Math.max(5000, (this.context() - 1700 - pictures * PICTURE) * 2.8), ask: q => this.answer(model, q),
    }];
  }
  private async answer(model: string, q: TalkQuestion): Promise<TalkReply> {
    const context = this.context(), messages = messagesOf(q.instructions, q.schema, q.talk), no = (detail: string): TalkReply => ({ outcome: "outro", detail, tokens: null }), closed = "O Ollama está fechado. Abra o Ollama neste computador e tente de novo.";
    const files = this.settings.of(OLLAMA.id).models[0]?.sees ? q.files ?? [] : [], pictures = files.flatMap(f => pictureOf(f, SIGHT) ?? []), last = messages.findLastIndex(m => m.role === "user");
    if (pictures.length < files.length) return no(cannotFit(files.find(f => !pictureOf(f, SIGHT))!.name, OLLAMA.name));
    // It would cut the beginning without a word.
    if (about(messages.reduce((n, m) => n + m.content.length, 0)) + pictures.length * PICTURE > context - 300) return no(pictures.length ? "Com a imagem, a conversa ficou grande demais para a memória que este modelo usa aqui. Envie menos imagens, comece outra conversa, ou escolha outra IA que lê imagem." : "A conversa ficou grande demais para este modelo. Comece outra conversa, ou escolha uma IA que aceite mais texto.");
    let loaded = false; try { loaded = ((await this.get("/api/ps"))?.models ?? []).some((m: any) => (m?.name ?? m?.model) === model); } catch { return no(closed); }
    if (!loaded) q.waits("carregando", null);
    const own = new AbortController(), stop = () => own.abort(); let late = false, raw = "", tokens: number | null = null, end = "", done = false, shown = 0, problem = "";
    if (q.signal.aborted) own.abort(); else q.signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(() => { late = true; own.abort(); }, q.timeoutMs);
    try {
      const response = await fetch(`${this.base}/api/chat`, { method: "POST", redirect: "manual", signal: own.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model, messages: pictures.length ? messages.map((m, i) => i === last ? { ...m, images: pictures.map(p => p.data) } : m) : messages, stream: true, ...(this.settings.of(OLLAMA.id).models[0]?.thinks ? { think: false } : {}), options: { num_ctx: context } }) });
      if (!response.ok) { const text = await textOf(response); return no(response.status === 404 ? `O modelo ${model} não está mais no Ollama. Escolha outro em Configurações, IAs.` : MEMORY.test(text) ? NO_MEMORY : "O Ollama não conseguiu responder. Feche e abra o Ollama, e tente de novo."); }
      for await (const line of linesOf(response.body)) {
        const v = jsonOf(line); if (!v) continue;
        if (v.error) { problem = MEMORY.test(String(v.error)) ? NO_MEMORY : "O Ollama parou no meio da resposta. Tente de novo."; break; }
        if (!loaded) { loaded = true; q.thinking(); }
        if (typeof v.message?.content === "string") raw += v.message.content;
        if (v.done) { done = true; end = String(v.done_reason ?? ""); const n = [v.prompt_eval_count, v.eval_count].filter(x => Number.isSafeInteger(x)) as number[]; tokens = n.length ? n.reduce((a, b) => a + b, 0) : null; break; }
        const now = Date.now(); if (raw && now - shown > 250) { shown = now; q.said(wordsOf(raw)); }
      }
      if (problem) return no(problem);
      if (!done) return no("A resposta parou no meio: o Ollama fechou. Abra de novo e tente outra vez.");
      if (!raw.trim()) return { outcome: "outro", detail: "O modelo respondeu sem nenhum texto. Tente de novo, ou escolha outro modelo.", tokens };
      return { outcome: "respondeu", answer: answerOf(raw, end === "length"), tokens };
    } catch { return late ? { outcome: "tempo", detail: "", tokens: null } : q.signal.aborted ? no("Interrompido.") : no(raw ? "A resposta parou no meio: o Ollama fechou. Abra de novo e tente outra vez." : closed); }
    finally { clearTimeout(timer); q.signal.removeEventListener("abort", stop); }
  }
}
const MEMORY = /requires more system memory|out of memory|not enough memory|insufficient memory/i, NO_MEMORY = "Falta memória para abrir este modelo. Feche outros programas, ou escolha um modelo menor.";
