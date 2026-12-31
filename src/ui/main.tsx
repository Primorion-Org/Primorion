import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type Project = { id: string; name: string; description: string; createdAt: string };
type Attempt = {
  binding: string; provider: string; model: string; lease: string;
  status: string; failure?: string;
};
type Effect = { action: string; status: string; lease: string };
type RunEvent = { kind: string; reason: string; at: string };
type Run = {
  id: string;
  options: { projectId: string; title: string; agent: string; maxAttempts?: number };
  status: string;
  attempts: Attempt[];
  effects: Effect[];
  events: RunEvent[];
  usageUnits: number;
};
type Health = { mode: string; status: string };
type Pending = "refresh" | "project" | "run" | "advance" | null;

const labels: Record<string, string> = {
  queued: "Na fila", running: "Em execução", recovering: "Em recuperação",
  blocked: "Bloqueada", completed: "Concluída", active: "Ativa",
  failed: "Falhou", retired: "Encerrada", verified: "Verificado",
  uncertain: "Incerto", limit: "Limite", transient: "Falha transitória",
  policy: "Política", quality: "Qualidade", credential: "Credencial", budget: "Orçamento",
  prepare: "Preparação", implement: "Implementação", inspect: "Inspeção", report: "Relatório"
};
const eventLabels: Record<string, string> = {
  RunCreated: "Atividade criada", AttemptStarted: "Tentativa iniciada",
  AttemptFailed: "Tentativa falhou", AttemptCompleted: "Tentativa concluída",
  BudgetExhausted: "Orçamento esgotado", EffectVerified: "Efeito verificado",
  RunCompleted: "Atividade concluída", RunBlocked: "Atividade bloqueada",
};
const humanize = (value: string) => labels[value] ?? value;
const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" }).format(date);
};
const integer = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
const messageOf = (error: unknown) => error instanceof Error ? error.message : "Erro inesperado.";

