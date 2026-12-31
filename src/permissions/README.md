# AH-107A — contrato sintético para AH-107

`projectFixture(request, matches, nowMs)` decide e projeta em uma só chamada.
Consome DTOs simples em memória, sem getters ou proxies. A fonte confiável deve
montar o alvo a partir da identidade lógica, projeto, run, etapa, snapshot,
binding, destino, ação, escopo e referência solicitada. IDs de fixture têm
1–128 caracteres ASCII alfanuméricos, hífen ou sublinhado e começam por
alfanumérico. Escopos são IDs opacos, nunca caminhos. Ações previstas são
`read`, `write` e `review`.

- `matches` é o resultado atual da busca por grantRef. Deve haver exatamente
  um grant ativo para o alvo inteiro, válido em [validFromMs, expiresAtMs).
  Consultar novamente e amostrar o relógio após a consulta, tanto antes do
  despacho como ao aceitar o resultado. Comparar a projeção com a enviada
  se houver alteração. A decisão não é reutilizável como credencial.
- A fonte fornece o pacote completo e mínimo do estágio, a lista de contexto
  dispensável e as confirmações de exclusividade e reconciliação. Nunca aceitar
  essas afirmações do provedor. Somente contexto explicitamente opcional pode
  sair por falta de permissão. Plano/checkpoint nulos indicam ausência na origem.
  Evidência e estados de ações têm listas distintas. Incerteza bloqueia mesmo
  com permissão de leitura. O resultado negativo contém apenas motivo.
- O chamador deve verificar suficiência e vínculo de cada prova, integridade do
  pacote, capacidade, lease, fencing e política vigente. A função não comprova
  esses fatos, não consulta armazenamento e não executa ações. Não há integração
  com AH-101 nem autorização de produção.

`redactFixtureRecord(correlation, record)` em `../telemetry/redaction.ts`
substitui todo o payload de evento ou diagnóstico por `[REDACTED]`.
Usar somente IDs gerados pela fixture (run-N, stage-N, attempt-N, evidence-N,
N positivo de até nove dígitos sem zeros iniciais) e observedAtMs inteiro
seguro não negativo. Metadados inválidos falham. A origem sintética identifica
a projeção, sem provar efeitos. Não registrar a entrada original em caso de erro.
Não é um filtro para logs reais nem evidência de sandbox ou aprovação de G6.
