/**
 * Configurações, Conexões: "Ligar um banco". The person gives the kind, the address, the user and the password, and clicks once.
 * What will happen, and where what the AI reads goes, is written before the button. The password leaves this page once, in the request
 * that connects, and is wiped from the field right after: it is not kept here, and no answer brings it back.
 */
import { useCallback, useEffect, useId, useState } from "react";
import type { Board, Shown } from "../../../bancos/bancos.ts";
import type { Entry } from "../../../bancos/registro.ts";
import type { Kind } from "../../../bancos/regras.ts";
import { api, ApiError } from "../api.ts";
import { Badge, dateTime, Dialog, Empty, Field, Fold, Go, Input, Lacks, useApp } from "../ui.tsx";
import { Icon } from "./icons.tsx";
import "./bancos.css";

type Made = Readonly<{ id: string; name: string; tables: number; copy: string; secure: boolean }>;
const where = (c: Shown) => c.file ? c.file : `${c.host}:${c.port}${c.database ? `, banco ${c.database}` : ""}, usuário ${c.user}`;
/** What was asked, in the words of who uses. Never what was read. */
export function asked(e: Entry): string {
  const a = e.asked as { table?: string; database?: string; columns?: string[]; filteredBy?: string[]; groupedBy?: string[]; did?: string[]; joined?: string[]; limit?: number }, of = a.table ? ` “${a.table}”` : "";
  const more = [a.columns?.length && `colunas ${a.columns.join(", ")}`, a.joined?.length && `junto com ${a.joined.join(", ")}`, a.filteredBy?.length && `filtrando por ${a.filteredBy.join(", ")}`, a.groupedBy?.length && `por ${a.groupedBy.join(", ")}`, a.did?.length && a.did.join(", ")].filter(Boolean).join("; ");
  const what = ({ list_connections: "Perguntou qual banco está ligado", list_databases: "Listou os bancos do servidor", list_schemas: "Listou os esquemas", list_tables: "Listou as tabelas", list_collections: "Listou as coleções", describe_object: `Viu as colunas de${of}`, select_data: `Leu linhas de${of}`, count_records: `Contou as linhas de${of}`, aggregate_data: `Fez contas em${of}` } as Record<string, string>)[e.tool] ?? `Tentou usar “${e.tool}”`;
  return more ? `${what} (${more})` : what;
}
export function LogList({ log, names }: { log: readonly Entry[]; names?: ReadonlyMap<string, string> }) {
  return <ul className="bnc-log">{log.map((e, i) => <li key={`${e.at}-${i}`}><time>{dateTime(e.at)}</time>{names && <b>{names.get(e.connection) ?? "Banco desligado"}</b>}<span className="grow">{asked(e)}{e.outcome === "feito" && e.rows !== null && <small className="muted"> {e.tool.startsWith("list_") ? `${e.rows} ${e.rows === 1 ? "encontrado" : "encontrados"}` : e.rows === 1 ? "1 linha" : `${e.rows} linhas`}{e.cut ? ", cortado no limite" : ""}{e.masked?.length ? `, com dado pessoal escondido em ${e.masked.join(", ")}` : ""}</small>}</span>
    <Badge tone={e.outcome === "recusado" ? "warn" : e.outcome === "falhou" ? "bad" : "ok"}>{e.outcome === "recusado" ? "Recusado" : e.outcome === "falhou" ? "Falhou" : "Feito"}</Badge>{e.why && <small className="muted bnc-why" data-copy>{e.why.replace(/^Recusado: /, "")}</small>}</li>)}</ul>;
}

