/** The Primorion behaves as a program, not as a page: only what is worth copying can be selected, Ctrl+A chooses one text, and the right button shows only what works there.
 * A screen with a menu of its own calls `preventDefault()` in its `onContextMenu`, and nothing here opens. It can draw it with `showMenu`. */
import "./desk.css";

/** What can be selected and copied. The same list is in desk.css. A text of a screen joins with `data-copy`. */
const COPY = "pre, code, .code, .markdown, .doc-body, .pre, .path, .command, .facts dd, .notice:is(.bad, .warn), [role=alert], .toast > span, [data-copy]";
const NEVER = "button, [role=button], summary, label, select, nav", TYPED = /^(text|search|url|email|tel|number|password)$/;
type Typing = HTMLInputElement | HTMLTextAreaElement;
export type Choice = Readonly<{ label: string; /** A text returned stays in the menu, in place of the choices. */ does: () => void | string | Promise<void | string> }>;

const element = (t: EventTarget | null) => t instanceof Element ? t : null;
const fieldAt = (at: Element | null): Typing | null => { const f = at?.closest<Typing>("input, textarea"); return f && (f.tagName === "TEXTAREA" || TYPED.test(f.type)) && !f.disabled ? f : null; };
/** The whole text around this place: the answer of the AI, and not only the word in `code` inside it. */
function textAt(at: Element | null): HTMLElement | null {
  if (!at || at.closest(NEVER)) return null;
  let found: HTMLElement | null = null;
  for (let e = at.closest<HTMLElement>(COPY); e; e = e.parentElement?.closest<HTMLElement>(COPY) ?? null) found = e;
  return found && getComputedStyle(at).userSelect !== "none" ? found : null;
}
const chooseAll = (text: HTMLElement) => getSelection()?.selectAllChildren(text);

let menu: HTMLElement | null = null, before: HTMLElement | null = null;
const isOpen = () => !!menu?.isConnected;
function close(back = true): void { if (!menu) return; const had = menu.contains(document.activeElement); menu.remove(); menu = null; if (back && had && before?.isConnected) before.focus({ preventScroll: true }); before = null; }
/** Opens the small menu at this place of the window, over everything, also over an open box. */
export function showMenu(x: number, y: number, choices: readonly Choice[]): void {
  close(); if (!choices.length) return;
  const box = menu = document.createElement("div"); before = document.activeElement as HTMLElement | null;
  box.className = "desk-menu"; box.popover = "manual"; box.setAttribute("role", "menu"); box.setAttribute("aria-label", "O que dá para fazer aqui");
  for (const { label, does } of choices) {
    const b = document.createElement("button"); b.type = "button"; b.tabIndex = -1; b.setAttribute("role", "menuitem"); b.textContent = label;
    b.onclick = async () => {
      // The field has the focus again before anything is done in it.
      if (before?.isConnected) before.focus({ preventScroll: true });
      const said = await does(); if (menu !== box) return;
      if (!said) return close();
      const p = document.createElement("p"); p.setAttribute("role", "status"); p.textContent = said; box.replaceChildren(p); place();
    };
    box.append(b);
  }
  const place = () => { box.style.left = `${Math.max(6, Math.min(x, innerWidth - box.offsetWidth - 6))}px`; box.style.top = `${Math.max(6, y + box.offsetHeight + 6 > innerHeight ? y - box.offsetHeight : y)}px`; };
  document.body.append(box); box.showPopover(); place(); box.querySelector("button")!.focus({ preventScroll: true });
}

const copyAddress = (link: string) => navigator.clipboard.writeText(link).then(() => {}, () => "Não consegui copiar o endereço.");
async function paste(field: Typing): Promise<void | string> {
  let text: string;
  try { text = await navigator.clipboard.readText(); } catch { return "Não consegui colar por aqui. Use Ctrl+V."; }
  field.focus({ preventScroll: true });
  // As if it was typed: Ctrl+Z undoes it, and the screen knows that the field changed.
  if (text) document.execCommand("insertText", false, text);
}
/** Only what works there. A password is never copied. */
function choicesFor(at: Element | null): Choice[] {
  const link = at?.closest<HTMLAnchorElement>("a[href]"), field = fieldAt(at);
  if (link) return /^https?:$/.test(link.protocol) && link.origin !== location.origin ? [{ label: "Abrir no navegador", does: () => link.click() }, { label: "Copiar o endereço", does: () => copyAddress(link.href) }] : [];
  if (field) {
    const some = field.type === "number" ? !!getSelection()?.toString() : field.selectionStart !== field.selectionEnd, takes = !field.readOnly, shown = field.type !== "password";
    return [...(some && takes && shown ? [{ label: "Recortar", does: () => void document.execCommand("cut") }] : []), ...(some && shown ? [{ label: "Copiar", does: () => void document.execCommand("copy") }] : []),
      ...(takes ? [{ label: "Colar", does: () => paste(field) }] : []), ...(field.value ? [{ label: "Selecionar tudo", does: () => field.select() }] : [])];
  }
  const text = textAt(at), chosen = getSelection(); if (!text) return [];
  const some = !!chosen?.toString().trim() && chosen.containsNode(text, true);
  return [some ? { label: "Copiar", does: () => void document.execCommand("copy") } : { label: "Copiar tudo", does: () => { chooseAll(text); document.execCommand("copy"); } }, { label: "Selecionar tudo", does: () => chooseAll(text) }];
}

