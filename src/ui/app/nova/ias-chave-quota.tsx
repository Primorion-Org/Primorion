/** What was used today of an AI: whose number it is, always said. Shared by Configurações and the conversation. */
import type { CSSProperties } from "react";
import type { QuotaLine, QuotaView } from "../../../integrations/quota.ts";
import { keyedAi } from "../../../chat/providers.ts";

export const number = (n: number) => n.toLocaleString("pt-BR");
export const gigas = (bytes: number) => `${(bytes / 1e9).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;
/** What to expect of a model of this computer, by what the Diagnóstico knows of it. `card` undefined: not looked yet. */
export function localAdvice(memoryBytes: number, card: Readonly<{ name: string; memoryGb: number }> | null | undefined) {
  const gb = Math.round(memoryBytes / 1024 ** 3), weak = gb < 16 || card === null || !!card && card.memoryGb < 6;
  const here = `${gb} GB de memória${card === undefined ? "" : card ? ` e placa de vídeo com ${card.memoryGb} GB` : " e nenhuma placa de vídeo da NVIDIA encontrada"}`;
  return { weak, text: weak ? `Não recomendo neste computador (${here}): cada resposta pode demorar minutos. Uma IA pela internet responde bem mais rápido.` : `Este computador tem ${here}. Modelos pequenos devem responder bem; os grandes podem demorar minutos.` };
}
export function TalkSign({ id, size = 40 }: { id: string; size?: number }) {
  const [letters, colour] = keyedAi(id)?.sign ?? ["Ol", "#374151"];
  return <span className="aik-sign" style={{ "--sign": colour, "--tile": `${size}px` } as CSSProperties} aria-hidden="true">{letters}</span>;
}
/** The one that is closest to the end, for where only one fits. */
export const tightest = (q: QuotaView): QuotaLine => [...q.lines].sort((a, b) => (b.limit ? b.used / b.limit : -1) - (a.limit ? a.used / a.limit : -1))[0]!;
export const lineText = (l: QuotaLine) => l.limit ? `${number(l.used)} de ${number(l.limit)} ${l.what}` : l.what === "pedidos" ? `${number(l.used)} ${l.used === 1 ? "pedido" : "pedidos"}` : `${number(l.used)} tokens`;
export function Bar({ line, level }: { line: QuotaLine; level: QuotaView["level"] }) {
  if (!line.limit) return null;
  const share = Math.min(100, Math.floor(line.used / line.limit * 100));
  return <span className={`aik-bar ${share >= 100 ? "aik-over" : share >= 80 ? "aik-near" : ""}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} aria-label={`Usado hoje: ${lineText(line)}`} data-level={level}><i style={{ width: `${Math.max(line.used ? 3 : 0, share)}%` }} /></span>;
}
export const renewsAt = (q: QuotaView) => q.renewsAt ? `Renova em ${new Date(q.renewsAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.` : q.renews && q.renews !== "não informado" ? `Renova ${q.renews}.` : "O serviço não informa quando renova.";
/** Everything about the use of today. */
export function Used({ of: q }: { of: QuotaView }) {
  return <div className="aik-use">{q.lines.map(l => <div key={l.what}><p><b>{lineText(l)}</b> hoje</p><Bar line={l} level={q.level} /><small>{l.source === "servico" ? "Número do serviço." : `Conta do Primorion, só do que saiu daqui.${l.limitFrom === "pagina" ? " O limite é o da página do serviço." : l.limit ? "" : " O serviço não informou o limite."}`}</small></div>)}
    {q.unknown > 0 && <small>{q.unknown === 1 ? "Em uma resposta, o serviço não disse" : `Em ${q.unknown} respostas, o serviço não disse`} quantos tokens usou.</small>}<small>{renewsAt(q)}</small></div>;
}
