# CLAUDE.md

Guia para o Claude Code (ou qualquer agente de IA) trabalhar neste repositório com segurança.

> Este projeto foi recebido de um prestador de serviço externo. Ainda não há histórico de git local
> neste diretório (`.gitignore` existe, mas o repositório não foi inicializado aqui) — confirme com o
> time antes de assumir convenções de branch/commit de outros projetos Duotalk.

## O que é este projeto

API HTTP (Fastify + TypeScript + Zod) que recebe leads do **Duotalk** e os grava no **Syonet CRM**
via HTTP direto (sem navegador/automação de DOM). Localiza ou cria o cliente pelo telefone e cria ou
reutiliza uma oportunidade comercial, usando `idConversa` como identidade idempotente.

Para uma explicação completa de como o sistema funciona, leia **[docs/COMO_FUNCIONA.md](docs/COMO_FUNCIONA.md)**
antes de fazer mudanças. Ele consolida arquitetura, contrato e integração num único documento de
onboarding. Os documentos de referência detalhados continuam em `docs/`:

- [docs/usage.md](docs/usage.md) — contrato da API, autenticação, exemplos de request/response.
- [docs/architecture.md](docs/architecture.md) — fluxo interno, fila, idempotência, falhas.
- [docs/integrations/syonet.md](docs/integrations/syonet.md) — chamadas HTTP ao Syonet, autenticação RSA, regras de duplicação.
- [docs/deployment.md](docs/deployment.md) — variáveis de ambiente, Docker, operação em produção.
- [docs/openapi.json](docs/openapi.json) — contrato oficial de campos (fonte da verdade para o payload).

## Comandos

```bash
npm run dev              # servidor com watch (tsx)
npm run build             # compila para dist/ (tsc)
npm start                  # roda o build
npm test                   # vitest run
npm run test:watch        # vitest em watch
npm run test:coverage     # cobertura (v8)
npm run lint / lint:fix   # eslint
npm run format / format:check  # prettier
npm run openapi           # gera docs/openapi.json a partir dos schemas
npm run test:lead < payload.json  # envia um payload local (protegido contra escrita acidental)
```

**Antes de considerar qualquer tarefa concluída, rode nessa ordem:** `npm run lint`, `npm run format`,
`npm run build`, `npm test`. Essa sequência é exigida pelo `AGENTS.md` do projeto — não pule etapas.

## Estrutura (visão rápida)

```
src/
  config/env.ts                 # schema Zod de env vars (única fonte de configuração)
  types/lead-request.ts         # contrato Zod de POST /leads
  auth/api-auth.ts              # Bearer do consumidor (API_TOKEN)
  utils/                        # phone-parser, logger (redação de segredos), sensitive-text
  queue/                        # fila opcional: types, queue-manager, drivers (disabled/memory/file)
  integrations/syonet/          # tudo específico do Syonet: auth-service, api-client, mapping,
                                 # mapping-config (único ponto de de/para), credentials (AES-256-GCM),
                                 # lead-processor (orquestrador), errors, target, time-zone
  controllers/lead-controller.ts
  routes/lead-routes.ts         # rotas Fastify + Swagger
  shutdown/graceful-shutdown.ts
  app.ts / server.ts
tests/unit/                     # vitest, um arquivo por módulo
scripts/                        # generate-openapi, test-lead, test-lead-safety
docs/                           # documentação permanente (ver acima)
```

Descrição arquivo a arquivo mais detalhada está em `AGENTS.md`.

## Convenções obrigatórias

1. Arquivos e pastas: `kebab-case`.
2. Variáveis e funções: `camelCase`.
3. Classes/interfaces/tipos: `PascalCase`.
4. Constantes globais: `UPPER_SNAKE_CASE`.
5. **Proibido `any` explícito.** Use Zod ou tipos/interfaces TypeScript.
6. Todo de/para funcional entre Duotalk e Syonet muda **somente** em
   `src/integrations/syonet/mapping-config.ts` — não espalhe regras de mapeamento por outros arquivos.
7. Ao alterar contrato ou comportamento operacional, atualize a documentação correspondente em `docs/`
   (e regenere `docs/openapi.json` com `npm run openapi` se o schema Zod mudou).
8. Adicione testes unitários para novas funções utilitárias ou regras de validação Zod.

## Coisas que exigem cuidado extra (segurança / correção)

- **Credenciais do Syonet** (`credentials.url/username/password`) nunca devem ser logadas. O logger em
  `src/utils/logger.ts` redige segredos — não contorne isso com `console.log` solto.
- Com fila habilitada, credenciais são cifradas com AES-256-GCM (`CREDENTIAL_ENCRYPTION_KEY`, 32 bytes
  em Base64) antes de persistir em `data/queue.json`. Job terminal não guarda credenciais nem payload pessoal.
- `idConversa` é a identidade da oportunidade em gravações reais (obrigatória quando `dryRun` não é `true`).
  Não invente lógica alternativa de deduplicação sem entender `docs/architecture.md#idempotência` e
  `docs/integrations/syonet.md#duplicação-de-oportunidades`.
- Depois que um `POST`/`PATCH` já foi enviado ao Syonet, uma falha de rede/timeout torna o resultado
  **ambíguo** e a operação não deve ser repetida automaticamente — esse comportamento é intencional,
  não um bug a "corrigir".
- `dryRun: true` deve continuar autenticando, pesquisando e validando de/para sem nunca chamar
  `POST`/`PATCH` no Syonet.
- Só existe suporte a **uma réplica ativa** (locks e fila são locais ao processo). Não assuma que o
  código é seguro para múltiplas instâncias sem revisar `docs/architecture.md#limites-atuais`.
- URLs em textos do lead podem conter `token`/`access_token` — passam por redação em
  `src/utils/sensitive-text.ts` antes de ir para fila ou CRM; preserve esse comportamento em qualquer
  campo de texto novo.
- `npm run test:lead` só executa gravação real com `dryRun: false` **e** `ALLOW_WRITE_TEST=true` —
  não remova essa proteção.
- **Rótulos de intenção gerados por IA** (`data.intencao` no formato `"IA - <marca>"`, ex.: `"IA -
Volvo"`) ainda não têm regra confirmada em `mapping-config.ts` — hoje falham de propósito com
  `SYONET_EVENT_TYPE_MAPPING_NOT_FOUND`. Um teste manual confirmou (contra o Syonet real do Grupo
  AB) que adicionar `'IA -'` à regra de veículos novos funciona tecnicamente, mas a regra foi
  revertida (deixada comentada) por ser uma decisão de negócio ainda não validada com o cliente.
  Ver [docs/integrations/syonet.md#tipos-de-evento-gerados-por-ia-intenção](docs/integrations/syonet.md#tipos-de-evento-gerados-por-ia-intenção)
  para o achado completo e como reativar.

## Testes

Vitest, um arquivo por módulo em `tests/unit/`. Rode `npm test` (ou `test:coverage`) antes de finalizar
qualquer mudança em `src/`. Testes de integração real com o Syonet não existem no repo — validações
contra o CRM real devem ser feitas manualmente com `dryRun: true` via `npm run test:lead` ou Swagger.