/** The text where the person last clicked or arrived with the keyboard. */
let last: Element | null = null, pressing = false;
// The press of the mouse gives the focus to what is around the text, as the open box. The text is still the one that was clicked.
addEventListener("focusin", e => { if (!pressing && !menu?.contains(e.target as Node)) last = element(e.target); }, true);
for (const end of ["pointerup", "pointercancel", "keydown"]) addEventListener(end, () => { pressing = false; }, true);
addEventListener("pointerdown", e => {
  const at = element(e.target); if (menu?.contains(at)) { e.preventDefault(); return; }
  close(false); last = at; pressing = true;
  // What is chosen in a field is of the field. Taken from here, the browser loses the cursor and pulls the screen to it.
  if (e.button === 0 && !textAt(at) && !fieldAt(at) && !fieldAt(document.activeElement!) && !element(getSelection()?.anchorNode?.parentNode ?? null)?.closest("[contenteditable]")) getSelection()?.removeAllRanges();
}, true);
// The mouse pressed on the menu does not take the focus from it, nor the selection from the text.
addEventListener("mousedown", e => { if (menu?.contains(e.target as Node)) e.preventDefault(); }, true);
for (const gone of ["wheel", "resize", "blur", "hashchange"]) addEventListener(gone, e => { if (e.target === window || gone === "wheel") close(gone !== "hashchange"); }, { capture: true, passive: true });
addEventListener("contextmenu", e => {
  // In a browser, Shift and the right button still bring the menu of the browser.
  if (e.defaultPrevented || !PROGRAM && e.shiftKey && e.button === 2) return;
  e.preventDefault(); const at = element(e.target); if (menu?.contains(at)) return;
  const by = at?.getBoundingClientRect(), mouse = e.button === 2; showMenu(mouse || !by ? e.clientX : by.left + 12, mouse || !by ? e.clientY : Math.min(by.bottom, innerHeight - 40), choicesFor(at));
});
// Before any box: with the menu open, Esc closes only the menu.
addEventListener("keydown", e => {
  if (!isOpen()) return;
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
  const all = [...menu!.querySelectorAll("button")], now = all.indexOf(document.activeElement as HTMLButtonElement), to = { ArrowDown: now + 1, ArrowUp: now - 1 + all.length, Home: 0, End: all.length - 1 }[e.key];
  e.stopImmediatePropagation();
  if (to !== undefined) { e.preventDefault(); all[to % all.length]?.focus(); } else if (e.key !== "Enter" && e.key !== " " || now < 0) { e.preventDefault(); close(); }
}, true);
addEventListener("keydown", e => {
  if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "a") return;
  const at = element(e.target); if (fieldAt(at) || at?.closest("[contenteditable]")) return;
  e.preventDefault(); const text = textAt(last?.isConnected ? last : at); if (text) chooseAll(text); else getSelection()?.removeAllRanges();
});

/** One of the windows of the program, and not a browser. The small ones are known by their address. */
export const PROGRAM = !!window.primorionJanela || ["#/instalador", "#/bandeja"].includes(location.hash);
if (PROGRAM) {
  // What belongs to a browser and only disturbs here: printing, saving the page, loading it again, its code, the downloads and the cursor of F7. Ctrl+Shift+R still loads again, for who really wants it.
  addEventListener("keydown", e => { const alone = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey; if (alone ? ["F5", "F7"].includes(e.key) : e.ctrlKey && !e.altKey && !e.shiftKey && ["p", "s", "r", "u", "j", "o"].includes(e.key.toLowerCase())) e.preventDefault(); }, true);
  addEventListener("dragstart", e => { if (!fieldAt(element(e.target))) e.preventDefault(); }, true);
  // An address of the Primorion never goes to another window.
  const own = (e: MouseEvent) => element(e.target)?.closest<HTMLAnchorElement>('a[href^="#"]');
  addEventListener("auxclick", e => { if (e.button === 1 && own(e)) e.preventDefault(); }, true);
  addEventListener("click", e => { const link = own(e); if (link && (e.ctrlKey || e.shiftKey || e.metaKey) && !link.matches(".skip")) { e.preventDefault(); location.hash = link.hash; } }, true);
}
