/** The parts of the screens that load only when they open come one by one, while the computer has nothing to do, so that the first click finds them here. */
const PARTS = [() => import("./projects.tsx"), () => import("./panel.tsx"), () => import("./chat.tsx"), () => import("./project-new.tsx"), () => import("./docs.tsx"), () => import("./connections.tsx"), () => import("./ias-chave.tsx")];
let next = 0;
export function bringParts(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined, off = false;
  const free = (run: () => void) => { if (typeof requestIdleCallback === "function") requestIdleCallback(run); else run(); };
  // A part that did not come is asked again by its own screen, which says what happened.
  const one = () => { if (off || next >= PARTS.length) return; timer = setTimeout(() => free(() => { if (!off) void PARTS[next++]!().catch(() => {}).then(one); }), 250); };
  timer = setTimeout(one, 1500);
  return () => { off = true; clearTimeout(timer); };
}
