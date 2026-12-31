/** Pieces that the conversation and the request inside it use the same way. */
import { useEffect, useId, useState, type ReactNode } from "react";
import { api } from "../api.ts";
import { Ref, useApp } from "../ui.tsx";
import { Spinner } from "./motion.tsx";

/** A button that decides something says what happens, in sight. Only one of them is the main one. */
export const Acts = ({ children }: { children: ReactNode }) => <div className="talk2-acts">{children}</div>;
export function Act({ main, label, does, ...rest }: { main?: boolean; label: string; does: string; disabled?: boolean; onClick: () => void; "aria-expanded"?: boolean }) { const id = useId(); return <div className="talk2-act"><button type="button" className={main ? "primary" : "secondary"} aria-describedby={id} {...rest}>{label}</button><small id={id}>{does}</small></div>; }
/** The program opens the sign-in in the browser. What is said here is what the Primorion saw, never a guess. */
export function SignIn({ tool, since, busy, again, label = "Tentar de novo", ready = false, children }: { tool: string; since: number; busy: boolean; again: () => void; /** What the button says after the account is in. */ label?: string; /** The account is already in. */ ready?: boolean; children?: ReactNode }) {
  const { state, refresh } = useApp(), [asking, setAsking] = useState(false), [error, setError] = useState(""), now = state.installing, mine = now?.tool === tool && now.kind === "login" && now.at > since ? now : null, going = !!mine && ["running", "checking"].includes(mine.state), [entered, setGood] = useState(false), good = entered || ready; useEffect(() => { if (mine?.state === "done") setGood(true); }, [mine?.state]);
  const start = async () => { setAsking(true); setError(""); try { await api("diagnostics/install", { tool, kind: "login", show: false }); await refresh(); } catch (e) { const said = (e as Error).message; setError(/terminal/.test(said) ? "Não consegui abrir a entrada na conta por aqui." : said); } finally { setAsking(false); } };
  return <>{going ? <p role="status"><Spinner /> {mine.state === "checking" ? "Conferindo a conta." : mine.needs === "code" ? "O navegador mostrou um código? O aviso no canto da tela tem o botão para colar." : "Entre na conta pelo navegador que abriu. Eu espero aqui."}</p> : good ? <p role="status"><b>Conta conectada.</b> {label === "Tentar de novo" ? "Já dá para tentar de novo." : "Já dá para continuar."}</p> : (error || mine?.state === "failed") && <p role="alert">{error || "A conta não ficou conectada desta vez."} <Ref to="configuracoes/diagnostico">Ver no Diagnóstico</Ref></p>}
    <div className="row">{good ? <button className="primary" disabled={busy} onClick={again}>{label}</button> : !going && <button className="primary" disabled={asking} onClick={() => void start()}>{asking ? "Abrindo…" : "Entrar na conta"}</button>}{children}{!good && !going && <button className="secondary" disabled={busy} onClick={again}>Tentar de novo</button>}</div></>;
}
