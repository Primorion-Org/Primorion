/** The person is in another program, or the window is only kept beside the clock. A hidden window does not always say that it is hidden, but it never has the focus. */
export const isAway = () => document.documentElement.hasAttribute("data-away");
/** What only decorates stops after `wait` without the focus, and `back` runs when the person comes back. */
export function watchAway(back: () => void, wait = 15_000): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (away: boolean) => { if (away === isAway()) return; document.documentElement.toggleAttribute("data-away", away); dispatchEvent(new Event("primorion-longe")); if (!away) back(); };
  const left = () => { clearTimeout(timer); timer = setTimeout(() => set(true), wait); }, came = () => { clearTimeout(timer); set(false); };
  // Someone may be using the page without the window having told that it has the focus.
  const events = ["focus", "pointerdown", "pointermove", "keydown", "wheel"] as const, used = () => { if (isAway()) { came(); if (!document.hasFocus()) left(); } };
  addEventListener("blur", left); for (const e of events) addEventListener(e, e === "focus" ? came : used, { passive: true });
  if (!document.hasFocus()) left();
  return () => { clearTimeout(timer); removeEventListener("blur", left); for (const e of events) removeEventListener(e, e === "focus" ? came : used); };
}
