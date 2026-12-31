/** Attaching to a message: with the button, by dropping the file or by pasting a picture. The files wait here until the message goes. */
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from "react";
import type { ChatFile } from "../../../../chat/anexos.ts";
import type { ChatAi } from "../../../../chat/chats.ts";
import { AIS } from "../../../../catalog/ais.ts";
import { PICTURES, refusal, type Sight } from "../../../../chat/visao.ts";
import { api } from "../../api.ts";
import { Dialog, Go } from "../../ui.tsx";
import { Icon } from "../icons.tsx";
import "./anexos.css";

const MANY = 5, MAX = 10 * 1024 * 1024, KINDS = "image/png,image/jpeg,image/gif,image/webp,application/pdf,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.sql,.html,.css,.js,.ts,.tsx,.jsx,.py,.cs,.java,.go,.rs,.php,.rb,.sh,.ps1";
type Waiting = ChatFile & Readonly<{ /** Only of a picture. */ look?: string }>;
const read = (file: File) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(new Error(`Não consegui ler “${file.name}”.`)); r.readAsDataURL(file); });
const size = (n: number) => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

const weight = (look: string) => { const text = look.slice(look.indexOf(",") + 1); return text.length * 3 / 4 - (text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0); };
/** A smaller copy of a picture for the AI that has a limit, drawn here, in JPG. Null: it goes as it is. The one that was attached does not change. */
async function smaller(look: string, sight: Sight): Promise<string | null> {
  const most = sight.most ?? Infinity, fits = weight(look) <= most && (sight.types ?? PICTURES).some(t => look.startsWith(`data:${t};`));
  if (fits && !sight.side) return null;
  const picture = new Image(); picture.src = look; await picture.decode();
  const long = Math.max(picture.naturalWidth, picture.naturalHeight), side = sight.side ?? 2048; if (fits && long <= side) return null;
  for (const part of [1, 0.75, 0.55, 0.4, 0.25]) for (const quality of [0.9, 0.78, 0.62]) {
    const scale = Math.min(1, side / long) * part, canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
    // JPG has no transparency: without the white, what is transparent turns black.
    const pen = canvas.getContext("2d")!; pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height); pen.imageSmoothingQuality = "high"; pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const made = canvas.toDataURL("image/jpeg", quality); if (made.startsWith("data:image/jpeg;") && weight(made) <= Math.min(most, 2_500_000)) return made;
  }
  throw new Error("big");
}

/** What is attached to the message that is being written. `at` changes when the person goes to another conversation: what was not sent does not go along. */
export function useAttached(at: string) {
  const [files, setFiles] = useState<readonly Waiting[]>([]), [coming, setComing] = useState(0), [problem, setProblem] = useState(""), many = useRef(0), place = useRef(at);
  useEffect(() => { place.current = at; many.current = 0; setFiles([]); setProblem(""); }, [at]);
  const drop = (id: string) => { many.current--; setFiles(f => f.filter(x => x.id !== id)); void api(`anexos/${id}/remove`, {}).catch(() => {}); };
  const add = async (list: Iterable<File>) => {
    setProblem("");
    for (const file of list) {
      if (many.current >= MANY) { setProblem(`Cabem até ${MANY} anexos por mensagem.`); return; }
      if (file.size > MAX) { setProblem(`“${file.name}” passa de 10 MB.`); continue; }
      const here = place.current; many.current++; setComing(n => n + 1);
      try {
        const look = await read(file), kept = await api<ChatFile>("anexos", { name: file.name || "imagem.png", data: look.slice(look.indexOf(",") + 1) });
        if (place.current === here) setFiles(f => [...f, kept.kind === "imagem" ? { ...kept, look } : kept]);
      } catch (e) { if (place.current === here) { many.current--; setProblem((e as Error).message); } } finally { setComing(n => n - 1); }
    }
  };
  /** Before sending: each picture that passes the limit of this AI gets its smaller copy. */
  const fit = async (ai: Pick<ChatAi, "name" | "sees"> | undefined) => {
    const sight = ai?.sees; if (sight?.way !== "junto") return;
    for (const f of files) if (f.look) {
      const made = await smaller(f.look, sight).catch(() => { throw new Error(`Não consegui diminuir “${f.name}” para caber nesta IA: ${ai!.name}. Anexe uma imagem menor, ou escolha outra IA.`); });
      if (made) await api(`anexos/${f.id}/menor`, { data: made.slice(made.indexOf(",") + 1) });
    }
  };
  /** They went with the message: here they only leave the box. */
  const sent = () => { many.current = 0; setFiles([]); setProblem(""); };
  return { files, coming: coming > 0, problem, add, drop, sent, fit };
}
export type Attached = ReturnType<typeof useAttached>;

