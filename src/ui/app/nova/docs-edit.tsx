/** A document that can be written: the page that is written as it is read, only the text, only the page, or both side by side. The work on the text is in docs-text.ts, and who keeps the file comes from outside, as `disk`. */
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { OpenDocument } from "../../../integrations/documents.ts";
import { Badge, dateTime, Dialog, Input, Select } from "../ui.tsx";
import type { Disk, Refused } from "./docs-disk.ts";
import { hour, keepDraft, keepLook, type Look, nameOf, readLook, whenUsed, type At, type Draft } from "./docs-draft.ts";
import { spotAt } from "./docs-field.ts";
import { live as liveOn, type Live } from "./docs-live.ts";
import { blockStart, shapeOf } from "./docs-shape.ts";
import { code, codeBox, compare, enter, indent, LANGUAGES, lineKind, type LineKind, lines, link, places, rule, type Spot, Steps, table, wrap } from "./docs-text.ts";
import { MarkHelp } from "./docs-marks.tsx";
import { showMenu } from "./desk.ts";
import { Icon } from "./icons.tsx";

/** What is open: the file, or a draft of it. Without `doc`, only the draft is left. `start`: the cursor begins there. */
export type Begin = Readonly<{ doc: OpenDocument | null; draft: Draft | null; start: number | null }>;
const LOOKS = [["page", "Padrão", "Escreva já vendo como fica"], ["write", "Edição", "Só o texto, com as marcas do Markdown"], ["read", "Visualização", "Só para ler"], ["both", "Dividido", "O texto e, ao lado, como ele fica"]] as const;
const MARKS = {
  numbers: "M10 6h10M10 12h10M10 18h10M4 4.500l1.500-.8v4.500M3.800 14.500c.3-1.600 2.700-1.500 2.500 0-.1.900-1.500 1.500-2.400 3h2.600", quote: "M5 6v12M10 8h10M10 12h10M10 16h6", code: "M8 7l-5 5 5 5M16 7l5 5-5 5", box: "M4 4h16v16H4zM10 9l-3 3 3 3M14 9l3 3-3 3", table: "M4 5h16v14H4zM4 10h16M4 14.500h16M12 5v14", rule: "M4 12h16M7 6h10M7 18h10",
  link: "M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1", task: "M4 5h6v6H4zM5.500 8l1.200 1.200L9 6.500M13 8h7M4 15h6v5H4zM13 17.500h7",
} as const;
const Mark = ({ name }: { name: keyof typeof MARKS }) => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={MARKS[name]} /></svg>;

/** Who rolls: the whole screen, or the half of “Código” where this is open. */
const SCROLLS = "[data-scroll], main";
export type Unsaved = Readonly<{ question: string; ask: (then: () => void) => void }>;
/** Where the cursor goes after the next drawing. `still`: the screen stays where the person left it. */
type Wanted = Readonly<{ start: number; end: number; still?: boolean }>;

