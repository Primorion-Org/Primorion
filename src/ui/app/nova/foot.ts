import { useLayoutEffect, useRef } from "react";

/** The height of what is fixed at the foot of a page: the notices of the corner stay above it, and move nothing. */
export function useFoot(on = true) {
  const foot = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement, e = foot.current; if (!e) return;
    const look = () => root.style.setProperty("--ped-foot", `${Math.ceil(e.getBoundingClientRect().height)}px`), size = new ResizeObserver(look);
    look(); size.observe(e); return () => { size.disconnect(); root.style.removeProperty("--ped-foot"); };
  }, [on]);
  return foot;
}
