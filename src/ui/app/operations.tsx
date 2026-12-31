import { RuleLine, RuleList } from "./nova/rules.tsx";
import { AiSettings } from "./nova/ias.tsx";
import { TalkAis } from "./nova/ias-chave-door.tsx";
import { AI_NAME } from "../../catalog/ais.ts";
import { useContext, useEffect, useRef, useState } from "react";
import { api, type Incident } from "./api.ts";
import { Lacks, Area, Badge, Card, clockTime, dateTime, Dialog, Empty, Fold, Head, Input, plural, projectName, ReasonDialog, Select, SEVERITY, StateBadge, useApp, Markdown, Sections, Go, Ref } from "./ui.tsx";
import { SitPill, situationOf } from "./nova/situacao.tsx";
import { Icon } from "./nova/icons.tsx";
import { Progress } from "./nova/motion.tsx";
import { MotionSettings, SeasonSettings } from "./nova/dress.tsx";
import { ColourSettings } from "./nova/themes.tsx";
import { SoundSettings } from "./nova/sounds.tsx";
import { inWindow } from "./nova/titlebar.tsx";
import { FolderPicker } from "./nova/folder.tsx";
import { PacePicker } from "./runs.tsx";

type Severity = Incident["severity"];
const severities = Object.entries(SEVERITY).map(([k, v]) => [k as Severity, v[0]] as const);

