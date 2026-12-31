/**
 * When a sound plays, decided in one place for the program and for every page. What was going on is compared with what is
 * going on now, in memory: a fact of before the Primorion opened never makes a sound. It looks after each request of a screen
 * and, only while something is working, every two seconds.
 */
import { SOUNDS, soundChoice, type Sound, type Volume } from "../catalog/sounds.ts";
import type { ChatMessage } from "../chat/chats.ts";
import type { Run, RunMessage } from "../core/runs/run-service.ts";
import type { Installing, Looking } from "../diagnostics/environment.ts";

/** `alone`: only when nobody has the Primorion in front, as an answer in a conversation. */
export type Ring = Readonly<{ sound: Sound; alone?: boolean }>;
/** One thing going on. `asks`: it stopped to wait for the person, without ending. `end`: how it ended, asked once; null makes no sound. */
export type Going = Readonly<{ id: string; asks?: boolean; end: () => Ring | null }>;
export type Order = Readonly<{ sound: Sound; volume: Volume; /** Not while the Primorion is in front. */ quiet: boolean; /** Asked by the person, in Configurações. */ now: boolean }>;
type Options = Readonly<{
  clock: () => number; going: () => readonly Going[]; settings: () => Readonly<Record<string, string | undefined>>;
  /** The desktop program plays it, also with the window hidden. Without it, one of the pages does. */ play?: ((order: Order) => void) | undefined; every?: number;
}>;
const WEIGHT: Readonly<Record<Sound, number>> = { precisa: 3, falhou: 2, terminou: 1 };
/** Things that happen this close are one occasion, and the page has this long to say again that it is in front. */
const TOGETHER = 4000, FRONT = 8000, FRESH = 30_000;

export class Sounds {
  private readonly options: Options;
  private seen = new Map<string, Going>();
  private told: Ring[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last: Readonly<{ at: number; weight: number }> = { at: -Infinity, weight: 0 };
  private front = -Infinity;
  private waiting: Readonly<{ id: number; sound: Sound; at: number }> | null = null;
  private count = 0;
  private closed = false;
  constructor(options: Options) { this.options = options; }

  /** Something may have begun or ended. */
  look(): void {
    if (this.closed) return;
    const now = new Map(this.options.going().map(g => [g.id, g]));
    for (const [id, g] of this.seen) if (!now.has(id)) { const ring = g.end(); if (ring) this.told.push(ring); }
    for (const [id, g] of now) if (g.asks && this.seen.has(id) && !this.seen.get(id)!.asks) this.told.push({ sound: "precisa" });
    this.seen = now;
    if (this.told.length) { const all = this.told; this.told = []; this.ring(all); }
    clearTimeout(this.timer);
    if (now.size) { this.timer = setTimeout(() => this.look(), this.options.every ?? 2000); this.timer.unref(); }
  }
  /** What ended without passing by `going`, as an answer that the page itself waited for. */
  tell(ring: Ring): void { if (!this.closed) this.ring([ring]); }
  private ring(all: readonly Ring[]): void {
    const choice = soundChoice(this.options.settings()), at = this.options.clock(), inFront = at - this.front < FRONT;
    if (!choice.on) return;
    const heard = all.filter(r => !choice.off.includes(r.sound) && !(inFront && (choice.quiet || r.alone))).sort((a, b) => WEIGHT[b.sound] - WEIGHT[a.sound])[0];
    if (!heard || (at - this.last.at < TOGETHER && WEIGHT[heard.sound] <= this.last.weight)) return;
    this.last = { at, weight: WEIGHT[heard.sound] };
    if (this.options.play) this.options.play({ sound: heard.sound, volume: choice.volume, quiet: choice.quiet || !!heard.alone, now: false });
    else this.waiting = { id: ++this.count, sound: heard.sound, at };
  }
  /** “Ouvir”. False: the page plays it. */
  hear(sound: Sound): boolean { if (!Object.hasOwn(SOUNDS, sound) || !this.options.play) return false; this.options.play({ sound, volume: soundChoice(this.options.settings()).volume, quiet: false, now: true }); return true; }
  /** A page in a browser says that the person is in it, or that they left. The window of the program is known by the program. */
  inFront(on: boolean): void { this.front = on ? this.options.clock() : -Infinity; }
  /** For the pages, when there is no program to play. */
  pending() { return this.waiting && this.options.clock() - this.waiting.at < FRESH ? this.waiting : null; }
  /** Of all the pages open, only the first that asks plays it. */
  take(id: number): boolean { if (this.pending()?.id !== id) return false; this.waiting = null; return true; }
  close(): void { this.closed = true; clearTimeout(this.timer); }
}

// --- What each thing says when it ends. The same as the notices of the corner, in src/ui/app/nova/activities.tsx. ---

/** The AI could not enter with the account: only the person solves it. */
const ACCOUNT = /sem conexão com a conta|não está conectad|entr(e|ar) na (sua )?conta|não ativad|falta ativar/i;
/** `waits`: what the run asks from the person, or null when nothing. */
export function ofRun(run: Pick<Run, "state" | "stopped" | "blockedReason">, waits: string | null): Ring | null {
  if (run.state === "COMPLETED") return { sound: "terminou" };
  if (run.state === "CANCELLED" || (run.state === "BLOCKED" && (run.stopped === "interrompida" || run.stopped === "negada"))) return null;
  // Without a reason it is a run of an older version, and the corner calls it a failure too.
  if (waits === "attention") return { sound: run.stopped === "limite" || ACCOUNT.test(run.blockedReason ?? "") ? "precisa" : "falhou" };
  return { sound: waits ? "precisa" : "terminou" };
}
/** The question about a result, in the screen of the request. */
export const ofTalk = (last: Pick<RunMessage, "author" | "body"> | undefined): Ring | null => !last || last.author === "voce" || /^Você interrompeu/.test(last.body) ? null : { sound: last.author === "ia" ? "terminou" : "falhou", alone: true };
/** Whoever waited this long probably looked at something else, even with the Primorion in front. */
const LONG_ANSWER = 15_000;
export function ofChat(last: Pick<ChatMessage, "author" | "state" | "questions" | "proposal" | "problem"> & Partial<Pick<ChatMessage, "ms">> | undefined): Ring | null {
  if (last?.author !== "ia" || last.state === "parada" || last.state === "respondendo") return null;
  const alone = (last.ms ?? 0) < LONG_ANSWER;
  if (last.state === "falhou") return last.problem?.kind === "fechado" ? null : { sound: ["conta", "limite"].includes(last.problem?.kind ?? "") ? "precisa" : "falhou", alone };
  return { sound: last.questions?.length || last.proposal ? "precisa" : "terminou", alone };
}
export const isInstalling = (now: Installing | null): boolean => !!now && ["running", "checking"].includes(now.state);
/** Null after it ended: cancelled by the person, or already seen. */
export const ofInstall = (now: Installing | null): Ring | null => !now || isInstalling(now) || now.kind === "logout" ? null : now.state === "failed" ? { sound: "falhou" } : now.restart ? { sound: "precisa" } : now.queue.length ? null : { sound: "terminou" };
export const ofProof = (proof: Looking["proofs"][number] | undefined): Ring | null => !proof || proof.running || proof.ok === null ? null : { sound: proof.ok ? "terminou" : proof.need === "login" ? "precisa" : "falhou" };
