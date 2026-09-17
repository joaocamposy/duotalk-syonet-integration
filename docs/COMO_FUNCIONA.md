# Como este projeto funciona

Documento de visão geral para quem está assumindo ou conhecendo o projeto pela primeira vez
(por exemplo, ao herdar o código de um prestador de serviço externo). Ele explica **o que o sistema
faz, por que existe e como as peças se encaixam**, sem repetir o detalhamento técnico que já existe
em `docs/architecture.md`, `docs/usage.md`, `docs/integrations/syonet.md` e `docs/deployment.md` —
este documento aponta para eles quando for preciso ir mais fundo.

## 1. Qual problema o projeto resolve

O Duotalk é a plataforma de conversas (WhatsApp, chat etc.) usada pelos clientes da Duotalk para
atender leads. O Syonet é um CRM de terceiros usado por esses mesmos clientes para gerenciar
oportunidades comerciais (vendas, atendimentos). Antes desta integração, alguém precisava copiar
manualmente os dados de uma conversa do Duotalk para dentro do Syonet.

Este projeto é uma **API intermediária**: o Duotalk (ou qualquer sistema que dispare o evento de lead)
chama esta API com os dados da conversa, e a API:

1. autentica no Syonet usando as credenciais do cliente final (tenant);
2. procura se aquele contato (pelo telefone) já existe no Syonet;
3. cria o contato ou atualiza os campos desatualizados;
4. cria uma oportunidade comercial vinculada àquele contato, ou reaproveita uma já existente para
   não gerar duplicidade.

Não existe navegador nem automação de tela: tudo é feito chamando as mesmas rotas HTTP internas que
o próprio portal web do Syonet usa.

## 2. Modelo multi-tenant: cada requisição é independente

Um ponto importante para quem nunca viu o projeto: **a API não guarda cadastro de clientes/tenants**.
Cada chamada a `POST /leads` já traz tudo o que é necessário para aquela empresa específica:

- `credentials` — URL do Syonet, usuário e senha daquele tenant;
- `target.companyId` — a unidade/empresa Syonet esperada (a API valida que a sessão logada realmente
  pertence a essa empresa antes de fazer qualquer leitura/escrita);
- `data` — os dados do lead em si (nome, telefone, canal, mensagem etc.).

Quem decide qual credencial usar em cada chamada é o sistema consumidor (o Duotalk ou quem estiver
integrando). A API em si é "stateless" em relação a tenants — ela não sabe de antemão quantos clientes
existem nem guarda a senha de ninguém além do tempo da própria requisição (ou, com fila habilitada,
enquanto o job está pendente, e sempre cifrada).

## 3. Duas formas de processar uma requisição

Por padrão (`QUEUE_ENABLED=false`), tudo é **síncrono**: a própria chamada HTTP faz a autenticação e a
gravação no Syonet e só responde quando termina (ou dá erro/timeout). Isso é o suficiente para volume
baixo/médio e é o modo mais simples de operar.

Existe um modo de **fila opcional** (`QUEUE_ENABLED=true`) para quem precisa desacoplar o recebimento
do processamento (ex.: picos de tráfego, retry automático). Nesse modo:

- cada requisição vira um job persistido (em memória ou em `data/queue.json`, conforme `QUEUE_DRIVER`);
- com `?sync=false`, a API responde `202` na hora e devolve um `jobId` para consulta posterior;
- sem esse parâmetro, a API espera o job terminar até `SYNC_TIMEOUT_MS` antes de responder.

Detalhes completos de cada modo, os códigos de resposta e a tabela de decisão do consumidor estão em
[usage.md](usage.md) e [architecture.md](architecture.md).

## 4. Por que "duplicidade" é o problema central do design

Boa parte da complexidade deste projeto existe para responder a uma pergunta simples e traiçoeira:
**"essa mensagem já virou uma oportunidade no Syonet ou não?"**

Isso importa porque:

- o Duotalk pode reenviar o mesmo evento (falha de rede, retry do lado do cliente, etc.);
- a fila interna também pode reprocessar um job após reinício;
- ninguém quer duas oportunidades comerciais duplicadas para a mesma conversa no CRM do cliente final.

A solução adotada usa `idConversa` (enviado pelo Duotalk) como identidade única da oportunidade:

- antes de criar uma oportunidade, a API procura no Syonet um marcador técnico (hash de `idConversa`)
  já registrado na observação de alguma oportunidade daquele cliente/empresa;
- se achar exatamente uma, reaproveita; se achar mais de uma, ou não conseguir provar que não existe
  (limite de paginação atingido), a operação falha de propósito (`SYONET_DATA_CONFLICT`) em vez de
  arriscar criar uma duplicata;
- opcionalmente (`daysToUpdateOpenEvent > 0`), conversas diferentes do mesmo cliente também podem
  reaproveitar uma oportunidade ainda aberta e recente, em vez de abrir uma nova a cada mensagem.

A mesma cautela se aplica a falhas de rede: **depois que a API já mandou um `POST`/`PATCH` para o
Syonet, ela nunca repete essa chamada sozinha**, porque não dá para saber com certeza se o CRM chegou
a processar antes da falha. Esses casos ficam marcados como "ambíguos" e exigem conciliação manual.
Ver [architecture.md § Idempotência](architecture.md#idempotência) e
[integrations/syonet.md § Duplicação de oportunidades](integrations/syonet.md#duplicação-de-oportunidades).

## 5. `dryRun`: o modo de homologação

Qualquer requisição pode ser enviada com `dryRun: true`. Nesse modo, a API faz todo o trabalho de
autenticar, validar a unidade, pesquisar o cliente e resolver os de/para — mas nunca chama `POST` ou
`PATCH` no Syonet. É a forma recomendada de testar uma integração nova ou validar credenciais/mapeamentos
sem risco de sujar o CRM do cliente. Gravação real (`dryRun` ausente ou `false`) exige `idConversa`.

## 6. De/para (mapeamentos) entre Duotalk e Syonet

O Syonet exige que forma de contato, tipo de evento e mídia sejam valores específicos daquele tenant
(cadastrados previamente no CRM). O Duotalk manda campos livres (`canal`, `origem`, `qualificacaoLead`,
`intencao`, `intermediario`). A tradução entre um mundo e outro é centralizada em um único arquivo:
`src/integrations/syonet/mapping-config.ts`.

Esse é, de longe, o arquivo que mais deve mudar ao longo do tempo — cada novo canal, cliente ou
qualificação de lead pode exigir uma nova entrada ali. O design é **fail-closed**: se não existir um
de/para confirmado para o valor recebido, o processamento falha antes de criar cliente ou oportunidade,
em vez de adivinhar. Isso evita que um lead vire uma oportunidade mal classificada no CRM do cliente.

## 7. Mapa de componentes (para navegar o código)

| Camada               | Onde fica                                                         | Responsabilidade                                                            |
| -------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Entrada HTTP         | `src/routes/lead-routes.ts`, `src/controllers/lead-controller.ts` | Rotas Fastify, autenticação do consumidor, schema Swagger                   |
| Contrato do lead     | `src/types/lead-request.ts`                                       | Validação Zod do payload do Duotalk                                         |
| Fila (opcional)      | `src/queue/`                                                      | Persistência de jobs, drivers (disabled/memory/file), deduplicação          |
| Orquestração Syonet  | `src/integrations/syonet/lead-processor.ts`                       | Passo a passo completo de um job: login → pesquisa → cliente → oportunidade |
| Autenticação Syonet  | `src/integrations/syonet/auth-service.ts`                         | Login RSA, cookies de sessão, renovação                                     |
| Chamadas HTTP Syonet | `src/integrations/syonet/api-client.ts`                           | Pesquisa/criação/atualização de cliente e evento                            |
| De/para              | `src/integrations/syonet/mapping-config.ts`, `mapping.ts`         | Tradução Duotalk → Syonet (forma de contato, tipo de evento, mídia)         |
| Credenciais          | `src/integrations/syonet/credentials.ts`                          | Schema Zod + criptografia AES-256-GCM                                       |
| Erros                | `src/integrations/syonet/errors.ts`                               | Códigos de erro estáveis expostos ao consumidor                             |
| Infra transversal    | `src/utils/`, `src/shutdown/`, `src/config/env.ts`                | Telefone, logs com redação, encerramento gracioso, variáveis de ambiente    |

Para a lista arquivo a arquivo com uma frase de responsabilidade cada, ver `AGENTS.md`.

## 8. Ciclo de vida de uma requisição (resumo)

```
POST /leads
  → rate limit
  → validação estrutural (Fastify) + Bearer do consumidor (API_TOKEN)
  → validação Zod do contrato (credentials, target, dryRun, data)
  → [fila habilitada?] cria/reaproveita job — senão processa direto
  → login no Syonet (RSA) → valida target.companyId contra a sessão
  → pesquisa cliente por telefone (match exato)
  → existe? compara nome/email/telefone e faz PATCH parcial se divergente
  → não existe? cria via POST
  → resolve forma de contato / tipo de evento / mídia (mapping-config.ts)
  → procura oportunidade já vinculada a idConversa (via marcador na observação)
  → achou? reaproveita. daysToUpdateOpenEvent>0 e não achou? tenta oportunidade aberta recente
  → nenhuma das duas? cria nova oportunidade
  → responde com companyId, clientId, eventId, clientUpdated, eventCreated, mapping
```

Detalhe completo, incluindo timeouts, tratamento de erro por etapa e a tabela de códigos HTTP/erros
estáveis (`SYONET_AUTHENTICATION_FAILED`, `SYONET_DATA_CONFLICT` etc.), está em
[architecture.md](architecture.md) e [integrations/syonet.md](integrations/syonet.md).

## 9. O que este projeto explicitamente NÃO faz (limites atuais)

- **Não roda em múltiplas réplicas.** Os bloqueios que evitam corrida entre requisições simultâneas
  (mesma conversa, mesmo telefone) são locais ao processo. Rodar duas instâncias ao mesmo tempo
  reabre o risco de duplicidade que todo o design tenta evitar.
- **Não guarda cadastro de tenants/clientes.** Cada requisição precisa trazer as credenciais Syonet
  daquele tenant; não há um "banco de clientes" na aplicação.
- **Não repete escritas ambíguas automaticamente.** Ver seção 4 — isso é intencional, não uma limitação
  a corrigir sem entender o motivo.
- **Não abre navegador nem simula o portal do Syonet.** Tudo é HTTP direto às rotas internas do CRM.
- **Não expõe Swagger em produção** (`NODE_ENV=production` desliga `/docs`).

## 10. Por onde começar a mexer no código

- Quer mudar como um campo do Duotalk é validado? → `src/types/lead-request.ts`.
- Quer mudar para qual forma de contato/tipo de evento/mídia um valor do Duotalk é traduzido?
  → `src/integrations/syonet/mapping-config.ts` (e só ali).
- Quer mudar o passo a passo da integração com o Syonet (nova chamada, nova regra de negócio)?
  → `src/integrations/syonet/lead-processor.ts` e `api-client.ts`.
- Quer mudar variáveis de ambiente/configuração operacional? → `src/config/env.ts` + `.env.example`
  - `docs/deployment.md`.
- Quer rodar uma chamada local sem medo de gravar de verdade no CRM? → `npm run test:lead` (ver README).

Antes de subir qualquer mudança: `npm run lint && npm run format && npm run build && npm test`
(regra definida em `AGENTS.md`). Se o contrato ou o comportamento operacional mudar, atualize também
o documento correspondente em `docs/` e regenere `docs/openapi.json` com `npm run openapi`.