export function Editor({ project, disk, at, begin, wide, wider, tips, page, lead, title, saves, eraser, onDone, onDirty, onMade }: { /** Whose drafts these are. */ project: string; disk: Disk; at: At; begin: Begin; wide: boolean; /** The button of the width. It calls `hold` before anything changes. */ wider: (hold: () => void) => ReactNode; tips: ReactNode; page: (text: string) => ReactNode; /** What a link does, or null when it leads nowhere. */ lead: (target: string) => (() => void) | null;
  title: (doc: OpenDocument | null, made: (doc: OpenDocument) => void) => ReactNode; saves: (doc: OpenDocument, back: (again: boolean) => Promise<void>) => ReactNode; eraser: (doc: OpenDocument, forget: () => void) => ReactNode;
  /** It cannot be written any more. Null: the file is not there. */ onDone: (doc: OpenDocument | null) => void; /** What is lost by leaving now, and who asks before it. Null: nothing is. */ onDirty: (unsaved: Unsaved | null) => void; onMade: () => void }) {
  const name = nameOf(at.path), first = begin.doc, draft = begin.draft;
  const [doc, setDoc] = useState<OpenDocument>(() => first ?? { ...at, kind: /\.(md|markdown|mdx)$/i.test(at.path) ? "md" : "text", status: "loaded", text: "", version: draft!.version, size: 0, modifiedAt: 0, readOnly: false, encoding: "utf-8", bom: false, eol: "lf", back: null, forward: null }), isMd = doc.kind === "md";
  const [text, setText] = useState(() => draft?.text ?? first!.text), [saving, setSaving] = useState(false), [saved, setSaved] = useState(0), [problem, setProblem] = useState("");
  // A document that was just made is there to be written.
  const [looks, setLooks] = useState(() => { const kept = (md: boolean) => { const k = readLook(md); return k === "read" && begin.start !== null ? md ? "page" as const : "write" as const : k; }; return { md: kept(true), text: kept(false) }; }), look = isMd ? looks.md : looks.text;
  /** What is on the disk now, when it is not what this text began from. */
  const [outside, setOutside] = useState<OpenDocument | "gone" | null>(() => !first ? "gone" : draft && draft.version !== first.version ? first : null), [note, setNote] = useState(""), [kept, setKept] = useState<number | null>(draft?.at ?? null), [room, setRoom] = useState(true);
  const [box, setBox] = useState<"code" | "discard" | "link" | "compare" | "convert" | "secret" | Readonly<{ then: () => void }> | null>(null), [spot, setSpot] = useState<Readonly<{ kind: LineKind; words: string }>>({ kind: "text", words: "" });
  const begun: Wanted | null = begin.start === null ? null : { start: begin.start, end: begin.start }, [cursor, setCursor] = useState(begun), last = useRef<readonly [number, number] | null>(null);
  const steps = useRef(new Steps()), field = useRef<HTMLTextAreaElement>(null), sheet = useRef<HTMLElement>(null), host = useRef<HTMLDivElement>(null), live = useRef<Live | null>(null), before = useRef<readonly [number, number]>([0, 0]), wanted = useRef<Wanted | null>(begun), all = useRef<HTMLDivElement>(null), showing = useRef<Readonly<{ at: number; y: number } | { scroll: number }> | null>(null);
  /** An accent, or a letter of another alphabet, still being made: it is one step. */
  const composing = useRef<{ text: string; at: readonly [number, number] } | null>(null), /** The last text, also before the screen is drawn with it. */ latest = useRef(text);
  const dirty = outside !== null || text !== doc.text, late = useDeferredValue(look === "both" ? text : ""), shown = look === "both" ? late : text;
  const [writing, setWriting] = useState(false), /** The search is open, and it begins with these words. */ [finding, setFinding] = useState<string | null>(null), open = look === "page" ? writing : look !== "read";
  const now = useRef({ at, doc, text, dirty, outside, saving, look }); now.current = { at, doc, text: latest.current, dirty: outside !== null || latest.current !== doc.text, outside, saving, look };
  const change = (next: string) => { latest.current = next; const n = now.current; now.current = { ...n, text: next, dirty: n.outside !== null || next !== n.doc.text }; setText(next); };

  /* The draft follows what is typed, and the rest of the program knows that there is something not saved. */
  const over = useRef(false), draftNow = useCallback(() => { const n = now.current; setRoom(keepDraft(project, n.at, n.dirty && !over.current ? { text: n.text, version: n.doc.version, at: Date.now() } : null)); }, []);
  /** Nothing of this text is wanted any more. */
  const forget = () => { over.current = true; draftNow(); };
  useEffect(() => { const timer = setTimeout(draftNow, 300); return () => clearTimeout(timer); }, [text, dirty, doc]);
  useEffect(() => { addEventListener("pagehide", draftNow); return () => { removeEventListener("pagehide", draftNow); draftNow(); }; }, []);
  useEffect(() => {
    if (!dirty) return;
    onDirty({ ask: then => { draftNow(); setBox({ then }); }, question: room ? `O que você mudou em ${name} ainda não foi salvo no arquivo.\n\nSe sair agora, fica guardado aqui como rascunho. Sair?` : `O que você mudou em ${name} ainda não foi salvo, e não coube como rascunho.\n\nSe sair agora, essas mudanças se perdem. Sair?` });
    return () => onDirty(null);
  }, [dirty, room, name]);

  /* The file may change by another program while it is open here. */
  useEffect(() => whenUsed(async () => {
    const n = now.current; if (n.saving) return;
    const found = await disk.look(n.at, n.outside === "gone" ? "" : (n.outside ?? n.doc).version);
    const m = now.current; if (m.saving || m.doc !== n.doc || m.outside !== n.outside || !all.current || !found || found === "same") return;
    if (found === "gone") { if (n.outside === "gone") return; onMade(); if (m.dirty) setOutside("gone"); else onDone(null); return; }
    if (found.version === m.doc.version) { setOutside(null); return; }
    if (found.status !== "loaded" || m.dirty && found.text !== m.text) { if (m.dirty) setOutside(found); else onDone(found); return; }
    setDoc(found); setOutside(null); renew(found.text); setNote(`Atualizado às ${hour(Date.now())}: este documento mudou fora do Primorion.`);
  }), []);

  /* Every change of the text goes through here, so that all of them can be taken back. */
  /** What is chosen, or where the cursor was when it was last seen. */
  const chosen = (): readonly [number, number] => { const f = field.current, end = now.current.text.length; return f ? [f.selectionStart, f.selectionEnd] : last.current ? [Math.min(end, last.current[0]), Math.min(end, last.current[1])] : [end, end]; };
  /** The text with what is chosen in it. An empty place of the page already has its room. */
  const here = (): Spot => { const l = live.current; if (l) { if (!last.current) l.end(true); return l.here(); } const [start, end] = chosen(); return { text: now.current.text, start, end }; };
  const told = () => {
    const l = live.current, f = field.current, on = l ? document.activeElement === l.view.contentDOM : !!f; setWriting(on); if (!l && !f || l && !on && !last.current) return;
    const { text } = now.current, end = text.length, main = l?.view.state.selection.main, [start, stop] = last.current = main ? [Math.min(main.from, end), Math.min(main.to, end)] : chosen(), at = l ? l.view.state.doc.lineAt(start) : null;
    const kind = at ? lineKind({ text: at.text, start: 0, end: 0 }) : lineKind({ text, start, end: stop }), words = stop - start < 200 ? text.slice(start, stop) : ""; setSpot(o => o.kind === kind && o.words === words ? o : { kind, words });
  };
  const topOf = () => (all.current?.querySelector(".doced-top")?.getBoundingClientRect().bottom ?? 0) + 12;
  const place = () => {
    const to = wanted.current, f = field.current, l = live.current, { text } = now.current; if (l) { wanted.current = null; if (to) l.set({ text, start: to.start, end: to.end }, { still: !!to.still }); else if (l.text() !== text) l.set({ text, start: 0, end: 0 }, { quiet: true }); return; }
    if (!to || !f || f.value !== text) return; wanted.current = null; f.focus({ preventScroll: true }); f.setSelectionRange(to.start, to.end); told();
    const main = f.closest(SCROLLS); if (!main || to.still) return;
    const y = f.getBoundingClientRect().top + spotAt(f, to.end).top, top = topOf(), low = innerHeight - 60;
    if (y < top - innerHeight || y > low + innerHeight) main.scrollTop += y - (top + low) / 2; else if (y < top) main.scrollTop -= top - y + 20; else if (y > low) main.scrollTop += y - low + 20;
  };
  const goTo = (start: number, end = start, still = false) => { wanted.current = { start, end, still }; setCursor(wanted.current); };
  const put = (next: Spot | null) => { if (!next) return; steps.current.add(now.current.text, next.text, chosen(), [next.start, next.end]); change(next.text); goTo(next.start, next.end); };
  const go = (next: Spot | null) => { if (!next) return; change(next.text); goTo(next.start, next.end); };
  /** The text of the file takes the place of this one, and Ctrl+Z brings this one back. */
  const renew = (next: string) => { const from = now.current.text; if (next === from) return; const at = chosen(), stays = document.activeElement === field.current && field.current; steps.current.add(from, next, at, [0, 0]); change(next); if (stays) goTo(Math.min(at[0], next.length), undefined, true); };
  /** Without the cursor, no mark is seen. */
  const rest = () => { wanted.current = null; sheet.current?.focus({ preventScroll: true }); };
  /* The page that is written lives while it is in sight. The text of here is always the one that counts. */
  const does = useRef({ keys: (_: globalThis.KeyboardEvent): boolean => false, lead, told, change }), leads = useRef((target: string) => does.current.lead(target)).current;
  useLayoutEffect(() => {
    if (look !== "page") return;
    const l = live.current = liveOn(host.current!, { text: latest.current, at: last.current ?? [0, 0] }, {
      name, leads, top: () => topOf() - (all.current?.closest(SCROLLS)?.getBoundingClientRect().top ?? 0), keys: e => does.current.keys(e), told: () => does.current.told(),
      typed: (next, before, after) => { const old = latest.current; if (before) steps.current.add(old, next, before, after); does.current.change(next); },
      made: (from, before, after) => { const next = live.current!.text(); steps.current.add(from, next, before, after); does.current.change(next); },
      tick: (at, by) => { const old = latest.current, next = old.slice(0, at) + by + old.slice(at + 1), stays = chosen(); steps.current.add(old, next, stays, stays); does.current.change(next); },
    });
    return () => { l.settle(); live.current = null; l.destroy(); setWriting(false); };
  }, [look === "page"]);
  useEffect(() => { live.current?.refresh(); }, [page]);
  useLayoutEffect(place, [text, look, cursor]);
  useEffect(() => { const f = field.current; if (!f) return; const mark = () => { before.current = chosen(); }; f.addEventListener("beforeinput", mark); return () => f.removeEventListener("beforeinput", mark); }, [look]);

  /** What was being saved when a question came up: the answer goes on from there. */
  const asked = useRef<{ over?: string; convert?: boolean; sure?: boolean }>({});
  /** `over`: the version of the file that the person chose to write over. What was there is kept. */
  const save = async ({ over, convert = false, sure = false }: { over?: string; convert?: boolean; sure?: boolean } = {}): Promise<OpenDocument | null> => {
    const n = now.current; if (n.saving) return null;
    if (!n.dirty) { setSaved(Date.now()); return n.doc; }
    if (n.outside && over === undefined) { all.current?.querySelector<HTMLElement>(".doced-clash button")?.focus(); return null; }
    now.current = { ...n, saving: true }; setSaving(true); setProblem("");
    try { const made = await disk.save(n.at, { text: n.text, version: over ?? n.doc.version, convert, sure }); now.current = { ...now.current, doc: made, dirty: now.current.text !== n.text, outside: null, saving: false }; setDoc(made); setOutside(null); setSaved(Date.now()); setKept(null); setNote(""); if (now.current.text === n.text) keepDraft(project, n.at, null); return made; }
    catch (e) { const { data, message } = e as Refused; if (data?.now) setOutside(data.now); else if (data?.convert || data?.secret) { asked.current = { ...(over === undefined ? {} : { over }), convert, sure }; setBox(data.convert ? "convert" : "secret"); } else setProblem(message); return null; } finally { setSaving(false); }
  };
  const createAgain = async () => { try { const made = await disk.create(at, text); setDoc(made); setOutside(null); setSaved(Date.now()); setKept(null); onMade(); } catch (e) { setProblem((e as Error).message); } };
  /** What was saved goes back in the file, or forward again. */
  const back = async (again: boolean) => {
    const n = now.current; if (n.saving || n.dirty) return; now.current = { ...n, saving: true }; setSaving(true);
    try { const made = await disk.undo(n.at, n.doc.version, again); setDoc(made); setSaved(0); setNote(""); if (now.current.text === n.text) renew(made.text); } finally { setSaving(false); }
  };
  /** The version of the file takes the place of this text, and Ctrl+Z still brings this text back. */
  const takeFile = (d: OpenDocument) => {
    setBox(null); if (d.status !== "loaded") { forget(); onDone(d); return; }
    setProblem(""); setDoc(d); setOutside(null); setKept(null); steps.current.add(text, d.text, chosen(), [0, 0]); change(d.text);
    if (look === "write" || look === "both") goTo(Math.min(chosen()[0], d.text.length), undefined, true); else { rest(); requestAnimationFrame(rest); }
  };
  const drop = () => { if (outside === "gone") { forget(); onDone(null); } else takeFile(outside ?? doc); };
  const changed = useMemo(() => box === "discard" || box === "compare" ? compare(text, outside && outside !== "gone" ? outside.text : doc.text) : [], [box]);
  const discard = () => { if (outside || compare(text, doc.text).filter(l => l.kind !== "same").length > 6) setBox("discard"); else drop(); };
  /** The new name is already on the disk. What was written and not saved goes with it. */
  const named = (made: OpenDocument) => { keepDraft(project, at, null); setDoc(made); setProblem(""); };

  const doMark = (what: "**" | "*" | "`" | "~~") => put(what === "`" ? code(here()) : wrap(here(), what));
  const typed = (next: string) => { const old = latest.current; if (!composing.current) steps.current.add(old, next, before.current, chosen()); change(next); };
  const composed = () => { const from = composing.current; composing.current = null; if (from && field.current) steps.current.add(from.text, field.current.value, from.at, chosen()); };

  /** The keys of the text, on the page or in the field. True: it is done. */
  const keys = (e: globalThis.KeyboardEvent | KeyboardEvent): boolean => {
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, key = e.key.toLowerCase(), does = (work: () => void) => { e.preventDefault(); work(); return true; }, text = latest.current;
    if (ctrl && key === "z" || e.altKey && !e.ctrlKey && key === "backspace") return does(() => go(e.shiftKey ? steps.current.redo(text) : steps.current.undo(text)));
    if (ctrl && key === "y") return does(() => go(steps.current.redo(text)));
    if (!isMd) return false;
    if (ctrl && !e.shiftKey && (key === "b" || key === "i" || key === "e")) return does(() => doMark(({ b: "**", i: "*", e: "`" } as const)[key]));
    if (ctrl && e.shiftKey && key === "x") return does(() => doMark("~~"));
    if (ctrl && e.shiftKey && key === "e") return does(() => setBox("code"));
    if (ctrl && !e.shiftKey && key === "k") return does(() => setBox("link"));
    if (ctrl && !e.shiftKey && /^[0-3]$/.test(key)) return does(() => put(lines(here(), (["text", "h1", "h2", "h3"] as const)[Number(key)]!)));
    if (ctrl && e.shiftKey && (e.code === "Digit7" || e.code === "Digit8")) return does(() => put(lines(here(), e.code === "Digit7" ? "numbers" : "list")));
    const next = look === "page" ? null : e.key === "Enter" && !ctrl && !e.shiftKey ? enter(here()) : e.key === "Tab" && !ctrl && !e.altKey ? indent(here(), e.shiftKey) : null;
    return !!next && does(() => put(next));
  };
  does.current = { keys, lead: target => target.startsWith("#") ? () => toTitle(target.slice(1)) : lead(target), told, change };
  /** The keys that work with the cursor out of the text. */
  const around = (e: globalThis.KeyboardEvent) => {
    const active = document.activeElement, f = field.current, l = live.current, ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, key = e.key.toLowerCase(), does = (work: () => void) => { e.preventDefault(); work(); };
    if (e.isComposing || document.documentElement.hasAttribute("data-modal")) return;
    if (ctrl && !e.shiftKey && key === "s") return does(() => void save());
    // The search of the browser only sees what is near the screen.
    if (l && ctrl && !e.shiftKey && key === "f") return does(() => { setFinding(now.current.text.slice(...chosen()).split("\n")[0]!.slice(0, 100)); all.current?.querySelector<HTMLInputElement>(".docv-find input")?.select(); });
    if (e.key === "Escape" && !e.defaultPrevented) { if (l && active === l.view.contentDOM) return rest(); if (f && active === f) return f.blur(); }
    if (look === "read" || active !== document.body && active !== sheet.current) return;
    if (ctrl && (key === "z" || key === "y")) return does(() => go(key === "y" || e.shiftKey ? steps.current.redo(latest.current) : steps.current.undo(latest.current)));
    if (!l) return;
    if (ctrl && !e.shiftKey && key === "a") return does(() => goTo(0, latest.current.length, true));
    if (e.key === "Enter" && !ctrl && active === sheet.current) return does(() => { if (last.current) goTo(...chosen()); else goTo(blockStart(text, topLine(l))); });
  };
  const outer = useRef(around); outer.current = around;
  useEffect(() => { const key = (e: globalThis.KeyboardEvent) => outer.current(e); addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, []);

  /* Another way of seeing keeps the place of the document: the cursor, or what was on the top of the screen. */
  /** The block of the reading where this place of the text is. */
  const blockOf = (at: number): Element | undefined => { const line = latest.current.slice(0, at).split("\n").length - 1; return [...sheet.current?.querySelectorAll<HTMLElement>(":scope > .markdown > [data-lines]") ?? []].find(k => Number(k.dataset.lines!.split("-")[1]) > line); };
  /** The line of the page that is right under the bar. */
  const topLine = (l: Live) => l.view.lineBlockAtHeight(Math.max(0, topOf() - l.view.documentTop)).from;
  const watched = (): Readonly<{ at: number; cursor: boolean }> => {
    const top = topOf(), l = live.current; if (l) { const y = last.current && l.view.coordsAtPos(chosen()[0])?.top; return typeof y === "number" && y > top - 20 && y < innerHeight ? { at: chosen()[0], cursor: true } : { at: topLine(l), cursor: false }; }
    const f = field.current, r = f?.getBoundingClientRect(), old = last.current && blockOf(chosen()[0])?.getBoundingClientRect();
    if (f && r) { const y = r.top + spotAt(f, f.selectionStart).top; if (y > top - 20 && y < innerHeight) return { at: chosen()[0], cursor: true }; }
    else if (old && old.bottom > top && old.top < innerHeight) return { at: chosen()[0], cursor: true };
    const at = f && r ? r.top >= top ? 0 : text.lastIndexOf("\n", Math.floor(text.length * Math.min(1, (top - r.top) / r.height))) + 1
      : text.split("\n").slice(0, Number([...sheet.current?.querySelectorAll<HTMLElement>(":scope > .markdown > [data-lines]") ?? []].find(k => k.getBoundingClientRect().bottom > top)?.dataset.lines!.split("-")[0] ?? 0)).reduce((n, l) => n + l.length + 1, 0);
    return { at, cursor: false };
  };
  /** On the screen, where this place of the text is. */
  const yOf = (at: number): number | null => { const f = field.current, l = live.current; return l ? l.view.documentTop + l.view.lineBlockAt(Math.min(at, l.view.state.doc.length)).top : f ? f.getBoundingClientRect().top + spotAt(f, at).top : blockOf(at)?.getBoundingClientRect().top ?? null; };
  /** Called right before the page changes its shape. Who scrolls is the person: what was in front of the eyes stays there. */
  const hold = () => {
    const main = all.current?.closest(SCROLLS), bar = all.current?.querySelector(".doced-top"); if (!main || !bar) return;
    // While the top of the document is in sight, nothing has to move.
    if (bar.getBoundingClientRect().top <= all.current!.getBoundingClientRect().top + 1) { showing.current = { scroll: main.scrollTop }; return; }
    const { at } = watched(), start = isMd ? blockStart(text, at) : at, y = yOf(start); showing.current = y === null ? { scroll: main.scrollTop } : { at: start, y };
  };
  const see = (next: Look) => {
    const writes = next === "write" || next === "both", held = chosen(); if (next === look) { if (writes) goTo(...held, true); return; }
    const { at, cursor: seen } = watched(); hold(); setLooks(o => isMd ? { ...o, md: next } : { ...o, text: next }); keepLook(isMd, next);
    if (seen && next !== "read") goTo(...held, true); else if (writes) goTo(at, at, true); else wanted.current = null;
  };
  /** A link to a title of this same document. */
  const toTitle = (to: string) => {
    let name = to; try { name = decodeURIComponent(to); } catch { /* as it is */ } const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-"), { lines: all, blocks } = shapeOf(latest.current.split("\n")), found = blocks.find(b => b.kind === "title" && slug(all[b.first]!) === slug(name).replace(/^-+/, "")); if (!found || !live.current) return;
    const at = all.slice(0, found.first).reduce((n, l) => n + l.length + 1, 0); live.current.show(at);
  };
  useLayoutEffect(() => {
    const to = showing.current, main = all.current?.closest(SCROLLS); showing.current = null; if (!to || !main) return;
    // What is far from the screen gets its real height only when it comes close, so it is looked at again until it stays. The person who rolls meanwhile is not pulled back.
    let quiet = 0, left = 30, off = false; const stop = () => { off = true; for (const e of ["wheel", "pointerdown", "keydown"]) removeEventListener(e, stop, true); };
    const show = () => {
      if (off) return; let by = 0;
      if ("scroll" in to) { if (left < 30 && main.scrollTop > to.scroll + 1) return stop(); by = to.scroll - main.scrollTop; } else { const y = yOf(to.at); if (y !== null) by = y - to.y; }
      if (Math.abs(by) >= 1) { main.scrollTop += by; quiet = 0; } else quiet++; live.current?.view.requestMeasure(); if (left-- && quiet < 4) requestAnimationFrame(show); else stop();
    };
    show(); if (!off) for (const e of ["wheel", "pointerdown", "keydown"]) addEventListener(e, stop, { capture: true, passive: true }); return stop;
  }, [look, wide]);

  const tool = (label: string, keysOf: string, does: () => void, inside: ReactNode, on?: boolean) => <button key={label} type="button" className="doced-tool" title={keysOf ? `${label} (${keysOf})` : label} aria-label={label} aria-pressed={on} onMouseDown={e => e.preventDefault()} onClick={does}>{inside}</button>;
  const kindTool = (label: string, keysOf: string, kind: LineKind, inside: ReactNode) => tool(label, keysOf, () => put(lines(here(), kind)), inside, open && spot.kind === kind);
  const area = look !== "read" && look !== "page" && <textarea key="field" ref={field} className="doced-field" aria-label={`Texto de ${name}`} spellCheck={false} value={text} placeholder={text.trim() ? undefined : isMd ? "Comece a escrever. Use os botões acima para títulos, listas e destaques." : "Comece a escrever."}
    onChange={e => typed(e.target.value)} onSelect={told} onKeyDown={e => { if (!e.nativeEvent.isComposing) keys(e); }} onCompositionStart={() => { composing.current = { text, at: chosen() }; }} onCompositionEnd={composed} />;
  /** The menu of the right button, as in any field of the program. */
  const menu = (e: MouseEvent) => {
    const l = live.current; if (!l) return; e.preventDefault(); const some = !l.view.state.selection.main.empty, paste = async () => { try { l.paste(await navigator.clipboard.readText()); } catch { return "Não consegui colar por aqui. Use Ctrl+V."; } };
    showMenu(e.clientX, e.clientY, [...(some ? [{ label: "Recortar", does: () => void document.execCommand("cut") }, { label: "Copiar", does: () => void document.execCommand("copy") }] : []), { label: "Colar", does: paste }, ...(text ? [{ label: "Selecionar tudo", does: () => goTo(0, text.length, true) }] : [])]);
  };

  return <div ref={all}>
    <header className="doced-top"><div className="doced-bar">
        <div className="doced-name">{title(outside === "gone" ? null : doc, named)}<small role="status">{saving ? "Salvando…" : dirty ? <span title={room ? "O rascunho fica guardado aqui, mesmo se você sair" : undefined}><Badge tone="warn">Não salvo</Badge>{!room && " O rascunho não coube: salve antes de sair."}</span> : saved ? `Salvo às ${hour(saved)}` : doc.modifiedAt ? `Mudou em ${dateTime(doc.modifiedAt)}` : ""}</small></div>
        <div className="doced-looks" role="group" aria-label="Como ver o documento">{LOOKS.filter(([k]) => isMd || k === "write" || k === "read").map(([key, label, tip]) => <button key={key} type="button" aria-pressed={look === key} title={tip} onMouseDown={e => e.preventDefault()} onClick={() => see(key)}>{label}</button>)}</div>
        <div className="doced-does">
          {dirty ? <button className="secondary" disabled={saving} title="Volta ao que está no arquivo" onClick={discard}>Descartar</button> : saves(doc, back)}
          {look !== "both" && wider(hold)}{outside !== "gone" && eraser(doc, forget)}
          <button className="primary" disabled={!dirty || saving || !!outside} title={outside ? "Escolha antes qual versão fica, logo abaixo" : "Grava no arquivo do projeto (Ctrl+S)"} onMouseDown={e => e.preventDefault()} onClick={() => void save()}>Salvar</button></div>
      </div>
      {look !== "read" && <div className="doced-tools" role="toolbar" aria-label="Formatar o texto">
        {(["undo", "redo"] as const).map(k => { const can = k === "undo" ? steps.current.canUndo : steps.current.canRedo, label = k === "undo" ? "Desfazer" : "Refazer"; return <button key={k} type="button" className="doced-tool doced-word" aria-label={label} title={`${label} (${k === "undo" ? "Ctrl+Z" : "Ctrl+Y"})`} disabled={!can} onMouseDown={e => e.preventDefault()} onClick={() => go(steps.current[k](text))}><Icon name={k} /><span>{label}</span></button>; })}
        {isMd && <><i className="doced-gap" /><select aria-label="Tipo da linha" title="O que é a linha do cursor" value={open && ["h1", "h2", "h3"].includes(spot.kind) ? spot.kind : "text"} onChange={e => put(lines(here(), e.target.value as LineKind))}><option value="text">Texto normal</option><option value="h1">Título principal</option><option value="h2">Título</option><option value="h3">Subtítulo</option></select>
          {tool("Negrito", "Ctrl+B", () => doMark("**"), <b>N</b>)}{tool("Itálico", "Ctrl+I", () => doMark("*"), <em>I</em>)}{tool("Riscado", "Ctrl+Shift+X", () => doMark("~~"), <s>S</s>)}{tool("Código na linha", "Ctrl+E", () => doMark("`"), <Mark name="code" />)}<i className="doced-gap" />
          {kindTool("Lista", "Ctrl+Shift+8", "list", <Icon name="list" />)}{kindTool("Lista numerada", "Ctrl+Shift+7", "numbers", <Mark name="numbers" />)}{kindTool("Lista de tarefas", "", "task", <Mark name="task" />)}{kindTool("Citação", "", "quote", <Mark name="quote" />)}<i className="doced-gap" />
          {tool("Link", "Ctrl+K", () => setBox("link"), <Mark name="link" />)}{tool("Caixa de código", "Ctrl+Shift+E", () => setBox("code"), <Mark name="box" />)}{tool("Tabela", "", () => put(table(here())), <Mark name="table" />)}{tool("Linha que separa", "", () => put(rule(here())), <Mark name="rule" />)}<MarkHelp /></>}
      </div>}
      {finding !== null && look === "page" && <Find text={text} words={finding} from={() => { const l = live.current; return l ? last.current?.[0] ?? topLine(l) : 0; }} onFound={r => live.current?.mark(r)} onClose={r => { setFinding(null); live.current?.mark(null); if (r) goTo(...r, true); else live.current?.view.focus(); }} />}</header>
      <div className="doced-notes">
        {problem && <p className="notice bad row" role="alert"><span>{problem}</span><button className="secondary" onClick={() => setProblem("")}>Entendi</button></p>}
        {outside && <div className="notice warn doced-clash" role="alert"><span><b>{outside === "gone" ? `${name} não está mais na pasta do projeto.` : `${name} mudou fora do Primorion enquanto você editava.`}</b> {outside === "gone" ? "Alguém o apagou, mudou de nome ou de lugar. O seu texto continua aqui." : "Pode ter sido o VS Code, uma IA ou o Git. Nada foi perdido: escolha qual versão fica."}</span>
          <div className="row">{outside === "gone" ? <button className="secondary" onClick={() => void createAgain()}>Criar de novo com o meu texto</button> : <>{outside.status === "loaded" && <button className="secondary" onClick={() => setBox("compare")}>Ver o que muda</button>}{outside.status === "loaded" && !outside.readOnly && <button className="secondary" onClick={() => void save({ over: outside.version })}>Ficar com a minha</button>}<button className="secondary" onClick={() => takeFile(outside)}>Ficar com a do arquivo</button></>}</div></div>}
        {kept !== null && !outside && dirty && <p className="notice info">Este é o seu rascunho{kept ? ` de ${dateTime(kept)}` : ""}. Ele ainda não está no arquivo. Salve para gravar, ou descarte para voltar ao que está lá.</p>}
        {note && !dirty && <p className="notice info" role="status">{note}</p>}
        {look !== "read" && tips}
      </div>
      {look === "page" ? <article ref={sheet} className="docv-page" data-copy tabIndex={-1} aria-label={`${name}. Enter para escrever, Esc para sair do texto`} onContextMenu={menu}><div ref={host} /></article>
        : <div className={`doced-work doced-${look}`}>{area}
            {look !== "write" && <article ref={sheet} className="doced-page" aria-label="Como fica">{shown.trim() ? page(shown) : <p className="muted">Ainda não há texto.</p>}</article>}</div>}
    {box === "discard" && <Dialog title="Descartar o que você mudou?" onClose={() => setBox(null)}><div className="stack"><p>{outside === "gone" ? "O arquivo não está mais na pasta. Sem este rascunho, o texto se perde." : `${changed.filter(l => l.kind === "mine").length} linhas suas saem, e o texto volta ao que está no arquivo. Enquanto o documento estiver aberto, “Desfazer” ainda traz de volta.`}</p><footer className="row end"><button className="ghost" onClick={() => setBox(null)}>Continuar editando</button><button className={outside === "gone" ? "danger" : "zone-warn"} onClick={drop}>Descartar</button></footer></div></Dialog>}
    {box === "compare" && outside && outside !== "gone" && <Dialog wide title={`O que muda em ${name}`} onClose={() => setBox(null)}><div className="stack"><div className="doced-legend"><span className="doced-mine">Só na sua versão</span><span className="doced-file">Só no arquivo</span></div><Compare lines={changed} /><footer className="row end"><button className="ghost" onClick={() => setBox(null)}>Voltar</button><button className="secondary" onClick={() => takeFile(outside)}>Ficar com a do arquivo</button>{!outside.readOnly && <button className="secondary" onClick={() => { setBox(null); void save({ over: outside.version }); }}>Ficar com a minha</button>}</footer><small className="muted">A que sair não se perde. Se ficar com a sua, “Desfazer o que salvei” traz a do arquivo. Se ficar com a do arquivo, “Desfazer” traz a sua.</small></div></Dialog>}
    {box === "convert" && <Dialog title="Salvar no formato atual?" onClose={() => setBox(null)}><div className="stack"><p>{name} foi gravado em um formato antigo do Windows, que não tem todos os sinais do seu texto. O formato atual, UTF-8, tem todos, e quase todo programa o lê.</p><footer className="row end"><button className="ghost" onClick={() => setBox(null)}>Voltar</button><button className="primary" onClick={() => { setBox(null); void save({ ...asked.current, convert: true }); }}>Salvar no formato atual</button></footer></div></Dialog>}
    {box === "secret" && <Dialog title="Há uma senha neste texto?" onClose={() => setBox(null)}><div className="stack"><p>Uma parte do que você escreveu parece ser senha, chave ou token. As IAs leem os documentos do projeto, e o Git guarda para sempre o que entra em um commit.</p><p className="muted">O melhor lugar para ela é um arquivo .env, que o Primorion não mostra a nenhuma IA. Nada foi gravado ainda.</p><footer className="row end"><button className="primary" onClick={() => setBox(null)}>Voltar e tirar</button><button className="zone-warn" onClick={() => { setBox(null); void save({ ...asked.current, sure: true }); }}>Salvar assim mesmo</button></footer></div></Dialog>}
    {box === "code" && <CodeBox onClose={() => setBox(null)} onMade={language => { const s = here(); setBox(null); put(codeBox(s, language)); requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); }} />}
    {box === "link" && <LinkBox words={spot.words} onClose={() => setBox(null)} onMade={(label, to) => { const s = here(); setBox(null); put(link(s, label, to)); requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); }} />}
    {box && typeof box === "object" && <Dialog title={`Salvar ${name} antes de sair?`} onClose={() => setBox(null)}><div className="stack"><p>{room ? "O que você mudou ainda não está no arquivo. Se sair sem salvar, fica guardado aqui como rascunho, e você continua de onde parou." : "O que você mudou ainda não está no arquivo, e não coube como rascunho. Se sair sem salvar, essas mudanças se perdem."}</p>{outside && <p className="notice warn">O arquivo mudou fora do Primorion. Antes de salvar, volte e escolha qual versão fica.</p>}<footer className="row end"><button className="ghost" onClick={() => setBox(null)}>Continuar editando</button><button className={room ? "secondary" : "danger"} onClick={() => { const { then } = box; draftNow(); setBox(null); then(); }}>{room ? "Guardar rascunho e sair" : "Sair sem salvar"}</button>{!outside && <button className="primary" disabled={saving} onClick={() => { const { then } = box; void save().then(made => { if (made) { setBox(null); then(); } else setBox(b => typeof b === "object" ? null : b); }); }}>Salvar e sair</button>}</footer></div></Dialog>}
  </div>;
}