function ConnectBox({ board, onClose, onDone }: { board: Board; onClose: () => void; onDone: (board: Board) => void }) {
  const [kind, setKind] = useState<Kind>("postgres"), [name, setName] = useState(""), [host, setHost] = useState(""), [port, setPort] = useState(""), [database, setDatabase] = useState(""), [user, setUser] = useState(""), [password, setPassword] = useState(""), [file, setFile] = useState("");
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [made, setMade] = useState<Made | null>(null), secret = useId();
  const about = board.kinds.find(k => k.id === kind)!, ai = board.ai.ai || "Claude Code", first = board.ai.proven !== true;
  const lacks = about.file ? [!file.trim() && "o arquivo do banco"] : [!host.trim() && "o endereço", !database.trim() && "o nome do banco de dados", !user.trim() && "o usuário", !password && "a senha"];
  const go = () => {
    setBusy(true); setProblem("");
    api<Board & { made: Made }>("bancos", about.file ? { kind, name, file } : { kind, name, host, port: port.trim() ? Number(port) : undefined, database, user, password })
      .then(b => { setMade(b.made); onDone(b); }, e => setProblem(e instanceof ApiError ? e.message : "Não deu certo. Nada ficou ligado."))
      // Whatever happened, the password does not stay in the page.
      .finally(() => { setPassword(""); setBusy(false); });
  };
  if (made) return <Dialog title="Pronto, só leitura" onClose={onClose}><div className="bnc-box">
    <div className="notice" role="status"><b>“{made.name}” está ligado.</b> O Primorion abriu o banco, viu {made.tables === 1 ? "1 tabela" : `${made.tables} tabelas`} e conferiu que gravar é recusado.</div>
    {!made.secure && <div className="notice warn" role="status"><b>Este servidor não oferece conexão cifrada (SSL).</b> A senha e os dados passam abertos pela rede até ele. Em uma rede que não é sua, prefira não usar.</div>}
    <p>Agora, em uma conversa, escolha este banco em <b>Banco</b>, ao lado de “Quem responde”, e pergunte. Ex.: “quanto cada cliente comprou este mês?”.</p>
    <dl className="facts bnc-facts"><dt>Cópia de antes, do DBFlux</dt><dd className="path" data-copy>{made.copy}</dd></dl>
    <div className="row bnc-end"><button type="button" className="primary" data-first onClick={onClose}>Entendi</button></div>
  </div></Dialog>;
  return <Dialog title="Ligar um banco" onClose={onClose} wide><form className="bnc-box" onSubmit={e => { e.preventDefault(); if (!busy && !lacks.some(Boolean)) go(); }}>
    <div className="notice warn" role="note"><b>O que a IA ler deste banco vai para a Anthropic</b>, a empresa do {ai}, como o resto da conversa. Se o banco tem dados de outras pessoas, quem decide e responde por esse envio é você.</div>
    <div className="bnc-form">
      <Field label="Tipo do banco" hint={board.leftOut.map(o => `${o.name}: ${o.why.charAt(0).toLowerCase()}${o.why.slice(1)}`).join(" ")}>{id => <select id={id} data-first value={kind} onChange={e => setKind(e.target.value as Kind)}>{board.kinds.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select>}</Field>
      <Input label="Nome para você reconhecer (opcional)" value={name} onChange={setName} max={60} placeholder="Ex.: Loja" />
      {about.file ? <div className="bnc-all"><Input label="Arquivo do banco" value={file} onChange={setFile} max={1000} placeholder="Ex.: C:\Dados\loja.db" hint="O caminho inteiro do arquivo. O SQLite não tem usuário nem senha." /></div> : <>
        <Input label="Endereço do servidor" value={host} onChange={setHost} max={253} placeholder="Ex.: localhost ou banco.minhaempresa.com.br" />
        <Input label="Porta" value={port} onChange={v => setPort(v.replace(/\D/g, ""))} max={5} placeholder={String(about.port)} hint={`Em branco, usa a ${about.port}.`} />
        <Input label="Banco de dados" value={database} onChange={setDatabase} max={128} placeholder="Ex.: loja" />
        <Input label="Usuário" value={user} onChange={setUser} max={128} />
        <div className="bnc-all"><Field label="Senha" hint="Vai direto para o cofre do Windows, na entrada que o DBFlux lê. O Primorion não guarda a senha, e ela nunca chega à IA.">{id => <input id={id} type="password" name={secret} autoComplete="off" spellCheck={false} maxLength={1000} value={password} onChange={e => setPassword(e.target.value)} />}</Field></div>
      </>}
    </div>
    <div className="bnc-will"><b>Ao clicar em “Ligar e testar”, o Primorion:</b>
      <ol><li>guarda uma cópia dos dados do DBFlux e grava nele esta conexão como <b>somente leitura</b>;</li>
        {!about.file && <li>põe a senha no cofre do Windows, de onde só o DBFlux lê;</li>}
        <li>abre o banco, lista as tabelas e confere que <b>gravar é recusado</b>. Se algo falhar, desfaz tudo;</li>
        {first && <li>antes disso, faz uma pergunta de teste ao {ai}, uma vez, para provar neste computador que ele só alcança o banco, sem terminal e sem ler arquivos. Usa um pouco do seu plano e pode levar um minuto. Se a prova não passar, nada é ligado.</li>}</ol></div>
    <details className="bnc-more"><summary>O que a IA consegue ver e fazer</summary><div>
      <p>Só ler: listar tabelas, ver colunas, ler linhas (até {board.limits.rows} por vez), contar e somar. Gravar, apagar e rodar comandos não existem para ela, e o Primorion confere a trava de só leitura antes de cada consulta.</p>
      <p><b>Dados pessoais chegam escondidos.</b> Colunas com nome de dado pessoal (CPF, e-mail, telefone, endereço, senha) e trechos com formato de e-mail, CPF, CNPJ, telefone ou cartão. <b>O limite:</b> nome de pessoa, endereço e texto livre em coluna de nome comum (“obs”, “dados”) não são reconhecidos e seguem para a IA. Mostrar tudo é escolha sua, depois, por banco.</p>
      <p><b>Ainda mais seguro, se você quiser:</b> use aqui um usuário do banco que só tem permissão de leitura. Assim o próprio banco recusa gravar, mesmo que outro programa do computador mexa no DBFlux. Não é preciso para ligar.</p></div></details>
    {problem && <div className="notice bad" role="alert">{problem}</div>}
    <div className="row bnc-end"><Lacks of={lacks} /><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button className="primary" disabled={busy || lacks.some(Boolean)}>{busy ? first ? "Provando e ligando…" : "Ligando e testando…" : "Ligar e testar"}</button></div>
  </form></Dialog>;
}

function One({ c, busy, run, onLeave, onShow }: { c: Shown; busy: boolean; run: (route: string, body: object, done: string) => void; onLeave: () => void; onShow: () => void }) {
  const kind = ({ sqlite: "SQLite", postgres: "PostgreSQL", mysql: "MySQL", mariadb: "MariaDB" } as const)[c.kind], good = c.state === "pronto";
  return <li className={`bnc-one ${good ? "" : "bnc-changed"}`}>
    <header><span className="bnc-mark" aria-hidden="true"><Icon name="data" /></span>
      <div className="told grow"><b>{c.name}</b><small className="muted" data-copy>{kind}. {where(c)}</small></div>
      <Badge tone={good ? "ok" : "warn"}>{good ? "Pronto, só leitura" : "Parado: mudou no DBFlux"}</Badge></header>
    {!good && <div className="notice warn" role="alert"><div className="told"><b>Nenhuma IA lê este banco agora.</b><span>{c.why} “Consertar” grava de novo a conexão como o Primorion deixou, sem pedir a senha.</span></div><button type="button" className="primary" disabled={busy} onClick={() => run(`bancos/${c.id}/repair`, {}, "Consertado: só leitura de novo.")}>Consertar</button></div>}
    {!c.secure && <small className="bnc-open"><Icon name="alert" />Sem conexão cifrada (SSL): a senha e os dados passam abertos pela rede até o servidor.</small>}
    <div className="bnc-row"><div className="told"><b>Esconder dados pessoais</b><small className="muted">{c.mask ? "Ligado: CPF, e-mail, telefone, cartão e colunas com esses nomes chegam escondidos à IA." : "Desligado: a IA lê tudo o que o usuário do banco lê, e isso vai para a Anthropic."}</small></div>
      <label className="switch"><input type="checkbox" aria-label={`Esconder dados pessoais de ${c.name}`} checked={c.mask} disabled={busy} onChange={e => e.target.checked ? run(`bancos/${c.id}/mask`, { on: true }, "Dados pessoais escondidos de novo.") : onShow()} />{c.mask ? "Ligado" : "Desligado"}</label></div>
    <footer><small className="muted">{c.tested ? `${c.tested.ok ? "Testado" : "O teste falhou"} em ${dateTime(c.tested.at)}. ${c.tested.detail}` : "Ainda não testado."}{c.chats ? ` Em uso em ${c.chats === 1 ? "1 conversa" : `${c.chats} conversas`}.` : ""}</small>
      <span className="row"><button type="button" className="secondary" disabled={busy} title="Abre o banco pelo DBFlux, lista as tabelas e confere que gravar é recusado" onClick={() => run(`bancos/${c.id}/test`, {}, "Teste feito.")}>Testar</button><button type="button" className="secondary" disabled={busy} onClick={onLeave}><Icon name="undo" />Desligar</button></span></footer>
  </li>;
}

export function Banks() {
  const { act, busy } = useApp();
  const [board, setBoard] = useState<Board | null>(null), [failed, setFailed] = useState(false), [box, setBox] = useState(false), [leaving, setLeaving] = useState<Shown | null>(null), [showing, setShowing] = useState<Shown | null>(null);
  const load = useCallback(() => api<Board>("bancos").then(b => { setBoard(b); setFailed(false); }, () => setFailed(true)), []);
  // Once on opening, and again when the person comes back to the window. Never by the clock.
  useEffect(() => { void load(); const back = () => { if (!document.hidden) void load(); }; addEventListener("focus", back); return () => removeEventListener("focus", back); }, [load]);
  const run = (route: string, body: object, done: string) => void act(async () => { const b = await api<Board & { tested?: { ok: boolean; detail: string } }>(route, body); setBoard(b); if (b.tested && !b.tested.ok) throw new ApiError(`O teste não passou. ${b.tested.detail}`); }, done);
  const leave = (c: Shown) => void act(async () => { const b = await api<Board & { left: readonly string[] }>(`bancos/${c.id}/remove`, {}); setBoard(b); setLeaving(null); if (b.left.length) throw new ApiError(`Nenhuma IA lê mais este banco, mas sobrou algo para tirar. ${b.left.join(" ")} Tente desligar de novo.`); }, "Desligado. A conexão, a permissão e a senha saíram.");
  const names = new Map((board?.connections ?? []).map(c => [c.id, c.name]));
  const lack = !board ? "" : !board.dbflux.found ? "dbflux" : board.ai.proven === false ? "prova" : "";
  return <>
    <div data-lugar="bancos"><Fold id="con-bancos" title="Bancos de dados" note="Ligue um banco e pergunte sobre ele na conversa, em palavras. A IA só consegue ler, e só o banco que você escolher em cada conversa." action={<button type="button" className="primary" disabled={!board || !!lack} onClick={() => setBox(true)}><Icon name="plus" />Ligar um banco</button>}>
      {failed && !board && <div className="notice bad" role="alert">Não consegui ler os bancos ligados. <button type="button" className="secondary" onClick={() => void load()}>Tentar de novo</button></div>}
      {lack === "dbflux" && <div className="notice info" role="status"><div className="told"><b>Falta o DBFlux neste computador.</b><span>É o programa gratuito que guarda a conexão e a senha do banco. Instale e volte aqui: o resto o Primorion faz. Conhecido: DBFlux {board!.dbflux.known.join(", ")}.</span></div><Go to="configuracoes/ferramentas">Ver em Ferramentas</Go></div>}
      {lack === "prova" && <div className="notice warn" role="alert"><div className="told"><b>Neste computador ainda não dá para conversar com um banco.</b><span>{board!.ai.why} O Primorion só liga um banco quando prova que a IA alcança o banco e mais nada. A prova é refeita sozinha daqui a uma hora, ou quando a IA for atualizada.</span></div></div>}
      {board && !lack && board.ai.why && board.ai.proven === null && <div className="notice info" role="status">{board.ai.why}. Sem ele pronto, não dá para ligar um banco: é a única IA que consulta bancos pelo Primorion.</div>}
      {board && (board.connections.length ? <ul className="bnc-list">{board.connections.map(c => <One key={c.id} c={c} busy={busy} run={run} onLeave={() => setLeaving(c)} onShow={() => setShowing(c)} />)}</ul> : !lack && <Empty title="Nenhum banco ligado">SQLite, PostgreSQL, MySQL e MariaDB. Você informa o endereço, o usuário e a senha, e o Primorion cuida do resto.</Empty>)}
    </Fold></div>
    {board && board.log.length > 0 && <Fold id="con-consultas" title="O que foi consultado nos bancos" note="O que cada IA pediu, do mais novo para o mais antigo. Só o pedido: os dados lidos não ficam guardados aqui.">
      <LogList log={board.log} names={names} /></Fold>}
    {box && board && <ConnectBox board={board} onClose={() => setBox(false)} onDone={setBoard} />}
    {leaving && <Dialog title={`Desligar ${leaving.name}?`} onClose={() => setLeaving(null)}><div className="bnc-box">
      <p>O Primorion tira do DBFlux a conexão e a permissão que ele criou{leaving.file ? "" : ", e tira a senha do cofre do Windows"}. O banco de dados em si não é tocado.</p>
      {leaving.chats > 0 && <div className="notice warn">{leaving.chats === 1 ? "Uma conversa usa" : `${leaving.chats} conversas usam`} este banco. Elas continuam, sem banco.</div>}
      <div className="row bnc-end"><button type="button" className="secondary" data-first onClick={() => setLeaving(null)}>Manter</button><button type="button" className="primary" disabled={busy} onClick={() => leave(leaving)}>Desligar</button></div></div></Dialog>}
    {showing && <Dialog title={`Mostrar dados pessoais de ${showing.name} à IA?`} onClose={() => setShowing(null)}><div className="bnc-box">
      <p>Com isto desligado, a IA passa a ler CPF, e-mail, telefone, endereço e o que mais o usuário do banco puder ler.</p>
      <div className="notice warn"><b>Tudo o que ela ler vai para a Anthropic.</b> Se são dados de outras pessoas, quem decide e responde por esse envio é você. Dá para esconder de novo a qualquer momento.</div>
      <div className="row bnc-end"><button type="button" className="secondary" data-first onClick={() => setShowing(null)}>Manter escondido</button><button type="button" className="primary" disabled={busy} onClick={() => { run(`bancos/${showing.id}/mask`, { on: false }, "A IA passa a ver os dados pessoais deste banco."); setShowing(null); }}>Mostrar à IA</button></div></div></Dialog>}
  </>;
}
