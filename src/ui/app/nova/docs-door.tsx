/** The way into the documents. What reads and what writes come only when each one is used, so the opening of the program does not carry them. */
import "./docs.css";
import "./docs-live.css";
import { useEffect, useState, type ComponentProps } from "react";
import type { Docs } from "./docs.tsx";

export { guardDocs, leaveDocs } from "./docs-guard.ts";

let ready: typeof Docs | null = null;
export function DocsDoor(props: ComponentProps<typeof Docs>) {
  const [Screen, setScreen] = useState<typeof Docs | null>(() => ready), [lost, setLost] = useState(false);
  useEffect(() => { if (!Screen) import("./docs.tsx").then(m => { ready = m.Docs; setScreen(() => m.Docs); }, () => setLost(true)); }, []);
  return Screen ? <Screen {...props} /> : lost ? <p className="notice bad row"><span>Não consegui abrir esta parte da tela.</span><button className="secondary" onClick={() => location.reload()}>Carregar de novo</button></p> : <p className="muted">Abrindo…</p>;
}