/** The button at the left of the box. */
export function AttachButton({ of, off }: { of: Attached; off: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return <><button type="button" className="cnv-round" aria-label="Anexar" title="Anexar imagem, PDF ou texto. Também dá para arrastar para cá ou colar uma imagem" disabled={off || of.files.length >= MANY} onClick={() => input.current?.click()}><Icon name="plus" /></button>
    <input ref={input} type="file" multiple hidden accept={KINDS} aria-label="Escolher anexos" onChange={e => { const chosen = [...e.target.files ?? []]; e.target.value = ""; void of.add(chosen); }} /></>;
}
/** What the box does with a file that is dropped on it, or a picture that is pasted. */
export const takes = (of: Attached | undefined) => of ? {
  onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); },
  onDrop: (e: DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); void of.add(e.dataTransfer.files); } },
  onPaste: (e: ClipboardEvent) => { if (e.clipboardData.files.length && !e.clipboardData.types.includes("text/plain")) { e.preventDefault(); void of.add(e.clipboardData.files); } },
} : {};
const article = (ai: Pick<ChatAi, "facts">) => ai.facts?.sentTo.startsWith("à ") ? "a" : "o";
/** Beside what is attached: to whom it goes, or that this AI does not read it and which ones do. Nothing is changed by itself: each button says the name. */
export function WhereItGoes({ of, using, others, busy, send }: { of: Attached; using: ChatAi | undefined; /** Ready and with their accounts. */ others: readonly ChatAi[]; busy: boolean; send: (ai: ChatAi) => void }) {
  if (!using || !of.files.length) return null;
  const why = refusal({ name: using.name, model: using.facts?.model, sees: using.sees }, of.files), to = (a: ChatAi) => a.facts?.sentTo ?? AIS.find(x => x.id === a.id)?.sentTo ?? `para a empresa: ${a.name}`, can = others.filter(a => a.id !== using.id && !refusal(a, of.files));
  const one = of.files.length === 1, it = one ? "O anexo" : "Os anexos", light = using.sees?.most !== undefined && of.files.some(f => f.look && f.size > using.sees!.most!);
  if (!why) return <small className="cnv-goes">{using.facts?.place === "computador" ? `${it} ${one ? "fica" : "ficam"} neste computador.` : `${it} ${one ? "vai" : "vão"} ${to(using)}, com a mensagem.`}{light && " Imagem grande vai diminuída, e a original não muda."}</small>;
  return <div className="cnv-blind" role="status"><p><b>{why}</b> {can.length ? "Você pode enviar com outra IA, que passa a responder nesta conversa:" : "Nenhuma outra IA pronta lê este anexo. Tire o anexo, ou prepare uma IA que lê."}</p>
    <span className="row">{can.slice(0, 3).map(a => <button type="button" key={a.id} className="secondary" disabled={busy || of.coming} title={a.facts?.place === "computador" ? "A mensagem e o anexo ficam neste computador" : `A mensagem e o anexo vão ${to(a)}`} onClick={() => send(a)}>Enviar com {article(a)} {a.name}</button>)}{!can.length && <Go to="configuracoes/ias">Ver as IAs</Go>}</span></div>;
}
/** The ones waiting, above the text. */
export function AttachedList({ of, note }: { of: Attached; note?: ReactNode }) {
  if (!of.files.length && !of.coming && !of.problem) return null;
  return <div className="cnv-attached">{of.files.map(f => <span key={f.id} className={f.look ? "cnv-file cnv-pic" : "cnv-file"} title={`${f.name}, ${size(f.size)}`}>{f.look ? <img src={f.look} alt={f.name} /> : <><Icon name="doc" /><span><b>{f.name}</b><small>{size(f.size)}</small></span></>}
    <button type="button" aria-label={`Tirar ${f.name}`} title="Tirar" onClick={() => of.drop(f.id)}><Icon name="close" /></button></span>)}
    {of.coming && <small role="status">Anexando…</small>}{of.problem && <small className="t-bad" role="alert">{of.problem}</small>}{note}</div>;
}
/** What went with a message already sent. A picture opens bigger, and a text opens to read. */
export function SentFiles({ chat, files }: { chat: string; files: readonly ChatFile[] }) {
  const [open, setOpen] = useState<ChatFile | null>(null);
  return <span className="cnv-sent">{files.map(f => <SentFile key={f.id} chat={chat} file={f} onOpen={() => setOpen(f)} />)}{open && <Seen chat={chat} file={open} onClose={() => setOpen(null)} />}</span>;
}
type Content = Readonly<{ type: string; data: string }>;
function useContent(chat: string, file: ChatFile, want: boolean) {
  const [got, setGot] = useState<Content | null>(null), [lost, setLost] = useState("");
  useEffect(() => { if (!want) return; let live = true; api<Content>(`anexos/${chat}/${file.id}`).then(c => { if (live) setGot(c); }, e => { if (live) setLost((e as Error).message); }); return () => { live = false; }; }, [chat, file.id, want]);
  return { url: got && got.type.startsWith("image/") ? `data:${got.type};base64,${got.data}` : "", words: got?.type === "text/plain" ? new TextDecoder().decode(Uint8Array.from(atob(got.data), c => c.charCodeAt(0))) : "", lost };
}
function SentFile({ chat, file, onOpen }: { chat: string; file: ChatFile; onOpen: () => void }) {
  const { url, lost } = useContent(chat, file, file.kind === "imagem");
  return <button type="button" className={file.kind === "imagem" && !lost ? "cnv-file cnv-pic" : "cnv-file"} title={lost || file.name} aria-label={`Ver ${file.name}`} disabled={!!lost || file.kind === "pdf"} onClick={onOpen}>{file.kind === "imagem" && !lost ? url && <img src={url} alt="" /> : <><Icon name="doc" /><span><b>{file.name}</b><small>{lost ? "Não está mais neste computador" : size(file.size)}</small></span></>}</button>;
}
function Seen({ chat, file, onClose }: { chat: string; file: ChatFile; onClose: () => void }) {
  const { url, words, lost } = useContent(chat, file, true);
  return <Dialog title={file.name} onClose={onClose} wide>{lost ? <p className="notice bad">{lost}</p> : url ? <img className="cnv-big" src={url} alt={file.name} /> : <pre className="output">{words}</pre>}</Dialog>;
}
