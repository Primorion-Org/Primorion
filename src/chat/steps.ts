/**
 * What an AI is doing while the answer does not come, in simple words and only what is true.
 * The Codex, the Gemini, the opencode and (with `stream-json`) the Claude Code write each step as they go, and the supervisor keeps it in a file of a folder of its own.
 * Here that file is only read: how the programs are started, which is what each activation proves, does not change.
 * Without the file, nothing is said. A step is never guessed.
 */
import { open, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { wordsOf } from "./stream.ts";

/** `text`: what it does now. `raw`: the answer so far. `piece`: one more piece of the answer, which `fresh` begins again. Null: nothing to say. */
export type Heard = Readonly<{ text?: string; raw?: string; piece?: string; fresh?: boolean }> | null;
const LOOKS = "Olhando as pastas do projeto", SEARCHES = "Procurando no projeto", THINKS = "Pensando na resposta";
const named = (file: unknown): string => { const name = typeof file === "string" ? file.replace(/["']/g, "").split(/[\\/]/).filter(Boolean).at(-1) ?? "" : ""; return /^[\p{L}\p{N}_.@()[\] -]{1,60}$/u.test(name) && /[\p{L}\p{N}]/u.test(name) ? name : ""; };
const reading = (file: unknown) => { const name = named(file); return `Lendo ${name || "arquivos do projeto"}`; };
/** Only words that a person reads. The rest of a pattern is for programs. */
const seeking = (what: unknown) => typeof what === "string" && /^[\p{L}\p{N}_ -]{2,40}$/u.test(what) ? `Procurando “${what}” no projeto` : SEARCHES;

/** The first thing that a command does. What is not known is said as it is: it looked at something. */
export function commandStep(command: unknown): string {
  const whole = (Array.isArray(command) ? command.join(" ") : typeof command === "string" ? command : "").slice(0, 2000).trim(), inside = /^\S*sh\s+-\w*c\s+(["']?)([\s\S]*?)\1$/.exec(whole)?.[2] ?? whole;
  for (const part of inside.replace(/\\(["'])/g, "$1").split(/&&|\|\||[;|\n](?![^"']*["'](?:\s|$))/)) {
    const words = [...part.trim().matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(m => m[1] ?? m[2] ?? m[3]!), name = words[0]?.split("/").at(-1) ?? "", rest: string[] = [];
    if (!name || ["cd", "pwd", "echo", "printf", "set", "true"].includes(name)) continue;
    const valued = ["head", "tail"].includes(name) ? /^-[nc]$/ : ["rg", "grep", "egrep", "ag"].includes(name) ? /^(?:-[gABCmt]|--glob|--type|--max-count)$/ : null;
    for (let i = 1; i < words.length; i++) if (/^-./.test(words[i]!)) { if (valued?.test(words[i]!)) i++; } else if (!/^\d*[<>]/.test(words[i]!)) rest.push(words[i]!);
    if (["rg", "grep", "egrep", "ag"].includes(name)) return words.includes("--files") ? LOOKS : seeking(rest[0]);
    if (["cat", "sed", "head", "tail", "nl", "less", "more", "bat", "wc"].includes(name)) return reading((name === "sed" ? rest.slice(1) : rest).at(-1));
    if (["ls", "find", "tree", "du", "stat", "fd"].includes(name)) return LOOKS;
    if (name === "git") return "Vendo o histórico do projeto";
    return "Conferindo o projeto";
  }
  return LOOKS;
}
/** The tools of the ones that have no commands, by what the name says that they do. */
function toolStep(tool: unknown, given: unknown): string | null {
  const name = String(tool ?? "").toLowerCase(), has = given && typeof given === "object" ? given as Record<string, unknown> : {}, first = (keys: RegExp) => Object.entries(has).find(([k, v]) => keys.test(k) && typeof v === "string")?.[1];
  if (/command|shell|bash/.test(name)) return commandStep(first(/command/i));
  if (/grep|search|find|glob/.test(name)) return /glob|dir/.test(name) ? LOOKS : seeking(first(/pattern|query/i));
  if (/list|dir/.test(name)) return LOOKS;
  return /read|view|open/.test(name) ? reading(first(/path|file/i)) : null;
}
/** One line of what the programs write, in the form of any of them. */
export function heard(line: string): Heard {
  let e: any; try { e = JSON.parse(line); } catch { return null; }
  // The Codex: an item begins and ends. Its beginning is what matters.
  if (/^item\./.test(String(e?.type)) && e.item) {
    if (e.item.type === "command_execution") return e.type === "item.started" ? { text: commandStep(e.item.command) } : null;
    if (e.item.type === "reasoning") return { text: THINKS };
    return e.item.type === "agent_message" && typeof e.item.text === "string" ? { raw: e.item.text } : null;
  }
  // The Claude Code: the answer in the agreed form is the input of a tool of its own, and comes in pieces.
  if (e?.type === "stream_event" && e.event) {
    const v = e.event, b = v.content_block;
    if (v.type === "content_block_start" && b?.type === "tool_use") return /structured/i.test(String(b.name)) ? { piece: "", fresh: true } : null;
    if (v.type === "content_block_start" && b?.type === "thinking") return { text: THINKS };
    return v.type === "content_block_delta" && v.delta?.type === "input_json_delta" && typeof v.delta.partial_json === "string" ? { piece: v.delta.partial_json } : null;
  }
  if (e?.type === "assistant" && Array.isArray(e.message?.content)) {
    const used = e.message.content.filter((c: any) => c?.type === "tool_use" && !/structured/i.test(String(c.name))).at(-1), text = used ? toolStep(used.name, used.input) : null;
    return text ? { text } : null;
  }
  // The Gemini.
  if (e?.event === "step_update" && e.step_update) { const s = e.step_update, i = s.tool_info ?? {}, text = s.step_type === "tool" || i.name || s.tool_name ? toolStep(i.name ?? s.tool_name, i.input ?? i.args ?? i.arguments ?? i.parameters) : null; return text ? { text } : null; }
  // The opencode.
  if (e?.type === "tool_use" && e.part) { const text = toolStep(e.part.tool, e.part.state?.input); return text ? { text } : null; }
  return e?.type === "text" && typeof e.part?.text === "string" ? { raw: e.part.text } : null;
}

type Told = Readonly<{ did: (text: string) => void; said: (text: string) => void; /** It was not found: there is nothing to follow. */ lost: () => void; /** Optional: the program wrote its first line, so it is open. */ began?: () => void }>;
const wait = (ms: number, signal: AbortSignal) => new Promise<void>(done => { if (signal.aborted) return done(); const end = () => { clearTimeout(t); signal.removeEventListener("abort", end); done(); }, t = setTimeout(end, ms); signal.addEventListener("abort", end); });
/** The input of a program of the Linux goes inside of a script, in base64. */
const holds = (input: string, mark: string) => input.includes(mark) || [...input.matchAll(/<<'FIM'\n([A-Za-z0-9+/=]+)\n/g)].some(m => Buffer.from(m[1]!, "base64").toString("utf8").includes(mark));
/** Follows the question that carries this mark, until `signal`. It never throws, and never holds the answer. */
export async function follow(mark: string, told: Told, signal: AbortSignal, every = 700, patience = 15_000): Promise<void> {
  const tries = new Map<string, number>(), since = Date.now(); let file = "";
  while (!file && !signal.aborted) {
    // The ones left by a fall of before are many, and are looked at only once.
    const fresh = await Promise.all((await readdir(tmpdir()).catch(() => [])).filter(n => n.startsWith("agent-harness-") && (tries.get(n) ?? 0) < 3).map(async name => {
      const made = tries.has(name) || await stat(path.join(tmpdir(), name)).then(s => s.mtimeMs >= since - 5000, () => false); tries.set(name, made ? tries.get(name) ?? 0 : 3); return made ? name : "";
    }));
    for (const name of fresh.filter(Boolean)) {
      // It may be seen in the middle of being written.
      if (signal.aborted) break; tries.set(name, tries.get(name)! + 1);
      if (holds(await readFile(path.join(tmpdir(), name, "stdin"), "utf8").catch(() => ""), mark)) { file = path.join(tmpdir(), name, "stdout"); break; }
    }
    if (!file) { if (Date.now() - since > patience) { if (!signal.aborted) told.lost(); return; } await wait(every, signal); }
  }
  const buffer = Buffer.alloc(256 * 1024); let at = 0, rest: Buffer = Buffer.alloc(0), skipping = false, open1 = false, pieces = "", whole = false;
  while (!signal.aborted) {
    let read = 0;
    try { const f = await open(file, "r"); try { read = (await f.read(buffer, 0, buffer.length, at)).bytesRead; } finally { await f.close(); } } catch { /* not yet, or it ended */ }
    if (signal.aborted) return;
    at += read; let now: Buffer = Buffer.concat([rest, buffer.subarray(0, read)]);
    for (let end = now.indexOf(10); end >= 0; end = now.indexOf(10)) {
      const got = skipping ? null : heard(now.subarray(0, end).toString("utf8")); skipping = false; now = now.subarray(end + 1);
      if (!open1) { open1 = true; told.began?.(); }
      // Only the pieces of the answer itself count: the input of another tool is not shown.
      if (got?.fresh) { pieces = ""; whole = true; } else if (got?.piece && whole) pieces += got.piece;
      if (got?.text) told.did(got.text); const words = got?.raw ? wordsOf(got.raw) : got?.piece && whole ? wordsOf(pieces) : ""; if (words) told.said(words);
    }
    // What a command answered may be very long, and is not shown.
    if (now.length > 1024 * 1024) { skipping = true; now = Buffer.alloc(0); }
    rest = Buffer.from(now); if (read < buffer.length) await wait(every, signal);
  }
}