async function api<T>(path: string, data?: unknown): Promise<T> {
  const token = document.querySelector<HTMLMetaElement>('meta[name="harness-token"]')?.content;
  if (!token || token === "__HARNESS_TOKEN__") {
    throw new Error("Sessão local indisponível. Abra a interface pelo servidor do Primorion.");
  }
  const response = await fetch(path, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      Accept: "application/json",
      Authorization: "Bearer " + token,
      ...(data === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    cache: "no-store",
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    if (!response.ok) throw new Error(`Falha na API local (HTTP ${response.status}).`);
    throw new Error("A API local retornou uma resposta inválida.");
  }
  if (!response.ok) {
    const error = result && typeof result === "object" && "error" in result
      ? (result as { error?: unknown }).error : undefined;
    throw new Error(typeof error === "string" ? error : `Falha na API local (HTTP ${response.status}).`);
  }
  return result as T;
}

function Status({ value }: { value: string }) {
  const tone = ["completed", "verified"].includes(value) ? "success"
    : ["running", "active"].includes(value) ? "running"
    : ["recovering", "uncertain"].includes(value) ? "warning"
    : ["blocked", "failed"].includes(value) ? "danger" : "neutral";
  return <span className={`status status--${tone}`}><span className="status-dot" aria-hidden="true" />{humanize(value)}</span>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty-state">{children}</div>;
}

function RunDetail({ run, busy, onAdvance }: { run: Run; busy: Pending; onAdvance: () => void }) {
  const canAdvance = ["queued", "running", "recovering"].includes(run.status);
  const current = run.attempts.at(-1);
  return (
    <section className="run-detail" aria-labelledby="run-title">
      <div className="detail-header">
        <div>
          <h2 id="run-title">{run.options.title || run.id}</h2>
          <dl className="run-context">
            <div><dt>Agente</dt><dd>{run.options.agent || "Não definido"}</dd></div>
            <div><dt>Identificador</dt><dd className="reference">{run.id}</dd></div>
          </dl>
        </div>
        <Status value={run.status} />
      </div>
      <div className="control-bar">
        <div className="metrics">
          <div className="metric"><span>Tentativas</span><strong>{run.attempts.length}{run.options.maxAttempts !== undefined && <small> / {run.options.maxAttempts}</small>}</strong></div>
          <div className="metric"><span>Uso sintético</span><strong>{integer(run.usageUnits)} <small>un.</small></strong></div>
          <div className="metric"><span>Último provedor</span><strong className="provider-value">{current?.provider ?? "—"}</strong></div>
        </div>
        <button className="primary-button advance" type="button" disabled={busy !== null || !canAdvance} onClick={onAdvance}>
          {busy === "advance" ? "Avançando…" : "Avançar simulação"}
        </button>
      </div>
      <p className="detail-note">{canAdvance ? "Cada avanço executa apenas uma transição sintética persistida." : "O estado atual não permite novos avanços."}</p>

      <section className="evidence-section" aria-labelledby="attempts-title">
        <header className="section-heading">
          <h3 id="attempts-title">Histórico de tentativas</h3>
          <span>{run.attempts.length}</span>
        </header>
        {run.attempts.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">Tentativa</th><th scope="col">Provedor</th><th scope="col">Modelo</th><th scope="col">Estado</th><th scope="col">Motivo da falha</th></tr></thead>
              <tbody>{run.attempts.map((attempt, index) => (
                <tr key={attempt.lease || `${attempt.binding}-${index}`}>
                  <td><span className="attempt-number">{index + 1}</span><span className="reference">{attempt.binding}</span></td>
                  <td>{attempt.provider}</td>
                  <td>{attempt.model}</td>
                  <td><Status value={attempt.status} /></td>
                  <td>{attempt.failure ? humanize(attempt.failure) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty>Nenhuma tentativa registrada. Avance a simulação para iniciar.</Empty>}
      </section>

      <section className="evidence-section" aria-labelledby="effects-title">
        <header className="section-heading"><h3 id="effects-title">Efeitos registrados</h3><span>{run.effects.length}</span></header>
        {run.effects.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th scope="col">Ação</th><th scope="col">Tentativa de origem</th><th scope="col">Evidência</th></tr></thead>
              <tbody>{run.effects.map((effect, index) => {
                const attemptIndex = run.attempts.findIndex(attempt => attempt.lease === effect.lease);
                return <tr key={`${effect.lease}-${effect.action}-${index}`}><td>{humanize(effect.action)}</td><td>{attemptIndex < 0 ? "Não identificada" : attemptIndex + 1}</td><td><Status value={effect.status} /></td></tr>;
              })}</tbody>
            </table>
          </div>
        ) : <Empty>Nenhum efeito registrado nesta atividade.</Empty>}
      </section>

      <section className="evidence-section timeline-section" aria-labelledby="events-title">
        <header className="section-heading"><h3 id="events-title">Eventos da execução</h3><span>{run.events.length}</span></header>
        {run.events.length ? <ol className="timeline">{run.events.map((event, index) => (
          <li key={`${event.at}-${event.kind}-${index}`}>
            <div className="event-top"><strong>{eventLabels[event.kind] ?? event.kind}</strong><time dateTime={event.at}>{dateLabel(event.at)}</time></div>
            {event.reason && <p>{event.reason}</p>}
          </li>
        ))}</ol> : <Empty>Nenhum evento persistido.</Empty>}
      </section>
    </section>
  );
}

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [projectId, setProjectId] = useState("");
  const [runId, setRunId] = useState("");
  const [health, setHealth] = useState<Health | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [projectForm, setProjectForm] = useState(false);
  const [runForm, setRunForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [title, setTitle] = useState("");
  const mutationLock = useRef(false);

  const project = projects.find(item => item.id === projectId);
  const visibleRuns = runs.filter(run => run.options.projectId === projectId);
  const selectedRun = visibleRuns.find(run => run.id === runId) ?? visibleRuns[0];
  const ready = health?.status === "ok" && health.mode === "synthetic";
  const anyBusy = pending !== null;

  async function refresh() {
    if (mutationLock.current) return;
    mutationLock.current = true;
    setPending("refresh");
    setError("");
    try {
      const [nextHealth, nextProjects, nextRuns] = await Promise.all([
        api<Health>("/api/health"),
        api<{ projects: Project[] }>("/api/projects"),
        api<{ runs: Run[] }>("/api/runs"),
      ]);
      if (nextHealth.mode !== "synthetic" || nextHealth.status !== "ok") {
        throw new Error("O servidor não confirmou o modo de simulação.");
      }
      setHealth(nextHealth);
      setProjects(nextProjects.projects);
      setRuns(nextRuns.runs);
      setProjectId(previous => nextProjects.projects.some(item => item.id === previous)
        ? previous : nextProjects.projects[0]?.id ?? "");
      setLoaded(true);
    } catch (err) {
      setHealth(null);
      setError(messageOf(err));
    } finally {
      mutationLock.current = false;
      setPending(null);
    }
  }

  useEffect(() => { void refresh(); }, []);

  async function act(kind: Exclude<Pending, "refresh" | null>, action: () => Promise<void>) {
    if (mutationLock.current || !ready) return;
    mutationLock.current = true;
    setPending(kind);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPending(null);
      mutationLock.current = false;
    }
  }

  function createProject(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    void act("project", async () => {
      const created = await api<Project>("/api/projects", { name: name.trim(), description: description.trim() });
      setProjects(items => [...items, created]);
      setProjectId(created.id);
      setRunId("");
      setName("");
      setDescription("");
      setProjectForm(false);
      setRunForm(false);
    });
  }

  function createRun(event: FormEvent) {
    event.preventDefault();
    if (!project || !title.trim()) return;
    const owner = project.id;
    void act("run", async () => {
      const created = await api<Run>("/api/runs", { projectId: owner, title: title.trim() });
      setRuns(items => [created, ...items]);
      setRunId(created.id);
      setTitle("");
      setRunForm(false);
    });
  }

  function advance() {
    if (!selectedRun || !["queued", "running", "recovering"].includes(selectedRun.status)) return;
    const id = selectedRun.id;
    void act("advance", async () => {
      const advanced = await api<Run>(`/api/runs/${encodeURIComponent(id)}/advance`, {});
      setRuns(items => items.map(item => item.id === id ? advanced : item));
    });
  }

  function selectProject(id: string) {
    setProjectId(id);
    setRunId("");
    setRunForm(false);
    setTitle("");
  }

  return (
    <div className="app-shell" aria-busy={anyBusy}>
      <a className="skip-link" href="#main">Ir para atividades</a>
      <header className="app-header">
        <div className="branding"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><div><div className="brand-name">Primorion</div><div className="brand-subtitle">Operação local</div></div></div>
        <div className="header-actions">
          <span className="simulation-badge">Modo simulado</span>
          <span className={`connection ${ready ? "connection--ok" : ""}`} role="status">
            <span className="connection-dot" aria-hidden="true" />
            {ready ? "API local conectada" : pending === "refresh" ? "Conectando…" : "API indisponível"}
          </span>
          <button className="secondary-button refresh-button" type="button" disabled={anyBusy} onClick={() => void refresh()}>{pending === "refresh" ? "Atualizando…" : "Atualizar"}</button>
        </div>
      </header>

      <div className="mode-notice"><strong>Ambiente de simulação.</strong> Nenhum agente real é acionado, nenhuma credencial de provedor é usada e nenhum repositório externo é alterado pela interface.</div>
      {error && <div className="error-notice" role="alert"><div><strong>Não foi possível concluir a operação.</strong><p>{error}</p></div><button type="button" className="text-button" onClick={() => setError("")}>Dispensar</button></div>}

      <div className="workspace">
        <aside className="project-sidebar" aria-labelledby="projects-title">
          <header className="sidebar-heading"><h1 id="projects-title">Projetos</h1><span className="item-count">{projects.length}</span></header>
          <button className="secondary-button full-width" type="button" disabled={!ready || anyBusy} aria-expanded={projectForm || (loaded && projects.length === 0)} onClick={() => setProjectForm(value => !value)}>
            {projectForm && projects.length > 0 ? "Cancelar cadastro" : "+ Novo projeto"}
          </button>
          {(projectForm || (loaded && projects.length === 0)) && (
            <form className="create-form project-form" onSubmit={createProject}>
              <label htmlFor="project-name">Nome</label>
              <input id="project-name" value={name} onChange={event => setName(event.target.value)} required maxLength={120} disabled={anyBusy || !ready} />
              <label htmlFor="project-description">Descrição</label>
              <textarea id="project-description" value={description} onChange={event => setDescription(event.target.value)} rows={3} maxLength={1500} disabled={anyBusy || !ready} />
              <button type="submit" className="primary-button full-width" disabled={anyBusy || !ready || !name.trim()}>{pending === "project" ? "Criando…" : "Criar projeto"}</button>
            </form>
          )}
          <nav className="projects-list" aria-label="Projetos disponíveis">
            {projects.map(item => (
              <button className={`list-button project-link ${item.id === projectId ? "list-button--selected" : ""}`} key={item.id} type="button" aria-current={item.id === projectId ? "true" : undefined} disabled={anyBusy} onClick={() => selectProject(item.id)}>
                <span className="project-initial" aria-hidden="true">{item.name.slice(0, 1).toUpperCase()}</span>
                <span className="list-label"><strong>{item.name}</strong><small>{runs.filter(run => run.options.projectId === item.id).length} atividades</small></span>
              </button>
            ))}
          </nav>
          {!loaded && <p className="sidebar-note">{anyBusy ? "Carregando projetos…" : "Atualize para carregar os projetos locais."}</p>}
        </aside>

        <main id="main" className="main-panel">
          {project ? (
            <>
              <header className="project-header">
                <div><h1>{project.name}</h1>{project.description && <p>{project.description}</p>}</div>
                <div className="project-total"><strong>{visibleRuns.length}</strong><span>atividades</span></div>
              </header>
              <div className="project-workspace">
                <section className="run-list-panel" aria-labelledby="runs-title">
                  <header className="run-list-heading"><h2 id="runs-title">Atividades</h2><button type="button" className="secondary-button" disabled={anyBusy || !ready} aria-expanded={runForm} onClick={() => setRunForm(value => !value)}>{runForm ? "Cancelar" : "+ Nova"}</button></header>
                  {runForm && <form className="create-form" onSubmit={createRun}><label htmlFor="run-name">Título da atividade</label><input id="run-name" value={title} onChange={event => setTitle(event.target.value)} required maxLength={160} disabled={anyBusy || !ready} /><button type="submit" className="primary-button full-width" disabled={anyBusy || !ready || !title.trim()}>{pending === "run" ? "Criando…" : "Criar atividade"}</button></form>}
                  <div className="run-list">
                    {visibleRuns.map(run => <button className={`list-button run-link ${selectedRun?.id === run.id ? "list-button--selected" : ""}`} key={run.id} type="button" aria-pressed={selectedRun?.id === run.id} disabled={anyBusy} onClick={() => setRunId(run.id)}><strong>{run.options.title || run.id}</strong><div className="run-link-meta"><Status value={run.status} /><span>{run.attempts.length} tent.</span></div></button>)}
                    {!visibleRuns.length && <Empty>Crie uma atividade para iniciar uma simulação neste projeto.</Empty>}
                  </div>
                </section>
                <div className="detail-panel">
                  {selectedRun ? <RunDetail run={selectedRun} busy={!ready ? "refresh" : pending} onAdvance={advance} /> : <div className="detail-empty"><span className="empty-diagram" aria-hidden="true"><i /><i /><i /></span><h2>Nenhuma atividade selecionada</h2><p>Crie ou selecione uma atividade para acompanhar tentativas, efeitos e eventos.</p></div>}
                </div>
              </div>
            </>
          ) : <div className="detail-empty no-project"><h2>{loaded ? "Selecione um projeto" : "Carregando operação local"}</h2><p>{loaded ? "Cadastre um projeto para organizar atividades simuladas e acompanhar a execução." : "Os dados da API local serão exibidos aqui quando a conexão estiver disponível."}</p></div>}
        </main>
      </div>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Elemento raiz da interface ausente.");
createRoot(root).render(<App />);
