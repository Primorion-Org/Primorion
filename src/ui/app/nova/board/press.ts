/** One gesture with the mouse, from the button that goes down to the one that goes up. Every gesture of the board is made with this, so that all of them begin, end and are given up in the same way. */
export type Press = Readonly<{ /** At most once for each drawing of the screen. */ move: (e: PointerEvent) => void; /** `moved`: it was a gesture and not a click. */ end: (e: PointerEvent, moved: boolean) => void; /** Esc, or the window lost the mouse: everything as it was. */ cancel: () => void }>;

/** The click that the browser makes at the end of a gesture is not a click of the person. */
function swallow() { const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); }; addEventListener("click", stop, { capture: true, once: true }); setTimeout(() => removeEventListener("click", stop, { capture: true })); }
let busy = false;
export function press(first: Readonly<{ pointerId: number; clientX: number; clientY: number }>, room: number, on: Press): void {
  if (busy) return; busy = true;
  let moved = false, over = false, frame = 0, last: PointerEvent | null = null;
  const leave = () => { busy = false; cancelAnimationFrame(frame); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", drop); removeEventListener("blur", drop); removeEventListener("keydown", key, { capture: true }); };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== first.pointerId || over || !moved && Math.hypot(e.clientX - first.clientX, e.clientY - first.clientY) < room) return;
    moved = true; last = e; frame ||= requestAnimationFrame(() => { frame = 0; if (!over && last) on.move(last); });
  };
  const up = (e: PointerEvent) => { if (e.pointerId !== first.pointerId) return; leave(); if (moved || over) swallow(); if (over) return; if (moved) on.move(e); on.end(e, moved); };
  const drop = () => { leave(); if (!over) on.cancel(); };
  // The button is still down: what comes until it goes up is nothing.
  const key = (e: KeyboardEvent) => { if (e.key !== "Escape" || !moved) return; e.preventDefault(); e.stopImmediatePropagation(); if (!over) { over = true; on.cancel(); } };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", drop); addEventListener("blur", drop); addEventListener("keydown", key, { capture: true });
}