function Find({ text, words: start, from, onFound, onClose }: { text: string; words: string; /** The first one is the one after this place. */ from: () => number; onFound: (r: readonly [number, number] | null) => void; onClose: (r: readonly [number, number] | null) => void }) {
  const [words, setWords] = useState(start), all = useMemo(() => places(text, words), [text, words]), [at, setAt] = useState(0), n = Math.min(at, all.length - 1), field = useRef<HTMLInputElement>(null), found = all[n] ?? null;
  useEffect(() => { field.current!.select(); }, []); useEffect(() => { const place = from(); setAt(Math.max(0, all.findIndex(([a]) => a >= place))); }, [words]); useEffect(() => onFound(found), [found?.[0], found?.[1]]);
  const go = (by: number) => { if (all.length) setAt((n + by + all.length) % all.length); };
  return <div className="docv-find" role="search"><input ref={field} type="text" aria-label="Buscar neste documento" placeholder="Buscar neste documento" spellCheck={false} value={words} onChange={e => setWords(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); go(e.shiftKey ? -1 : 1); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(found); } }} />
    <small role="status">{!words ? "" : all.length ? `${n + 1} de ${all.length}${all.length === 1000 ? "+" : ""}` : "Nada achado"}</small>
    <button type="button" className="doced-tool" aria-label="Anterior" title="Anterior (Shift+Enter)" disabled={!all.length} onClick={() => go(-1)}>↑</button><button type="button" className="doced-tool" aria-label="Próximo" title="Próximo (Enter)" disabled={!all.length} onClick={() => go(1)}>↓</button><button type="button" className="doced-tool" aria-label="Fechar a busca" title="Fechar (Esc)" onClick={() => onClose(found)}>✕</button></div>;
}