export function Incidents({ id }: { id?: string }) {
  const { state, go } = useApp();
  const [filter, setFilter] = useState<"open" | "resolved" | "all" | "rules">(id === "regras" ? "rules" : "open"), rules = state.rules ?? [], back = rules.filter(r => r.on && r.returned > 0);
  const [reporting, setReporting] = useState(false), [search, setSearch] = useState("");
  /** A request is stopped because of it now, or it already passed and nobody said what to do. */
  const how = (i: Incident): { kind: "problema" | "espera" | "pronto"; word: string } => { const run = state.runs.find(r => r.id === i.runId); return i.state === "resolved" ? { kind: "pronto", word: "Resolvido" } : run && situationOf(run, state.real).kind === "problema" ? { kind: "problema", word: "Deu problema" } : { kind: "espera", word: "Espera você" }; };
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), sorted = (which: typeof filter) => state.incidents.filter(i => which === "all" || (which === "resolved") === (i.state === "resolved"));
  const shown = sorted(filter).sort((a, b) => Number(how(b).kind === "problema") - Number(how(a).kind === "problema")).filter(i => plain(`${i.id} ${i.title} ${projectName(state.projects, i.projectId)}`).includes(plain(search.trim())));
  const current = state.incidents.find(i => i.id === id) ?? (id ? undefined : shown[0]);
  return <>
    <Head icon="alert" title="Erros e aprendizado" sub="O que deu errado, por que aconteceu e o que fazer para não repetir."><button className="primary" onClick={() => setReporting(true)}><Icon name="plus" />Registrar erro</button></Head>
    <div className="toolbar"><label className="search"><Icon name="search" /><input type="search" aria-label="Buscar erro" placeholder="Buscar erro" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <div className="seg" role="group" aria-label="Quais erros">{([["open", "Abertos"], ["resolved", "Resolvidos"], ["all", "Todos"], ["rules", "Regras"]] as const).map(([key, label]) => <button key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); if (key === "rules" || id) go("erros"); }}>{label} <small>{key === "rules" ? rules.length : sorted(key).length}</small></button>)}</div></div>
    {filter === "rules" ? <RuleList rules={rules.filter(r => plain(`${r.name} ${r.text} ${r.projectName}`).includes(plain(search.trim())))} any={rules.length > 0} /> : !state.incidents.length ? <div className="card empty big-empty"><span className="empty-art"><Icon name="shield" /></span><strong>Nenhum erro registrado</strong><p>Quando um pedido falhar, o erro aparece aqui sozinho. Você escreve uma regra, e os próximos pedidos já a levam às IAs.</p><button className="secondary" onClick={() => setReporting(true)}>Registrar um erro que você viu</button></div>
      : <>{back.length > 0 && <p className="notice warn row"><span><b>{back.length === 1 ? "Um erro voltou mesmo com a regra." : `${back.length} erros voltaram mesmo com a regra.`}</b> {back[0]!.name}</span><button className="secondary" onClick={() => setFilter("rules")}>Ver as regras</button></p>}
    <div className="grid side-main">
      <Card title={filter === "resolved" ? "Resolvidos" : filter === "all" ? "Todos os erros" : "Para resolver"}>
        <nav className="picker" aria-label="Erros">{shown.map(i => <button key={i.id} aria-current={i.id === current?.id} onClick={() => go(`erros/${i.id}`)}><small className="t-info">{i.id}</small><b>{i.title}</b><small>{projectName(state.projects, i.projectId)}{i.runId ? ` · ${i.runId}` : ""}</small><span className="row"><SitPill sit={how(i)}>{i.state === "resolved" ? "Resolvido" : undefined}</SitPill><StateBadge of={i.severity} map={SEVERITY} /></span></button>)}</nav>
        {!shown.length && <Empty title={search.trim() ? "Nenhum erro com essa busca" : filter === "resolved" ? "Nenhum erro resolvido ainda" : "Nenhum erro aberto"} />}</Card>
      {current ? <IncidentCard key={`${current.id}@${current.updatedAt}`} incident={current} /> : <Card><Empty title={id ? "Erro não encontrado" : "Escolha um erro na lista"} /></Card>}
    </div></>}
    {reporting && <ReportDialog onClose={() => setReporting(false)} />}
  </>;
}
function ReportDialog({ onClose }: { onClose: () => void }) {
  const { state, act, busy, go } = useApp();
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [projectId, setProject] = useState("");
  const [severity, setSeverity] = useState<Severity>("medium");
  return <Dialog title="Registrar erro" onClose={onClose}><form className="stack" onSubmit={e => { e.preventDefault(); let saved: Incident; void act(async () => { saved = await api<Incident>("incidents", { title, detail, projectId, severity }); }, "Erro registrado.").then(ok => { if (ok) { onClose(); go(`erros/${saved.id}`); } }); }}>
    <Input label="Título" value={title} onChange={setTitle} max={160} /><Area label="O que aconteceu" value={detail} onChange={setDetail} />
    <div className="form2"><Select label="Projeto" value={projectId} onChange={setProject} options={[["", "Sem projeto"], ...state.projects.map(p => [p.id, p.name] as const)]} /><Select label="Gravidade" value={severity} onChange={setSeverity} options={severities} /></div>
    <footer className="row end"><button type="button" className="ghost" onClick={onClose}>Voltar</button><Lacks of={[!title.trim() && "Título", !detail.trim() && "O que aconteceu"]} /><button className="primary" disabled={busy || !title.trim() || !detail.trim()}>Registrar</button></footer></form></Dialog>;
}
function IncidentCard({ incident: i }: { incident: Incident }) {
  const { state, act, busy, setDirty } = useApp(), mine = state.rules?.find(r => r.incidentId === i.id), closed = i.state === "resolved";
  const [hypothesis, setHypothesis] = useState(i.hypothesis), [severity, setSeverity] = useState<Severity>(i.severity), [editing, setEditing] = useState(false);
  const written = i.proposal && i.proposal.state !== "rejected" ? i.proposal.rule : "", [rule, setRule] = useState(written), [scope, setScope] = useState<"projeto" | "todos">(mine?.scope ?? (i.projectId ? "projeto" : "todos"));
  const [dialog, setDialog] = useState<"resolve" | "reopen" | null>(null), writing = !closed && (!mine || editing);
  const dirty = hypothesis !== i.hypothesis || severity !== i.severity || (writing && rule !== written);
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  const send = (body: unknown, done: string) => act(() => api(`incidents/${i.id}`, body), done);
  return <Card title={<span data-copy>{i.id} · {i.title}</span>} action={closed ? <Badge tone="ok">Resolvido</Badge> : <StateBadge of={i.severity} map={SEVERITY} />}>
    <p className="muted">{plural(i.occurrences, "vez", "vezes")} · a última em {dateTime(i.updatedAt)}{i.runId && <> · <Ref to={`execucoes/${i.runId}`}>{i.runId}</Ref></>}</p>
    <p className="pre">{i.detail}</p>{closed && <p className="notice info"><b>Resolvido:</b> {i.resolution}</p>}
    {!closed && <><Area label="Por que você acha que aconteceu" value={hypothesis} onChange={setHypothesis} rows={2} /><div className="row bottom"><Select label="Gravidade" value={severity} onChange={setSeverity} options={severities} /><button className="secondary" disabled={busy || (hypothesis === i.hypothesis && severity === i.severity)} onClick={() => void send({ action: "triage", hypothesis, severity }, "Alterações salvas.")}>Salvar</button></div></>}
    <hr /><h3>Regra para não repetir</h3>
    {mine && !editing && <RuleLine rule={mine} onEdit={closed ? undefined : () => setEditing(true)} />}
    {writing && <form className="stack" onSubmit={e => { e.preventDefault(); void send({ action: "use", rule, scope }, "Regra ligada. Os próximos pedidos já a levam às IAs."); }}>
      <Area label="O que as IAs devem fazer diferente" value={rule} onChange={setRule} rows={3} placeholder="Ex.: todo botão novo precisa de um teste que clica nele" hint="Elas recebem esta frase em cada etapa dos próximos pedidos. Se o erro voltar mesmo assim, você é avisado." />
      <fieldset className="places"><legend>Onde vale</legend>{i.projectId && <label className={scope === "projeto" ? "on" : ""}><input type="radio" name="vale" checked={scope === "projeto"} onChange={() => setScope("projeto")} /><span><b>Só em {projectName(state.projects, i.projectId)}</b></span></label>}<label className={scope === "todos" ? "on" : ""}><input type="radio" name="vale" checked={scope === "todos"} onChange={() => setScope("todos")} /><span><b>Em todos os projetos</b></span></label></fieldset>
      <footer className="row end">{editing && <button type="button" className="ghost" onClick={() => { setEditing(false); setRule(written); }}>Voltar</button>}<Lacks of={[!rule.trim() && "dizer o que fazer diferente"]} /><button className="primary" disabled={busy || !rule.trim()}>Usar esta regra</button></footer></form>}
    {closed && !mine && <p className="muted">Nenhuma regra. Reabra o erro para escrever uma.</p>}
    <footer className="row end bar">{closed ? <button className="secondary" onClick={() => setDialog("reopen")}>Reabrir</button> : <button className="secondary" onClick={() => setDialog("resolve")}>Marcar como resolvido</button>}</footer>
    <details><summary>Histórico ({i.log.length})</summary><ul className="log">{i.log.map((l, n) => <li key={n}><time>{dateTime(l.at)}</time><b>{l.runId ?? ""}</b><span>{l.message}</span></li>)}</ul></details>
    {dialog && <ReasonDialog title={dialog === "resolve" ? "Marcar como resolvido?" : "Reabrir este erro?"} body={dialog === "resolve" ? "A regra, se houver, continua valendo." : "Ele volta para a lista dos abertos."} label={dialog === "resolve" ? "Como foi resolvido" : "Motivo"} confirm={dialog === "resolve" ? "Resolver" : "Reabrir"} onClose={() => setDialog(null)} onConfirm={reason => send({ action: dialog, reason }, dialog === "resolve" ? "Erro resolvido." : "Erro reaberto.")} />}
  </Card>;
}

