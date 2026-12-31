# Orquestrador — dispatch por contrato de provedor (AH-101)

Primeira junção entre o núcleo e `ExecutionProvider` (ADR-PROVIDER-001, RF-18). Usa somente fixtures in-memory e o `MockProvider`; não executa CLIs, subprocessos, rede, credenciais nem persistência.

## `dispatch.ts`

- `prepareDispatch(input, providerId)` — validação pura, sem chamar o provedor. Confere snapshot capturado (congelado), identidade lógica do agente, tentativa (run/etapa/snapshot/binding/ordinal = tentativa alocada), lease completo e não vencido, binding selecionado explicitamente e presente no snapshot, autorização **vigente e explícita** (`AuthorizationDecision` com estado, alvo, escopo, validade e allowlists — uma referência sozinha não autoriza), saúde/disponibilidade/capacidades conhecidas e orçamento.
- **Projeção do contexto:** refs de contexto, evidência, checkpoint e plano fora de `allowedContextRefs` são retidas e listadas em `withheldRefs`. Refs de estado de ação (`verified`/`pending`/`uncertain`) **não são filtradas**: ocultar uma ação verificada pode repeti-la, e ocultar uma incerta pode abrir um segundo escritor. Qualquer uma fora de `allowedActionRefs` rejeita o dispatch (`action-ref-unauthorized`). Decisão sem `allowedActionRefs` não autoriza nenhuma.
- `authorizationCovers(auth, snapshot, request, now)` — confere se a decisão vigente ainda cobre integralmente uma requisição já congelada (vínculos, escopo e allowlists).
- `dispatchAttempt(provider, input, control, { clock })` — `clock` é obrigatório. Chama o provedor uma única vez e classifica o resultado em `observed` (`returned` | `failed` | `cancelled` | `indeterminate`), `discarded` (`malformed` | `stale`, inclusive chegada após o vencimento do lease) ou `provider-error` (exceção → `indeterminate`, sem expor o texto do erro). Nunca retenta nem faz failover.
- `executePrepared(provider, prepared, control, clock)` — API interna usada pelo orquestrador. Tem precondições aplicadas:
  - só aceita objetos emitidos por `prepareDispatch`; objeto forjado ou copiado → exceção, provedor não chamado;
  - a emissão é de **uso único**, consumida antes de qualquer `await`: chamada repetida ou concorrente → exceção, sem segunda chamada ao provedor;
  - o provedor precisa ser o dono do binding;
  - no **limite da chamada**, o `clock()` lido imediatamente antes de `execute` precisa estar antes do vencimento do lease e da autorização preparada; senão retorna rejeição (`lease-expired` / `authorization-expired`) sem chamar o provedor.

  `dispatchAttempt` passa pelo mesmo limite, então não confia só em `input.nowMs`. A revogação vigente continua sendo responsabilidade de quem chama.
- **Listas densas:** toda lista de refs (continuação, allowlists, evidências de efeito e de falha, evidências dos gates) precisa ser densa e de strings não vazias, conferida índice a índice, porque `every`/`some` pulam buracos de arrays esparsos. Lista esparsa → `invalid-continuation`, `invalid-authorization`, `malformed` ou `<gate>-evidence-missing`.
- **Confiança no resultado:** o resultado é desacoplado (`structuredClone`; função, getter que lança ou proxy → `malformed`) e validado por tipo e domínio. Isso cobre:
  - observações `known`, com origem válida (`kind`, `sourceRef` não vazio, timestamp inteiro ≥ 0);
  - enums de término, efeito, evidência e falha;
  - valores quantitativos e unidade de uso;
  - evidências únicas vinculadas à tentativa;
  - efeito conhecido sempre com evidência.

  `unknown` não pode carregar valor.

Todo desfecho não rejeitado carrega `completesActivity: false`, `approvesReview: false`, `authorizesFailover: false`, `effects: "reported-only"` e `requires: [reconcile, verify-fencing, validate, independent-review]`.

## `orchestrator.ts`

