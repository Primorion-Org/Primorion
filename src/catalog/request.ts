/** What a person wrote in one box, taken apart: what they want and how to know it is ready. Pure code, shared with the interface. */
export type Asked = Readonly<{ objective: string; criteria: readonly string[] }>;
const HEAD = /^\s*(?:#{1,6}\s*|\*\*|__)?\s*(?:crit[ée]rios?(?:\s+de\s+(?:aceite|aceita[çc][ãa]o|pronto))?|pronto\s+quando|como\s+saber\s+que\s+(?:ficou|est[áa])\s+pronto)\s*(?:\*\*|__)?\s*(?::\s*(?:\*\*|__)?\s*(.*))?$/i;
/** Another title ends the list: what comes after it is about the request again. */
const OTHER = /^\s*(?:#{1,6}\s+\S.*|\*\*[^*]+\*\*:?|\p{Lu}[^.:!?]{1,50}:)\s*$/u;
const item = (line: string) => line.replace(/^\s*(?:[-*•–]|\[[ xX]?\]|\d{1,2}[.)])\s+/, "").replace(/^\[[ xX]?\]\s+/, "").trim();
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One per line, without the marks of a list, and none twice. */
export function lines(...texts: readonly string[]): string[] {
  const seen = new Set<string>();
  return texts.flatMap(t => t.split("\n")).map(item).filter(t => { const key = plain(t) || t; return !!t && !seen.has(key) && !!seen.add(key); });
}
export function takeApart(text: string): Asked {
  const objective: string[] = [], criteria: string[] = [];
  let inside = false;
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const head = HEAD.exec(line);
    if (head) { inside = true; if (head[1]?.trim()) criteria.push(head[1]); continue; }
    if (inside && OTHER.test(line) && !/^\s*[-*•]\s/.test(line)) inside = false;
    (inside ? criteria : objective).push(line);
  }
  const rest = objective.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  // Only the list was written: it is the request itself, and nothing is taken out of it.
  return rest ? { objective: rest, criteria: lines(criteria.join("\n")) } : { objective: text.trim(), criteria: [] };
}
/** A short name from the first line, never cut in the middle of a word. */
export function shortName(text: string, max = 60): string {
  const first = item(text.trim().split("\n")[0] ?? "").replace(/^#+\s*/, "").replace(/[\s.:;,]+$/, "");
  if (first.length <= max) return first;
  const cut = first.slice(0, max + 1), at = cut.lastIndexOf(" ");
  return (at > max / 3 ? cut.slice(0, at) : first.slice(0, max)).replace(/[\s,;:.]+$/, "").replace(/(?:\s+(?:e|ou|de|da|do|das|dos|com|para|em|no|na|o|a|os|as|um|uma|que))+$/i, "");
}
const EMPTY = new Set(["para", "como", "criar", "crie", "fazer", "faca", "tela", "sistema", "novo", "nova", "dentro", "projeto", "funcionalidade", "deve", "quero"]);
const words = (text: string) => new Set(plain(text).split(" ").filter(w => w.length > 3 && !EMPTY.has(w)));
/** Whether two requests ask for the same thing: the same name, or almost all the same words. */
export function alike(a: Readonly<{ title: string; objective: string }>, b: Readonly<{ title: string; objective: string }>): boolean {
  if (plain(a.title) && plain(a.title) === plain(b.title)) return true;
  const one = words(`${a.title} ${takeApart(a.objective).objective}`), two = words(`${b.title} ${takeApart(b.objective).objective}`), both = [...one].filter(w => two.has(w)).length;
  return both >= 3 && both / Math.max(one.size, two.size) >= 0.75;
}
export const sameName = (a: string, b: string) => !!plain(a) && plain(a) === plain(b);
/** What goes to the AIs when the person did not say it. */
export const NO_CRITERIA = "Não informados. No plano, proponha como saber que ficou pronto e siga essa lista.";
