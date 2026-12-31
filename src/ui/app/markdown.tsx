import { Fragment, type ReactNode } from "react";
import { paint } from "./code.ts";
import { blockAt, FENCE, INLINE, ITEM, propertiesEnd, TITLE } from "./markdown-blocks.ts";

/** What a link to another document does. Null when it leads nowhere from here. */
export type OpenDocument = (target: string) => (() => void) | null;
type Options = Readonly<{ open?: OpenDocument | undefined; changed?: ReadonlySet<number> | undefined; /** Each block says from which lines of the text it came, counted from 0. */ mark?: boolean | undefined }>;
export const NOTES: Record<string, readonly [string, string]> = { note: ["Nota", "info"], info: ["Informação", "info"], tip: ["Dica", "ok"], success: ["Certo", "ok"], important: ["Importante", "warn"], warning: ["Atenção", "warn"], caution: ["Cuidado", "bad"], danger: ["Perigo", "bad"], question: ["Pergunta", "info"], todo: ["A fazer", "info"] };

/** Document as a page. `changed` holds the numbers of the lines to point out, counted from 1. */
export function Markdown({ text, open, changed, mark }: { text: string } & Options) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = propertiesEnd(lines);
  const properties = lines.slice(1, Math.max(end - 1, 1)).flatMap(l => { const m = /^([\w-]+):\s*(.+)$/.exec(l); return m && m[1] !== "title" ? [[m[1]!, m[2]!.replace(/^["']|["']$/g, "")] as const] : []; });
  return <div className="markdown">
    {!!properties.length && <dl className="properties">{properties.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{/^\[.*\]$/.test(value) ? value.slice(1, -1).split(",").map(v => <span className="tag" key={v}>{v.trim()}</span>) : value}</dd></div>)}</dl>}
    {blocks(lines, end, { open, changed, mark })}</div>;
}
/** The names that people write after the three marks, and the one that the colours know. */
export const ALSO: Readonly<Record<string, string>> = { csharp: "cs", "c#": "cs", typescript: "ts", javascript: "js", python: "py", bash: "sh", shell: "sh", powershell: "ps1", postgres: "sql", postgresql: "sql", mysql: "sql", tsql: "sql", yml: "yaml", golang: "go", rust: "rs", kotlin: "kt" };
function Code({ language, text }: { language: string; text: string }) {
  const known = language.toLowerCase(), as = `x.${ALSO[known] ?? known}`;
  return <pre>{language && <span className="doced-language" aria-hidden="true">{language}</span>}<code>{language ? text.split("\n").map((line, i) => <Fragment key={i}>{i > 0 && "\n"}{paint(as, line).map((t, n) => t.kind ? <span key={n} className={`c-${t.kind}`}>{t.text}</span> : t.text)}</Fragment>) : text}</code></pre>;
}
function blocks(lines: readonly string[], first: number, options: Options): ReactNode[] {
  const out: ReactNode[] = [];
  for (let i = first; i < lines.length;) {
    const start = i, line = lines[start]!, { kind, end } = blockAt(lines, start);
    i = end;
    if (kind === "hidden" || kind === "blank") continue;
    let block: ReactNode;
    if (kind === "code") {
      const fence = FENCE.exec(line)!, closed = end - 1 > start && lines[end - 1]!.trim().startsWith(fence[1]!);
      block = <Code language={fence[2]!} text={lines.slice(start + 1, closed ? end - 1 : end).join("\n")} />;
    } else if (kind === "title") {
      const heading = TITLE.exec(line)!, Tag = `h${Math.min(heading[1]!.length + 2, 6)}` as "h3";
      block = <Tag className={`md-${heading[1]!.length}`}>{inline(heading[2]!, options)}</Tag>;
    } else if (kind === "rule") block = <hr />;
    else if (kind === "table") {
      const [head, ...rest] = lines.slice(start, end).map(row => row.trim().slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replaceAll("\\|", "|")));
      block = <div className="scroll"><table><thead><tr>{head!.map((c, n) => <th key={n}>{inline(c, options)}</th>)}</tr></thead>
        <tbody>{rest.filter(r => !r.every(c => /^:?-+:?$/.test(c))).map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m}>{inline(c, options)}</td>)}</tr>)}</tbody></table></div>;
    } else if (kind === "list") block = list(lines.slice(start, end), options);
    else if (kind === "quote") {
      const quote = lines.slice(start, end).map(l => l.replace(/^>\s?/, "")), note = /^\[!(\w+)\][-+]?\s*(.*)$/.exec(quote[0]!);
      const [label, tone] = note ? NOTES[note[1]!.toLowerCase()] ?? [note[1]!, "info"] : ["", ""];
      block = note ? <div className={`callout ${tone}`}><b>{note[2] || label}</b>{blocks(quote.slice(1), 0, { open: options.open })}</div> : <blockquote>{blocks(quote, 0, { open: options.open })}</blockquote>;
    } else block = <p>{inline(lines.slice(start, end).join(" "), options)}</p>;
    let touched = false;
    for (let n = start + 1; n <= i; n++) touched ||= !!options.changed?.has(n);
    out.push(<div key={start} className={touched ? "touched" : undefined} data-lines={options.mark ? `${start}-${i}` : undefined}>{block}</div>);
  }
  return out;
}
function list(lines: readonly string[], options: Options): ReactNode {
  const depth = (l: string) => ITEM.exec(l)?.[1]!.replaceAll("\t", "    ").length ?? Infinity;
  const base = depth(lines[0]!);
  const items: { text: string; nested: string[] }[] = [];
  for (const line of lines) {
    const item = ITEM.exec(line), last = items.at(-1);
    if (item && (!last || depth(line) <= base)) items.push({ text: item[3]!, nested: [] });
    else if (item || last!.nested.length) last!.nested.push(line);
    else last!.text += ` ${line.trim()}`;
  }
  const Tag = /^\s*\d/.test(lines[0]!) ? "ol" : "ul";
  return <Tag start={Tag === "ol" ? parseInt(lines[0]!.trim(), 10) : undefined}>{items.map(({ text, nested }, n) => {
    const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
    return <li key={n} className={task ? "task" : undefined}>{task && <input type="checkbox" checked={task[1] !== " "} readOnly tabIndex={-1} aria-label={task[1] === " " ? "Pendente" : "Feito"} />}{inline(task ? task[2]! : text, options)}{!!nested.length && list(nested, options)}</li>;
  })}</Tag>;
}
function inline(text: string, options: Options): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part.replace(/<br\s*\/?>/gi, " ").replace(/<\/?[a-z][^>]*>/gi, "");
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    const wiki = /^!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(part), link = /^!?\[([^\]]*)\]\(([^)]*)\)$/.exec(part);
    if (wiki || link) {
      const target = (wiki ? wiki[1]! : link![2]!).replace(/\\$/, "");
      const label = wiki ? wiki[2] ?? target.split("/").pop()! : link![1]!;
      const go = options.open?.(target);
      return go ? <button key={i} type="button" className="link" onClick={go}>{label}</button> : <span key={i} className="md-link" title={target}>{label}</span>;
    }
    if (part.startsWith("**")) return <strong key={i}>{inline(part.slice(2, -2), options)}</strong>;
    if (part.startsWith("~~")) return <del key={i}>{inline(part.slice(2, -2), options)}</del>;
    if (part.startsWith("==")) return <mark key={i}>{inline(part.slice(2, -2), options)}</mark>;
    return <em key={i}>{inline(part.slice(1, -1), options)}</em>;
  });
}
