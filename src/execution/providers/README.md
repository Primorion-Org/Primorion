# Porta de execução de provedores

Primeiro contrato isolado (ADR-PROVIDER-001). Não conecta CLIs, contas, scheduler, API nem workflows.

- `ExecutionSnapshot` captura configuração, definição lógica, revisão e vínculos; `captureExecutionSnapshot` copia e congela os DTOs confiáveis. Capacidade e saúde são observações dinâmicas separadas, com origem/instante ou estado desconhecido.
- O núcleo deve selecionar o vínculo, verificar política/autorização vigente e independência de revisão, reservar capacidade/lease e persistir a decisão. Projeta uma única tentativa, contexto mínimo e saldo de orçamento para `ExecutionProvider.execute`. O contrato não verifica autorização por conter uma referência a ela; referências não contêm credenciais.
- O resultado conserva run/etapa/agente/tentativa/lease e relata observações, falhas tipadas, referências de evidência e efeitos. `returned` significa somente retorno do adaptador, não conclusão da atividade; saída/abort não provam término da árvore, ausência de efeitos, aprovação ou estado válido do lease. O núcleo deve reconciliar, verificar fencing, validar e revisar independentemente antes de avançar ou permitir failover.
- `MockProvider` aceita apenas IDs `mock-*`, responde a cenários explícitos e marca observações/evidências como sintéticas. Não roda comandos, não busca saúde, não acessa dados externos, não autoriza ações, não escolhe o próximo provedor, não retenta nem muda de conta. Limites zero conhecidos bloqueiam a fixture, excedentes observados não geram retorno limpo; saldo desconhecido não vira zero, infinito ou autorização. O cancelamento usa um checkpoint determinístico anterior ao materializar observações: não é um teste de cancelamento de processo.

## Teste unitário local

```powershell
node --test --test-isolation=none src/execution/providers/contract.test.ts
```

Executar na raiz com Node.js que suporte a execução nativa de TypeScript (testado com v24.15.0). Não requer novas dependências; o modo de isolamento escolhido evita criar processos de teste separados.

Pendente: compilação/tipo-check quando houver toolchain TypeScript aprovada, integração ao núcleo/scheduler e persistência com verificação de lease vigente, autorização verificável, política de dados, validação de entradas não confiáveis e autenticação/execução autorizada dos adaptadores reais, captura segura, limites reais, cancelamento/isolamento de árvore, reconciliação e revisão independente. Os testes sintéticos não aprovam os gates de produção.