- `Orchestrator.runAttempt` trabalha sobre uma cópia congelada da requisição; mudanças posteriores do chamador não afetam a validação nem o envio.
  - Consulta `AuthorizationSource` e prepara; reserva a etapa (um escritor vivo por run/etapa; tentativa duplicada recusada).
  - **Revalida tudo imediatamente antes do envio**: decisão vigente, snapshot, escopo, allowlists, lease e relógio, este lido depois da consulta de autorização. Reconstrói o pacote a partir da decisão vigente; se ficou inviável, `blocked` com `revalidation-<motivo>` sem chamar o provedor.
  - A fonte de autorização precisa devolver a decisão da ref solicitada; uma decisão de outra ref, mesmo com campos idênticos, é recusada (`authorization-mismatch`) na preparação, na revalidação e na chegada.
  - O tempo gasto entre a revalidação e o envio (transição, registro de evento) é coberto pelo limite da chamada em `executePrepared`. Se o lease ou a autorização vencer nesse intervalo → `blocked` (`boundary-<motivo>`), zero chamadas, nada fica em `dispatched`.
  - Na chegada, consulta a decisão vigente e **depois** lê o relógio; confere a decisão contra a requisição congelada efetivamente enviada e o lease nesse instante (`arrival-<motivo>`, `arrival-lease-expired`).
  - Qualquer exceção no processamento do resultado → `blocked` (`result-processing-failed`); nenhuma tentativa fica perdida em `dispatched`.
- **Efeitos:** lista vazia não comprova ausência de efeito. A etapa só é liberada (`failed`, `cancelled` ou `awaiting-validation`) em dois casos:
  - término observado `not-started`, sem efeitos reportados **e sem refs incertas** herdadas de tentativas anteriores (`not-started` só prova que esta tentativa não iniciou);
  - término `stopped` com **pelo menos uma** ação pendente ou incerta, em que cada uma tem exatamente um efeito com desfecho conhecido e evidência da tentativa (prova sintética explícita, positiva ou negativa), sem efeito em ação verificada ou fora do escopo.

  `stopped` sem nenhuma ação aberta não tem como provar ausência de efeitos e bloqueia (`effects-unproven`), em vez de passar por vacuidade. Na prática, o núcleo deve declarar ao menos uma ação pendente para que uma etapa possa ser liberada. Nos demais casos fica `blocked` e mantém a etapa ocupada: `effects-unreconciled`, `effects-unknown`, `effects-ambiguous`, `verified-action-repeated`, `effect-unscoped`, `effects-contradict-not-started`, `uncertain-actions-unreconciled`, `returned-without-start`, `termination-unknown` ou `result-indeterminate`.
- **Aceite de etapa:** não existe estado "concluído". `requestStageAcceptance(attemptId, gates)` só chega a `stage-accepted` a partir de `awaiting-validation` com quatro gates **sintéticos**: reconciliação, fencing, validação e revisão. Cada gate precisa ter origem sintética válida, a mesma tentativa e o mesmo snapshot, e evidência não vazia produzida por essa tentativa. Além disso:
  - reconciliação `reconciled`;
  - fencing com o mesmo lease/fencing token e estado `verified`;
  - validação `passed`;
  - revisor com identidade não vazia, diferente do agente executor, e decisão `approved`.

  A resposta sempre traz `synthetic: true`: não é aprovação real.
- `InMemorySyntheticStore` — fixture **explicitamente sintética** da porta `OrchestratorStore` que AH-103 implementará de forma durável. Não é persistência; a reserva só é atômica dentro de um turno síncrono do JS. Eventos exigem correlação run/etapa/tentativa/lease e origem sintética.

## Política conservadora

Desconhecido não é fato positivo. Estes casos rejeitam o dispatch:
- sem observação de saúde;
- disponibilidade desconhecida;
- capacidade exigida desconhecida;
- limite `unknown`;
- unidade de uso ausente.

Limite `not-configured` é aceito, e cota desconhecida não vira zero. Capacidade de concorrência observada ≤ 0, cota observada esgotada, tentativas acima do máximo e tempo ou uso com saldo zero levam a `budget-exhausted` ou `provider-unavailable`.

## Teste

```powershell
node --test --test-isolation=none src/core/orchestrator/dispatch.test.ts
node --test --test-isolation=none src/core/orchestrator/orchestrator.test.ts
```

## Não comprovado aqui

- Fencing efetivo: o lease só é conferido por coerência e relógio, e o gate de fencing é um registro sintético.
- Persistência da decisão e da tentativa.
- Reserva atômica entre processos.
- Frescor das observações de saúde.
- Verificação real de autorização, validadores e revisores.
- Reconciliação real de efeitos e exclusão de processo.
- Cancelamento de árvore de processos.
- Type-check: sem toolchain TypeScript aprovada; os testes rodam via strip-types do Node v24.15.0.
