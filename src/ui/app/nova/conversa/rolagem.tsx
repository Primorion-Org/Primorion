import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons.tsx";

/** Follows what arrives, unless the person went up to read. Then a button brings them back. */
export function Feed({ children, first, mark, waiting, jump, call, end: newest }: { /** Something waits for the person, and it is out of sight: a button takes there. */ call: Readonly<{ id: string; words: string; bad: boolean }> | null; /** What came last is of a request, and not a message. */ end: boolean; children: ReactNode; /** The first message on the screen. */ first: number; mark: string; waiting: boolean; /** The message of what was just made: the person is taken to it, wherever they were. */ jump: number }) {
  const box = useRef<HTMLDivElement>(null), inside = useRef<HTMLDivElement>(null), stays = useRef(true), low = useRef(false), /** Where it was left by the program: being there is not going up to read. */ aimed = useRef(-9), aim = useRef({ newest, waiting }), rolled = useRef(0), [away, setAway] = useState(false), before = useRef({ first, height: 0, waiting: false });
  aim.current = { newest, waiting };
  /** The end, but never past the beginning of the last one: a long answer is read from its first line. */
  const settle = () => { if (low.current) return end(); const e = box.current, all = inside.current, last = all && (aim.current.newest ? all.lastElementChild : [...all.children].findLast(x => x.matches(aim.current.waiting ? ".talk2-me" : ".talk2-me, .talk2-ai, .talk2-done, .talk2-event")) ?? all.lastElementChild); if (!e || !last) return; const top = last.getBoundingClientRect().top - e.getBoundingClientRect().top + e.scrollTop - 14; e.scrollTop = aimed.current = Math.max(0, Math.min(e.scrollHeight - e.clientHeight, top)); };
  const end = (smooth = false) => { const e = box.current; if (e) e.scrollTo({ top: e.scrollHeight, behavior: smooth && !document.documentElement.hasAttribute("data-still") ? "smooth" : "auto" }); };
  useLayoutEffect(() => {
    const e = box.current!, was = before.current; before.current = { first, height: e.scrollHeight, waiting };
    // The older ones come above, and what the person was reading does not move.
    if (was.first && first < was.first) { stays.current = false; e.scrollTop += e.scrollHeight - was.height; return; }
    if (waiting !== was.waiting) low.current = false; if (waiting && !was.waiting) stays.current = true;
    if (stays.current) settle();
  }, [first, mark, waiting]);
  // Only what was made with this one open: another conversation does not take the place of the cursor.
  const jumped = useRef(jump);
  useLayoutEffect(() => {
    if (jumped.current === jump) return; jumped.current = jump;
    const e = box.current!, to = jump ? e.querySelector<HTMLElement>(`[data-said="${jump}"]`) : null; if (!to) return;
    stays.current = true; low.current = false; settle();
    to.focus({ preventScroll: true });
  }, [jump]);
  // A card that opens or an answer that grows keeps the end in sight.
  useEffect(() => { const watch = new ResizeObserver(() => { if (stays.current) settle(); }); watch.observe(inside.current!); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  const [hidden, setHidden] = useState(false), card = call?.id ?? "";
  useEffect(() => { setHidden(false); const it = card && inside.current?.querySelector(`[data-viv="${card}"]`); if (!it) return; const watch = new IntersectionObserver(([e]) => setHidden(!e!.isIntersecting), { root: box.current, threshold: .2 }); watch.observe(it); return () => watch.disconnect(); }, [card, mark]);
  return <div className="talk2-middle">{call && hidden && <button type="button" className={`viv-call ${call.bad ? "is-bad" : ""}`} onClick={() => { stays.current = false; const it = inside.current?.querySelector<HTMLElement>(`[data-viv="${card}"]`); it?.scrollIntoView({ block: "start", behavior: document.documentElement.hasAttribute("data-still") ? "auto" : "smooth" }); it?.focus({ preventScroll: true }); }}><Icon name="alert" />{call.words}. Ver</button>}<div ref={box} className="talk2-feed" tabIndex={0} role="log" aria-label="Falas da conversa" onScroll={e => { const t = e.currentTarget, near = t.scrollHeight - t.scrollTop - t.clientHeight < 60; stays.current = near || Math.abs(t.scrollTop - aimed.current) < 2; if (!near && t.scrollTop < rolled.current) low.current = false; rolled.current = t.scrollTop; setAway(!near); }}><div ref={inside}>{children}</div></div>
    {away && <button type="button" className="secondary talk2-down" aria-label="Ir para o fim" onClick={() => { stays.current = true; low.current = true; end(true); }}><Icon name="down" />Ir para o fim</button>}</div>;
}
