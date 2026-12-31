/** The database of a conversation: which one, beside "Quem responde", and what was consulted in it. Asks the server once when the conversation opens, and never by the clock. */
import { useEffect, useState } from "react";
import type { Entry } from "../../../bancos/registro.ts";
import { api } from "../api.ts";
import { Dialog, Empty, Go } from "../ui.tsx";
import { LogList } from "./bancos.tsx";

type Seen = Readonly<{ chosen: string | null; connections: readonly Readonly<{ id: string; name: string; kind: string }>[]; able: readonly Readonly<{ id: string; name: string }>[]; log?: readonly Entry[] }>;
/** `chat`: the id of the conversation, or nothing while it has no message yet (the choice then goes to the conversation that is born). */
export function BankPicker({ chat, using, disabled }: { chat: string | null; using: string | undefined; disabled: boolean }) {
  const [seen, setSeen] = useState<Seen | null>(null), [log, setLog] = useState<readonly Entry[] | null>(null), at = chat ?? "nova";
  useEffect(() => { let live = true; api<Seen>(`bancos/chat/${at}`).then(s => { if (live) setSeen(s); }, () => {}); return () => { live = false; }; }, [at]);
  if (!seen?.connections.length) return null;
  const pick = (id: string) => void api<Seen>(`bancos/chat/${at}`, { id: id || null }).then(setSeen, () => {});
  const can = seen.able.some(a => a.id === using), name = seen.able[0]?.name ?? "Claude Code";
  return <>
    <label><span>Banco</span><select value={seen.chosen ?? ""} disabled={disabled} onChange={e => pick(e.target.value)} title="A IA consulta este banco, só para leitura. O que ela ler vai para a Anthropic."><option value="">Nenhum</option>{seen.connections.map(c => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}</select></label>
    {seen.chosen && chat && <span className="bnc-pick"><button type="button" className="ref" onClick={() => void api<Seen>(`bancos/chat/${chat}`).then(s => setLog(s.log ?? []), () => setLog([]))}>Ver consultas</button></span>}
    {seen.chosen && !can && <small className="bnc-note" role="status">Só o {name} consulta o banco. Escolha o {name} em “Quem responde”, ou a resposta virá sem o banco.</small>}
    {log && <Dialog title="O que foi consultado nesta conversa" onClose={() => setLog(null)} wide><div className="bnc-box">
      <p className="muted">Só o que a IA pediu ao banco. Os dados lidos não ficam guardados aqui.</p>
      {log.length ? <LogList log={log} /> : <Empty title="Nada foi consultado ainda" />}
      <div className="row bnc-end"><Go to="configuracoes/conexoes">Abrir Conexões</Go><button type="button" className="primary" data-first onClick={() => setLog(null)}>Fechar</button></div></div></Dialog>}
  </>;
}