export const GROUPS = [
  ["essential", "O Primorion precisa destas", "Sem elas ele não abre ou não guarda o trabalho."],
  ["agent", "IAs que fazem o trabalho", "Uma já basta. Com mais de uma, uma escreve e outra confere."],
  ["local", "IA no seu próprio computador", "Para quem não tem conta em uma IA ou não quer enviar o código para fora. O Primorion ainda não trabalha com o Ollama: por enquanto, isto mostra o que caberia aqui."],
  ["recommended", "Para rodar com segurança", "Criam um ambiente descartável, separado do seu computador. O Primorion ainda não usa nenhuma: a ligação com o Docker vem em uma próxima versão."],
  ["helpful", "Ajudam no dia a dia", "O Primorion funciona sem elas. São programas à parte, que facilitam a sua vida."],
  ["project", "Só se o seu projeto usar", "Cada projeto pede as suas. Pode ignorar as que você não usa."],
] as const;
export const versionOf = (command: string, version: string | null) => version ? `Versão ${version}` : command === "WindowsSandbox" ? "Ativado" : command === "playwright" ? "Navegadores de teste" : command === "dotnet" ? "Sem o SDK, ou não respondeu" : "Não deu para ler a versão";

/** What is checked before an AI may work, said before it starts. */
export function ActivateDialog({ tool, platform, onClose, onStart }: { tool: Verifiable; platform: string; onClose: () => void; onStart: () => void }) {
  const { state, busy } = useApp(), subject = RELEASE.find(([key]) => key === tool)![1];
  return <Dialog title={`Ativar o ${subject}`} onClose={onClose}><div className="stack">
      <p><b>Antes de deixar o {subject} chegar perto dos seus projetos, o Primorion confere se consegue controlá-lo.</b> É feito uma vez neste computador, em uma pasta vazia: nenhum projeto seu é usado.</p>
      <p>O que vai acontecer:</p>
      <ol><li>Ver se ele está instalado{tool === "opencode" ? "" : " e com a sua conta conectada"}.</li><li>Tentar ler e escrever fora da pasta permitida. Isso tem que ser bloqueado.</li><li>Interromper no meio do trabalho e ver se ele para mesmo.</li><li>Pedir uma tarefa pequena, para ver se ele responde.</li></ol>
      <p>Leva alguns minutos e usa um pouco da cota. Você pode sair desta tela. Se passar, você escolhe onde ele pode ser usado. Se não passar, ele fica bloqueado, e as outras IAs continuam iguais.</p>
      {tool === "gemini" && <p className="notice warn">O Google permite que outro programa use o Antigravity CLI, e o Primorion segue essas regras. Mesmo assim, há relatos recentes de contas suspensas sem explicação. Segundo os termos, a suspensão vale para o Antigravity e não para o resto da sua conta do Google.</p>}
      {tool === "opencode" && <p className="notice info">O Primorion usa os modelos gratuitos do opencode, sem conta. O padrão é o DeepSeek V4.1 Flash: segundo o opencode, ele não guarda o que recebe nem treina com isso. Outros gratuitos podem guardar e usar: confira em <a href="https://opencode.ai/docs/zen" target="_blank" rel="noreferrer">opencode.ai/docs/zen</a> antes de trocar.</p>}
      {tool !== "claude" && platform.startsWith("win32") && <p className="notice info">No Windows, o Primorion usa o {subject} instalado dentro do Ubuntu (WSL), porque lá dá para impedir que ele leia o resto do computador. O Ubuntu abre sozinho para isso.</p>}
      <footer className="row end"><button className="ghost" onClick={onClose}>Voltar</button><button className="primary" disabled={busy || !!state.settings.paused} onClick={onStart}>Ativar</button></footer></div></Dialog>;
}
/** What can be released: the key of its test, its name and the name the settings use. */
export const RELEASE = [["claude", AI_NAME["claude-code"], "claude-code"], ["codex", AI_NAME.codex, "codex"], ["gemini", AI_NAME.gemini, "gemini"], ["opencode", AI_NAME.opencode, "opencode"]] as const;
export type Verifiable = (typeof RELEASE)[number][0];
export function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return <span className="command"><code>{text}</code><button type="button" className="link" onClick={() => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})}>{copied ? "Copiado" : "Copiar"}</button></span>;
}