function Compare({ lines: all }: { lines: ReturnType<typeof compare> }) {
  const near = all.map((_, i) => all.slice(Math.max(0, i - 2), i + 3).some(l => l.kind !== "same")), out: ReactNode[] = [];
  for (let i = 0; i < all.length && out.length < 1500; i++) {
    if (near[i]) { const l = all[i]!; out.push(<div key={i} className={`doced-line doced-${l.kind}`}><i aria-label={{ same: "", mine: "Só na sua versão", file: "Só no arquivo" }[l.kind]}>{{ same: "", mine: "sua", file: "arquivo" }[l.kind]}</i><span>{l.text || " "}</span></div>); continue; }
    let n = i; while (n < all.length && !near[n]) n++;
    out.push(<small key={i} className="doced-skip">{n - i} {n - i === 1 ? "linha igual" : "linhas iguais"}</small>); i = n - 1;
  }
  return <div className="doced-compare" data-copy>{out}</div>;
}

/** The same, for who only has the two texts. */
export const CompareTexts = ({ mine, file }: { mine: string; file: string }) => { const all = useMemo(() => compare(mine, file), [mine, file]); return <Compare lines={all} />; };

const LAST = "primorion-codigo";
/** Which language, so that the code is read with its colours. The last one chosen comes first the next time. */
function CodeBox({ onClose, onMade }: { onClose: () => void; onMade: (language: string) => void }) {
  const [language, setLanguage] = useState(() => { try { return localStorage.getItem(LAST) ?? "sql"; } catch { return "sql"; } });
  return <Dialog title="Caixa de código" onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); try { localStorage.setItem(LAST, language); } catch { /* only for the next time */ } onMade(language); }}>
    <Select label="Linguagem" hint={`O que estiver selecionado vai para dentro. Escrevendo, também dá: \`\`\`${language || "sql"} e Enter.`} value={language} onChange={setLanguage} options={LANGUAGES} />
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><button className="primary">Colocar</button></footer></form></Dialog>;
}
function LinkBox({ words, onClose, onMade }: { words: string; onClose: () => void; onMade: (label: string, to: string) => void }) {
  const isLink = /^(https?:\/\/|www\.)\S+$/i.test(words.trim()), [label, setLabel] = useState(isLink ? "" : words.replace(/\n/g, " ")), [to, setTo] = useState(isLink ? words.trim() : "");
  const made = /^www\./i.test(to.trim()) ? `https://${to.trim()}` : to.trim();
  return <Dialog title="Colocar um link" onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); if (made) onMade(label, made); }}>
    <Input label="Texto que aparece" value={label} onChange={setLabel} max={300} placeholder="Ex.: site do projeto" /><Input label="Endereço" value={to} onChange={setTo} max={1000} placeholder="https://… ou outro documento, como docs/decisoes.md" />
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><button className="primary" disabled={!made}>Colocar</button></footer></form></Dialog>;
}
