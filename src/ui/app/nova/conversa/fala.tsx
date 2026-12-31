/** What was said: by the person, by an AI and by the Primorion. */
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "../icons.tsx";
import { length } from "./espera.tsx";

export const Mine = ({ text, about, files, children }: { /** What went along. */ files?: ReactNode; text: string; /** The question that it answers. */ about?: string | null; children?: ReactNode }) => <article className="talk2-me" aria-label="Você">{about && <small>{about}</small>}{files}<p data-copy>{text}</p>{children}</article>;
/** What the Primorion did or the person decided, in one line. */
export const Event = ({ icon = "check", children }: { icon?: IconName; children: ReactNode }) => <p className="talk2-event"><Icon name={icon} /><span>{children}</span></p>;
/** Under what an AI said: who it was, how long it took, and the copy. */
export function Foot({ who, ms, at, text, children }: { who: string; ms: number | null; /** The hour, already in words, where what was said is not all of the same moment. */ at?: string; /** What the copy takes. */ text: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(""), copy = () => void navigator.clipboard.writeText(text).then(() => setCopied("Copiado"), () => setCopied("Não consegui copiar")).then(() => setTimeout(() => setCopied(""), 2500));
  return <footer><small>{who}{ms !== null && `, em ${length(ms)}`}{at && `, às ${at}`}</small>{text && <button type="button" className="talk2-copy" aria-label="Copiar esta resposta" onClick={copy}><Icon name={copied === "Copiado" ? "check" : "copy"} /><span role="status">{copied || "Copiar"}</span></button>}{children}</footer>;
}