export const HELP: readonly (readonly [string, string])[] = [
  ["Como envio um tema, agente, skill ou fluxo para outra pessoa?", "Em Loja, Meus itens, clique em “Exportar”. O arquivo leva tudo de que o item precisa e deixa de fora senhas, contas e o nome do seu usuário. Quem recebe abre com dois cliques, ou solta o arquivo na janela do Primorion."],
  ["É seguro instalar um arquivo que me mandaram?", "Nada roda só por ser instalado, e um agente que vem de fora chega sem acesso à internet. Mas a IA segue as instruções dele: leia o texto inteiro no instalador e só aceite de quem você confia."],
  ["Como começo?", "No Início, escolha o projeto, escreva o que você quer e clique em “Continuar”. Se o projeto ainda não existe, escolha “Um projeto novo”: o Primorion só precisa da pasta e de um nome."],
  ["Como crio uma funcionalidade (feature) em um projeto que já existe?", "Abra o projeto e clique em “Novo pedido”, no alto à direita. Diga o que quer, como uma tela nova ou uma correção, e clique em “Criar e começar”. O código entra no próprio projeto: nenhuma pasta é criada ao lado, a não ser que você peça em “Mudar”. Antes os módulos ficavam em Configurar; agora aparecem em Funcionalidades."],
  ["Como crio um tema?", "Em Loja, no filtro Temas, ou em Configurações, Aparência, clique em “Criar tema”."],
  ["O Primorion altera meus arquivos?", "A simulação não altera nada. No trabalho real, os agentes trabalham em uma cópia separada. Seus arquivos só mudam quando você traz o resultado aprovado."],
  ["Como aproveito o resultado?", "Confira as alterações e aprove. Em uma pasta sem Git, clique em “Aplicar na pasta” no pedido. Em um repositório, rode git merge com o nome da branch que aparece nele."],
  ["Não concordei com um trecho. E agora?", "Abra o pedido em “O que mudou”. Clique no número da linha para comentar e depois em “Enviar comentários”: a IA corrige ou explica por que não recomenda. Se preferir mudar você mesmo, clique em “Editar” e salve. Nos dois casos, os testes e a revisão são refeitos. Isso vale enquanto o pedido estiver aberto."],
  ["O pedido parou com perguntas. O que faço?", "Escolha uma opção ou escreva a sua resposta em cada pergunta e clique em “Responder e continuar”. Se tanto faz, use “Decida você”. Para tirar uma dúvida antes, escreva em “Conversa”: a IA lê o projeto e responde, sem mudar nada."],
  ["O que são as verificações?", "São os comandos que provam o resultado, como dotnet test. Elas rodam código escrito pelo agente no seu computador, por isso pedem sua autorização a cada versão."],
  ["Quais IAs posso usar?", "Todas as que o Primorion conhece e você tiver, uma ou várias. Em Configurações, IAs, clique em “Ativar” ao lado de cada uma. O Primorion confere uma vez se consegue controlá-la: se ela não lê nem escreve fora da pasta permitida e se para quando você manda. Depois, na mesma linha, escolha onde ela pode ser usada: só na conversa, ou também nos projetos."],
  ["Posso deixar rodar até o fim?", "Sim. Escolha “Só no fim” ao criar ou durante o pedido. O Primorion confere a escolha entre as etapas, então você pode mudar de ideia no meio. Antes do primeiro teste ele pede a sua autorização uma vez, porque os testes rodam no seu computador, com o seu acesso e com internet. No fim, ele espera você aprovar o resultado. Aplicar o resultado no projeto continua sendo um clique seu."],
  ["Como peço só documentação, ou também o código?", "Ao fazer o pedido, em “O que entregar”. Para código, o Primorion precisa saber como testar: ele olha a pasta e sugere os comandos. Depois de um pedido só de documentos, clique em “Iniciar desenvolvimento” nele."],
  ["Onde coloco senhas e chaves do meu projeto?", "No arquivo .env da pasta do projeto, que só você preenche. As IAs não recebem esse arquivo. Elas criam o .env.example, só com os nomes e a explicação de cada configuração. Copie-o para .env e preencha. Se uma credencial aparecer no resultado, os testes reprovam."],
  ["Como retomo um pedido?", "Abra o pedido bloqueado e leia o motivo. Se o Primorion não souber se algo mudou, ele pergunta: olhe a pasta e responda. Depois clique em “Continuar”."],
  ["Como paro tudo de uma vez?", "Clique em “Parar os agentes”, no topo de qualquer tela. As IAs e os testes param na hora, a etapa incompleta é desfeita e nada novo começa. Para continuar, clique em “Voltar a trabalhar” e retome os pedidos."],
  ["O que é um efeito incerto?", "É quando uma etapa terminou sem prova do que alterou. O Primorion para e pede que você confira, para não aplicar a mesma mudança duas vezes."],
  ["Quem revisa o que o agente escreveu?", "Quem escreveu não deve aprovar. Na simulação, o revisor é sempre outra IA. No trabalho real, a revisão vai primeiro para a IA que não escreveu. Se só houver uma, ela mesma revisa, em outra conversa, e o pedido avisa. Você pode desligar a revisão em Fluxos."],
  ["O que acontece se eu editar um agente durante um pedido?", "Nada muda nele. Cada pedido guarda as versões de agentes, skills e fluxo com que começou."],
  ["Como o Primorion aprende com um erro?", "Em Erros e aprendizado, abra o erro, diga a regra que evita repetir e clique em “Usar esta regra”. Os próximos pedidos já levam a regra às IAs. Você liga e desliga quando quiser, para um projeto ou para todos, e é avisado se o erro voltar."],
  ["Se eu desinstalar ou formatar, perco as configurações?", "Se apagar a pasta do Primorion ou formatar o computador, sim. Antes, crie um backup em Configurações e guarde o arquivo em outro lugar. Depois é só restaurar."],
  ["Onde ficam os dados?", "Em uma pasta sua, separada do programa: %LOCALAPPDATA%\\AgentHarness\\dados no Windows. Atualizar ou desinstalar o Primorion não mexe nela."],
];
export const WHERE = [
  ["Escolher as IAs, as cores e fazer backup", "Vale para o Primorion inteiro.", "configuracoes", "Configurações"],
  ["Componentes do fluxo: testes, revisão, correção e aprovação", "Ligue, desligue ou troque quem faz cada um.", "workflows", "Fluxos"],
  ["Qual IA cada agente usa, modelo e permissões", "Também as instruções de cada papel.", "agentes", "Agentes"],
  ["Uma funcionalidade nova", "Uma tela, um relatório ou uma correção, em qualquer projeto.", "execucoes/nova", "Novo pedido"],
  ["Um tema com as suas cores", "Cores e enfeites, com prévia no claro e no escuro.", "loja/criar-tema", "Criar tema"],
  ["Pastas, equipe e testes de um projeto", "Abra o projeto e clique em Configurar.", "projetos", "Projetos"],
  ["Servidores MCP", "Veja os que já existem neste computador e cadastre outros.", "mcps", "MCPs"],
  ["As IAs neste computador", "Teste a conta, ative e veja se há versão nova.", "configuracoes/diagnostico", "Diagnóstico"],
] as const;
export const WORDS = [
  ["Projeto", "Uma pasta do seu computador que o Primorion conhece."], ["Funcionalidade", "Algo que você pede em um projeto: uma tela, um relatório, uma correção. Também chamada de feature."],
  ["Pedido", "Cada vez que você manda fazer algo, do começo ao fim: planejar, escrever, testar e revisar. Uma funcionalidade pode ter mais de um."], ["Fluxo", "A ordem do trabalho: componentes ligados uns aos outros."], ["Componente", "Uma parte do fluxo, como planejar, programar ou testar. Quando o pedido passa por ele, é a etapa do momento."],
  ["Agente", "Um papel no trabalho, feito por uma IA."], ["Skill", "Instruções prontas que um agente segue."], ["MCP", "Uma ferramenta externa que uma IA pode usar, como o GitHub."],
  ["Checkpoint", "O ponto salvo ao fim de cada etapa. Se algo parar, o pedido continua dali."], ["Simulação", "Mostra o caminho das etapas sem chamar nenhuma IA e sem mudar arquivos."],
  ["Token", "O pedaço de texto que as IAs usam para medir o trabalho. É o que gasta a sua cota."],
] as const;
export const FIXED = [
  ["Um ponto salvo a cada etapa", "Se algo parar, o pedido retoma do último ponto salvo."],
  ["Toda decisão fica registrada", "Com horário e motivo. As automáticas aparecem separadas das suas."],
  ["Credenciais ficam ocultas nos registros", "Vale para os formatos conhecidos de senha e token."],
  ["Seus arquivos só mudam quando você aplica", "Os agentes trabalham em uma cópia. O Primorion nunca faz merge nem push."],
] as const;
export const SIZES = ["80", "90", "100", "110", "125", "150"] as const;
const LOOK = [["avisar", "Avisar antes", "As correções entram sozinhas. Uma versão com novidades pergunta antes de baixar."], ["baixar", "Deixar baixado", "As correções entram sozinhas. Uma versão com novidades já fica baixada e pergunta antes de instalar."], ["manual", "Só quando eu clicar", "O Primorion não procura nada sozinho."]] as const;
/** Only what already came: nobody tells the total. */
export const arrived = (bytes?: number) => bytes ? `${(bytes / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB recebidos. ` : "";
function Updates() {
  const { state, act, busy } = useApp();
  const update = state.update;
  if (!update) return null;
  const { latest } = update, asking = update.state === "checking", bringing = update.state === "downloading";
  const send = (action: "check" | "download" | "install") => void act(() => api("updates", { action }));
  const said = {
    unknown: null, checking: null, none: <><b>Ainda não há versões publicadas.</b></>, current: <><b>O Primorion está atualizado.</b> A sua versão é a mais nova.</>,
    newer: <><b>A versão {latest} está disponível.</b> Você usa a {update.installed}. {state.program ? "Clique em Atualizar: o Primorion baixa e avisa quando estiver pronta para instalar." : "Aqui o Primorion roda pela pasta do código. Atualize com git pull e npm run preparar."}</>,
    downloading: <><b>Baixando a versão {latest}…</b> {arrived(update.received)}Pode continuar usando o Primorion.</>,
    ready: <><b>A versão {latest} já foi baixada.</b> Você ainda usa a {update.installed}. {update.small || update.later ? "Ela entra sozinha quando você encerrar o Primorion. Se quiser agora, ele instala e reinicia." : "Falta instalar. O Primorion instala, reinicia e volta sozinho. Seus projetos e configurações continuam."}</>,
    failed: <><b>Não deu certo.</b> {update.reason}</>,
  }[update.state];
  return <Fold id="conf-atualizacao" title="Atualização" note="Uma correção entra quando você encerra o Primorion. Uma versão com novidades só entra se você quiser.">
    <div className="line"><div className="row"><b>Versão {update.installed}</b>{update.installed.startsWith("0.") && <span title="O Primorion ainda está em construção. A 1.0 será a primeira versão estável."><Badge>Beta</Badge></span>}<Go to="novidades">Ver as novidades</Go>{update.checkedAt && <small className="muted">Verificado às {clockTime(update.checkedAt)}</small>}</div>
      {/* Once a version was found, the button is the next step. Looking again is only for whoever wants to. */}
      <span className="row">{state.program && update.state === "newer" && <button className="link" disabled={busy} onClick={() => send("check")}>Procurar de novo</button>}
        {state.program && update.state === "newer" ? <button className="primary" disabled={busy} onClick={() => send("download")}>Atualizar para a {latest}</button>
          : state.program && update.state === "ready" ? <button className="primary" disabled={busy} onClick={() => send("install")}>Instalar e reiniciar</button>
          : <button className="secondary" disabled={busy || asking || bringing} onClick={() => send("check")}>{asking ? "Verificando…" : bringing ? "Baixando…" : "Verificar atualizações"}</button>}</span></div>
    {said && <div className={`notice row ${update.state === "failed" ? "warn" : ""}`} role="status"><span className="grow">{said}{bringing && <Progress label={`Baixando a versão ${latest}`} />}</span></div>}
    {update.state === "ready" && update.notes && <details><summary>O que muda na {latest}</summary><div className="doc-body"><Markdown text={update.notes} /></div></details>}
    {state.program && <div className="places pace" role="radiogroup" aria-label="Procurar versões novas">{LOOK.map(([value, name, about]) => { const now = state.settings.updates ?? "avisar"; return <label key={value} className={now === value ? "on" : ""}><input type="radio" name="versoes" checked={now === value} disabled={busy} onChange={() => void act(() => api("settings", { updates: value }), "Escolha salva.")} /><span><b>{name}</b><small>{about}</small></span></label>; })}</div>}</Fold>;
}
export function Settings() {
  const { state, act, busy, setDirty } = useApp();
  const saved = state.settings, only = useContext(Sections);
  const [folder, setFolder] = useState(saved.projectsRoot ?? "");
  const [picking, setPicking] = useState(false);
  const [restoring, setRestoring] = useState<unknown>(null);
  const [restored, setRestored] = useState<Readonly<{ added: number; updated: number; skipped: readonly string[] }> | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const dirty = folder !== (saved.projectsRoot ?? "");
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  // Every choice holds at once; only the typed path waits for its own button.
  const choose = (patch: Record<string, string>, done: string) => void act(() => api("settings", patch), done);
  const keepFolder = (projectsRoot: string) => { setPicking(false); void act(async () => setFolder((await api<Record<string, string>>("settings", { projectsRoot })).projectsRoot ?? ""), "Pasta salva."); };
  const download = () => act(async () => {
    const file = await api<object>("backup"), link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    link.download = `agent-harness-backup-${new Date().toLocaleDateString("sv")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }, "Backup criado.");
  return <>
    <Updates />
    {(state.program || inWindow()) && <Fold id="conf-programa" title="Programa" note="Como o Primorion abre neste computador.">
      <Select label="Abrir o Primorion em" value={(saved.opening ?? "window") as "window"} onChange={opening => choose({ opening }, "Escolha salva. Vale a partir da próxima vez que você abrir.")} options={[["window", "Janela própria"], ["browser" as "window", "Navegador padrão"]]} />
      <p className="muted">Vale para o atalho e para o clique no ícone perto do relógio. Com o botão direito nesse ícone, você também pode abrir no navegador só uma vez.</p>
      {inWindow() && <Select label="Barra de cima da janela" value={(saved.titleBar ?? "primorion") as "primorion"} onChange={titleBar => choose({ titleBar }, "Barra trocada.")} options={[["primorion", "Do Primorion, com busca"], ["windows" as "primorion", "Do Windows"]]} />}</Fold>}
    {only?.includes("conf-ias") && <><AiSettings /><TalkAis /></>}
    <Fold id="conf-execucoes" title="Pedidos novos" note="Com que escolha um pedido começa. Em cada um dá para trocar, mesmo com ele andando.">
      <PacePicker value={(saved.pace ?? "decisao") as "decisao"} onChange={pace => choose({ pace }, "Escolha salva.")} />
      <div className="with-action"><Input label="Pasta onde ficam os seus projetos" hint="Ao cadastrar um projeto, a escolha de pasta começa daqui." value={folder} onChange={setFolder} max={500} placeholder="C:\Projetos" /><span className="row">{dirty && <button className="primary" disabled={busy} onClick={() => keepFolder(folder)}>Salvar pasta</button>}<button className="secondary" onClick={() => setPicking(true)}><Icon name="folder" />Procurar</button></span></div></Fold>
    <Fold id="conf-aparencia" title="Modo" note="Vale para qualquer tema.">
      <fieldset className="modes"><legend className="unseen">Claro ou escuro</legend>{([["light", "Claro"], ["dark", "Escuro"], ["system", "Igual ao computador"]] as const).map(([value, name]) => <label key={value} className={saved.theme === value ? "on" : ""}><i className={`mode-look ${value}`} aria-hidden="true"><i /><i /></i><span><input type="radio" name="modo" checked={saved.theme === value} disabled={busy} onChange={() => choose({ theme: value }, "Escolha salva.")} />{name}</span></label>)}</fieldset></Fold>
    <ColourSettings />
    <Fold id="conf-tamanho" title="Tamanho da interface" note="Aumenta ou diminui tudo na tela: letras, botões e desenhos.">
      {inWindow() ? <div className="seg sizes" role="radiogroup" aria-label="Tamanho da interface">{SIZES.map(size => <button key={size} role="radio" aria-checked={(saved.size ?? "100") === size} disabled={busy} onClick={() => choose({ size }, "Tamanho trocado.")}>{size}%{size === "100" && " (normal)"}</button>)}</div>
        : <p className="notice info">No navegador, quem muda o tamanho é ele: segure Ctrl e aperte + ou −. Na janela do Primorion, a escolha fica aqui.</p>}</Fold>
    {(!only || only.includes("conf-espaco")) && <div className="form2">
    <Fold id="conf-espaco" title="Espaço" note="A distância entre as linhas, os cartões e os títulos. Vale para todas as telas.">
      <div className="places" role="radiogroup" aria-label="Espaço entre as coisas">{([["comfortable", "Confortável", "Linhas e cartões mais afastados."], ["compact", "Compacto", "Tudo mais junto, com a mesma letra."]] as const).map(([value, name, about]) => <label key={value} className={saved.density === value ? "on" : ""}><input type="radio" name="espaco" checked={saved.density === value} disabled={busy} onChange={() => choose({ density: value }, "Espaço trocado.")} /><span><b>{name}</b><small>{about}</small></span></label>)}</div></Fold>
    <Fold id="conf-largura" title="Largura das telas" note="Quanto do monitor cada tela usa. Vale para todas, também para o Estúdio.">
      <div className="places" role="radiogroup" aria-label="Largura das telas">{([["part", "Uma parte da tela", "O conteúdo fica no meio, com linhas mais curtas. Só muda em monitor largo."], ["full", "A tela toda", "Tudo vai até as bordas da janela."]] as const).map(([value, name, about]) => <label key={value} className={(saved.width || "part") === value ? "on" : ""}><input type="radio" name="largura" checked={(saved.width || "part") === value} disabled={busy} onChange={() => choose({ width: value }, "Largura trocada.")} /><span><b>{name}</b><small>{about}</small></span></label>)}</div></Fold></div>}
    <MotionSettings /><SeasonSettings /><SoundSettings />
    <Fold id="conf-backup" title="Backup" note="Um arquivo pequeno com as suas configurações, agentes, skills, MCPs, fluxos, a lista de projetos e as conversas com a IA.">
      <p className="muted">Não leva os pedidos nem os arquivos dos projetos. Chaves em formatos conhecidos são retiradas, mas uma senha comum escrita em uma descrição ou skill iria junto. Os caminhos das suas pastas vão junto: guarde o arquivo em um lugar seu.</p>
      <div className="row"><button className="primary" disabled={busy} onClick={() => void download()}>Criar backup</button><button className="secondary" disabled={busy || dirty} onClick={() => picker.current?.click()}>Restaurar de um arquivo</button>
        <input ref={picker} type="file" accept="application/json,.json" hidden aria-label="Arquivo de backup" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void act(async () => { let read: unknown; try { read = JSON.parse(await file.text()); } catch { throw new Error("Não consegui ler este arquivo. Escolha um backup criado pelo Primorion."); } setRestored(null); setRestoring(read); }); }} /></div>
      {restored && <div className="notice info"><p><b>Backup restaurado.</b> {restored.added} {restored.added === 1 ? "item novo" : "itens novos"} e {restored.updated} {restored.updated === 1 ? "atualizado" : "atualizados"}. {restored.added > 0 && "Em projetos restaurados, permita os agentes de novo antes de executar."}</p>{!!restored.skipped.length && <><p>Ficou de fora:</p><ul>{restored.skipped.map(s => <li key={s}>{s}</li>)}</ul></>}</div>}</Fold>
    {picking && <FolderPicker start={folder} onClose={() => setPicking(false)} onPick={keepFolder} />}
    {restoring !== null && <Dialog title="Restaurar este backup?" onClose={() => setRestoring(null)}><div className="stack"><p>O que falta aqui será acrescentado. O que for diferente ganha uma versão nova, e a atual continua no histórico. As configurações desta tela serão trocadas. Nada é apagado.</p>
      <footer className="row end"><button className="ghost" onClick={() => setRestoring(null)}>Voltar</button><button className="primary" disabled={busy} onClick={() => { const file = restoring; setRestoring(null); void act(async () => { setRestored(await api("backup", file)); setFolder((await api<{ settings: Record<string, string> }>("state")).settings.projectsRoot ?? ""); }); }}>Restaurar</button></footer></div></Dialog>}
  </>;
}
