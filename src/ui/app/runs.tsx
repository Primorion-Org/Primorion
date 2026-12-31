import { useEffect, useState } from "react";
import { Skeleton } from "./nova/motion.tsx";
import { isFinalApproval, type Workflow } from "../../workflows/definition.ts";
import { Order } from "./nova/pedido-door.tsx";
import { RunList, type Show } from "./nova/runs.tsx";
import { api, type Run, type RunDetail } from "./api.ts";
import { useApp } from "./ui.tsx";

export type Pace = Run["pace"];
export const PACE: Record<Pace, readonly [string, string, string]> = {
  etapa: ["A cada etapa", "Faz uma etapa, salva e espera você mandar continuar.", "Avançar uma etapa"],
  decisao: ["Só nas decisões", "Anda sozinho e para quando precisa do seu sim: aprovar o design, rodar os testes e aprovar o resultado.", "Continuar até precisar de mim"],
  fim: ["Só no fim", "Decide o caminho sozinho e espera você para aprovar o resultado. Antes do primeiro teste pede a sua autorização uma vez, e de novo só se o comando mudar: os testes rodam no seu computador, com o seu acesso e com internet. Para também se a IA tiver uma pergunta, em erro ou limite.", "Continuar até a aprovação final"],
};
/** What this workflow asks of the person, in order. */
const RESULT = "aprovar o resultado";
export function decisionsOf(flow: Workflow, runsTests: boolean): string[] {
  return flow.nodes.flatMap(n => {
    if (n.kind === "gate") return runsTests ? ["autorizar os testes"] : [];
    if (n.kind !== "approval") return [];
    return [isFinalApproval(flow, n.id) ? RESULT : n.name.charAt(0).toLowerCase() + n.name.slice(1)];
  });
}
const sentence = (items: readonly string[]) => items.length > 1 ? `${items.slice(0, -1).join(", ")} e ${items.at(-1)}` : items[0] ?? "";
export function PacePicker({ value, onChange, decisions, disabled = false, legend = "Quando o pedido para e espera você", slim = false }: { value: Pace; onChange: (value: Pace) => void; /** Left out where the workflow is not known. */ decisions?: readonly string[]; disabled?: boolean; legend?: string; /** The names in one line, and only the chosen one explained. */ slim?: boolean }) {
  // The tests are never decided alone the first time: they run on the computer of the person, with their access and with the internet.
  const TESTS = "autorizar os testes", alone = (decisions ?? []).filter(d => d !== RESULT && d !== TESTS), tests = (decisions ?? []).includes(TESTS);
  const about = (p: Pace) => !decisions || p === "etapa" ? PACE[p][1] : !decisions.length ? (p === "decisao" ? "Este fluxo não pede nenhuma decisão. Só para se a IA tiver uma pergunta, em erro ou limite." : PACE[p][1])
    : p === "decisao" ? `Anda sozinho e espera você para: ${sentence(decisions)}.` : `${alone.length ? `Não espera você para ${sentence(alone)}: decide sozinho. ` : ""}${tests ? "Antes do primeiro teste pede a sua autorização uma vez, e de novo só se o comando mudar: os testes rodam no seu computador, com o seu acesso e com internet. " : ""}${decisions.includes(RESULT) ? "No fim, espera você aprovar o resultado. " : ""}Para antes se a IA tiver uma pergunta, em erro ou limite.`;
  if (slim) return <Slim legend={legend} name="pace" value={value} onChange={onChange} options={(Object.keys(PACE) as Pace[]).map(p => [p, PACE[p][0], about(p)] as const)} />;
  return <fieldset className="places pace" disabled={disabled}><legend>{legend}</legend>{(Object.keys(PACE) as Pace[]).map(p => <label key={p} className={value === p ? "on" : ""}><input type="radio" name="pace" checked={value === p} onChange={() => onChange(p)} /><span><b>{PACE[p][0]}</b><small>{about(p)}</small></span></label>)}</fieldset>;
}
/** Few choices side by side, with one sentence about the one that is chosen. */
export function Slim<T extends string>({ legend, name, value, options, onChange, off = () => false }: { legend: string; name: string; value: T; options: readonly (readonly [T, string, string])[]; onChange: (v: T) => void; off?: (v: T) => boolean }) {
  return <fieldset className="slim"><legend>{legend}</legend><div>{options.map(([v, label]) => <label key={v} className={v === value ? "on" : ""}><input type="radio" name={name} checked={v === value} disabled={off(v)} onChange={() => onChange(v)} />{label}</label>)}</div><small>{options.find(([v]) => v === value)?.[2]}</small></fieldset>;
}
export const thousands = (n: number) => n >= 1e6 ? `${(n / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : n >= 1000 ? `${Math.round(n / 1000).toLocaleString("pt-BR")} mil` : String(n);
export type Deliver = NonNullable<Run["snapshot"]["deliver"]>;
export const DELIVER: Record<Deliver, readonly [string, string]> = {
  documentos: ["Só documentação", "Requisitos, decisões e desenho. Nenhum código."],
  completo: ["Documentação e código", "A funcionalidade pronta e testada, com o README."],
  codigo: ["Só código", "A funcionalidade pronta e testada."],
};

export { withoutAi } from "./without-ai.ts";
/** The list already filtered, for who arrives from a number of the Painel or from the Início. */
const SHOWS: Readonly<Record<string, Show>> = { esperando: "waiting", andando: "live", encerrados: "done" };
export function Runs({ id }: { id?: string }) {
  const { state, act, busy } = useApp();
  const fresh = id === "nova", show = SHOWS[id ?? ""], summary = state.runs.find(r => r.id === id);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setError("");
    if (id && !fresh && !show) api<RunDetail>(`runs/${id}`).then(d => { if (current) setDetail(d); }, e => { if (current) { setDetail(null); setError(e.message); } });
    return () => { current = false; };
  }, [id, summary?.version, summary?.working, summary?.working ? state.now : 0]);
  // The copy of the folder is being made: the step begins in a moment, and the next answer of the program could take five seconds.
  const [turn, setTurn] = useState(0), preparing = !!detail?.working && !detail.current && !detail.talking;
  useEffect(() => { if (!preparing) return; const t = setTimeout(() => { api<RunDetail>(`runs/${id}`).then(setDetail, () => {}).finally(() => setTurn(n => n + 1)); }, 1200); return () => clearTimeout(t); }, [preparing, turn, id]);
  const command = (action: string, body: unknown, done?: string) => act(async () => setDetail(await api<RunDetail>(`runs/${id}/${action}`, body)), done);
  return !id || fresh || show ? <RunList start={fresh} show={show} /> : error ? <p className="notice bad" role="alert">{error}</p> : detail && detail.run.id === id ? <Order key={id} detail={detail} busy={busy} command={command} /> : <Skeleton rows={4} />;
}

