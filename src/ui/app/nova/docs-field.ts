/** Places inside the field where a document is written, measured in a copy of it that nobody sees. */
const LETTERS = ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "tabSize", "paddingTop", "paddingLeft", "paddingRight", "boxSizing"] as const;
function copied<T>(field: HTMLTextAreaElement, work: (copy: HTMLElement) => T): T {
  const copy = document.createElement("div"), style = getComputedStyle(field);
  for (const p of LETTERS) copy.style[p] = style[p];
  Object.assign(copy.style, { position: "absolute", visibility: "hidden", top: "0", left: "0", width: `${field.clientWidth}px`, whiteSpace: "pre-wrap", overflowWrap: "break-word" });
  document.body.append(copy); try { return work(copy); } finally { copy.remove(); }
}
/** Where this place of the text is, from the corner of the field. */
export function spotAt(field: HTMLTextAreaElement, index: number): Readonly<{ top: number; left: number }> {
  return copied(field, copy => { const mark = document.createElement("span"); mark.textContent = "|"; copy.append(field.value.slice(0, index), mark, field.value.slice(index)); return { top: mark.offsetTop, left: mark.offsetLeft }; });
}
