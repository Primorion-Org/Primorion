/** Ajuda: the first steps, the questions by subject, where each thing is and what the words mean. One search for all of it. */
import { useState, type ReactNode } from "react";
import { api } from "../api.ts";
import { FIXED, HELP, WHERE, WORDS } from "../operations.tsx";
import { Go, Head, Markdown } from "../ui.tsx";
import { Icon, type IconName } from "./icons.tsx";
import "./help.css";

/** The first question of the list that matches says the subject. Anything new without one goes to the last. */
const SUBJECTS: readonly (readonly [key: string, name: string, icon: IconName, about: string, of: RegExp])[] = [
  ["comecar", "Começar", "rocket", "O primeiro projeto e as IAs que você usa.", /começo|crio|Quais IAs|peço só/],
  ["execucoes", "Pedidos", "play", "Acompanhar, corrigir, parar e aproveitar o resultado.", /resultado|trecho|perguntas|até o fim|retomo|paro tudo|efeito|editar um agente/],
  ["seguranca", "Segurança e testes", "shield", "O que é alterado, o que é conferido e onde ficam as senhas.", /altera|seguro|verificaç|senhas|revisa|regra/],
  ["guardar", "Guardar e enviar", "data", "Backup, onde ficam os dados e como passar algo para outra pessoa.", /envio|desinstalar|dados/],
];
const subjectOf = (question: string) => SUBJECTS.find(s => s[4].test(question)) ?? SUBJECTS.at(-1)!;
const FIRST: readonly (readonly [icon: IconName, title: string, text: string, to: string, label: string])[] = [
  ["spark", "Ative uma IA", "O Primorion usa as IAs que você já tem. Uma já basta.", "configuracoes/ias", "Abrir IAs"],
  ["folder", "Escolha uma pasta", "É o seu projeto. As IAs trabalham em uma cópia dela.", "projetos/novo", "Novo projeto"],
  ["pen", "Faça um pedido", "Escreva em português o que você quer, como pediria a uma pessoa.", "", "Abrir o Início"],
  ["check", "Confira e aprove", "Veja o que mudou. Nada entra na sua pasta sem o seu sim.", "execucoes", "Ver pedidos"],
];
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Read only when it is opened: the licences of others are long. */
function Legal() {
  const [text, setText] = useState<Readonly<{ privacy: string; license: string; others: string }> | null>(null), [error, setError] = useState("");
  const read = () => { if (!text) api<{ privacy: string; license: string; others: string }>("legal").then(setText, e => setError((e as Error).message)); };
  const part = (title: string, body: ReactNode) => <details className="faq" onToggle={read}><summary>{title}</summary>{error ? <p role="alert">{error}</p> : text ? body : <p>Carregando…</p>}</details>;
  return <section aria-labelledby="legal"><header><h2 id="legal">Privacidade e licenças</h2><p>O que sai do seu computador, e de quem é cada parte do programa.</p></header>
    <div className="card help-questions">{part("Privacidade: o que fica aqui e o que sai", <Markdown text={text?.privacy ?? ""} />)}{part("Licença do Primorion (MIT)", <pre className="legal">{text?.license}</pre>)}{part("Programas e fontes de outras pessoas", <pre className="legal">{text?.others}</pre>)}</div></section>;
}
export function Help() {
  const [query, setQuery] = useState(""), [only, setOnly] = useState(""), asked = plain(query.trim()), says = (...texts: readonly string[]) => plain(texts.join(" ")).includes(asked);
  const questions = HELP.filter(([q, a]) => says(q, a)), where = WHERE.filter(([a, b, , c]) => says(a, b, c)), words = WORDS.filter(([w, t]) => says(w, t)), groups = SUBJECTS.filter(([key]) => !only || only === key).map(s => ({ s, all: questions.filter(([q]) => subjectOf(q) === s) })).filter(g => g.all.length);
  const rest = !only && (where.length > 0 || words.length > 0);
  return <><Head icon="help" title="Ajuda" sub="Os primeiros passos, as perguntas comuns e onde fica cada coisa." />
    <div className="toolbar"><label className="search"><Icon name="search" /><input type="search" aria-label="Buscar na Ajuda" placeholder="Buscar na Ajuda" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <span className="seg" role="group" aria-label="Assunto da ajuda"><button aria-pressed={!only} onClick={() => setOnly("")}>Tudo</button>{SUBJECTS.map(([key, name]) => <button key={key} aria-pressed={only === key} onClick={() => setOnly(key)}>{name}</button>)}</span></div>
    <div className="help">
      {!asked && !only && <section aria-labelledby="primeiros"><header><h2 id="primeiros">Primeiros passos</h2><p>Do zero até o primeiro resultado, nesta ordem.</p></header><ol className="help-steps">{FIRST.map(([icon, title, text, to, label], i) => <li key={title} className="card"><span className="help-icon"><Icon name={icon} /></span><small>Passo {i + 1}</small><b>{title}</b><p>{text}</p><Go to={to}>{label}</Go></li>)}</ol></section>}
      {groups.map(({ s: [key, name, icon, about], all }) => <section key={key} aria-labelledby={`ajuda-${key}`}><header className="with-icon"><span className="help-icon"><Icon name={icon} /></span><div><h2 id={`ajuda-${key}`}>{name}</h2><p>{about}</p></div></header>
        <div className="card help-questions">{all.map(([q, a]) => <details key={q} name="ajuda" className="faq"><summary>{q}</summary><p>{a}</p></details>)}</div></section>)}
      {rest && where.length > 0 && <section aria-labelledby="onde"><header><h2 id="onde">Onde eu mudo cada coisa</h2><p>O botão leva até a tela.</p></header><ul className="help-where">{where.map(([label, text, path, action]) => <li key={label} className="card"><b>{label}</b><p>{text}</p><Go to={path}>{action}</Go></li>)}</ul></section>}
      {rest && words.length > 0 && <section aria-labelledby="palavras"><header><h2 id="palavras">O que significa cada palavra</h2><p>Os termos que aparecem nas telas.</p></header><dl className="card help-words">{words.map(([word, text]) => <div key={word}><dt>{word}</dt><dd>{text}</dd></div>)}</dl></section>}
      {!asked && !only && <section aria-labelledby="protege"><header><h2 id="protege">O que o Primorion sempre protege</h2><p>Não tem configuração: funciona assim para todo mundo.</p></header><ul className="help-steps">{FIXED.map(([label, text]) => <li key={label} className="card"><span className="help-icon safe"><Icon name="shield" /></span><b>{label}</b><p>{text}</p></li>)}</ul></section>}
      {!asked && !only && <Legal />}
      {!groups.length && !rest && <div className="card empty"><strong>Nada encontrado</strong><p>Tente outra palavra.</p><button className="link" onClick={() => { setQuery(""); setOnly(""); }}>Limpar a busca</button></div>}</div></>;
}
