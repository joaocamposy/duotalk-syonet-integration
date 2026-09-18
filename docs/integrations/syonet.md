# Integração HTTP com o Syonet CRM

O serviço usa as mesmas rotas HTTP consumidas pelo portal oficial do Syonet. Não há navegador ou automação de DOM no fluxo.

## Proteção das credenciais

1. `Authorization: Bearer` autentica o sistema que consome a API.
2. O objeto `credentials` traz URL, usuário e senha do Syonet por uma conexão HTTPS.
3. No fluxo direto, o controlador mantém os valores somente em memória durante a chamada.
4. Quando a fila está habilitada, o controlador cifra os valores com AES-256-GCM. A fila persiste somente IV, texto cifrado e tag de autenticação para as credenciais.
5. O processador descriptografa o envelope em memória e executa o login. Credenciais e dados pessoais são removidos quando o job termina.

O consumidor envia `target.companyId`, fora do objeto `data`, para escolher a unidade de destino. Após o login, o serviço consulta `GET /api/sessao/empresa`. Se a empresa ativa for diferente, seleciona o destino com `POST /api/sessao/empresa`, corpo `{"idEmpresa": <companyId>}`, e confirma a empresa ativa com outro `GET`. Uma recusa de seleção (HTTP 400, 403, 404 ou 412) ou uma empresa ainda divergente encerra o processamento com `SYONET_COMPANY_ACCESS_DENIED`, antes de pesquisar clientes ou gravar dados comerciais. O usuário precisa ter acesso à unidade solicitada.

Contrato observado no portal em 17/09/2026: a seleção retorna HTTP 200 e um objeto de empresa. O serviço exige a confirmação por leitura antes de continuar; não confia apenas na resposta do POST. No teste integrado de seleção de uma unidade indisponível, o Syonet retornou HTTP 412 com a mensagem `Empresa inválida`; essa resposta também é classificada como `SYONET_COMPANY_ACCESS_DENIED`.

A chave `CREDENTIAL_ENCRYPTION_KEY` protege somente o trânsito temporário pela fila; ela não substitui o gerenciamento das credenciais feito pelo sistema consumidor.

## Autenticação

1. `GET /portal/app.do?modulo=login` inicia a sessão e fornece `JSESSIONID`.
2. `GET /api/parametro/PUB_PEM` obtém a chave pública do tenant.
3. Usuário e senha são criptografados com RSA-OAEP/SHA-1.
4. `POST /portal/validarLogonUsuario.do?opcaoAtualizacao` autentica e devolve os cookies.
5. `GET /api/sessao/usuario` confirma que a sessão está válida.

Os cookies ficam somente na memória. O processamento completo é serializado por ambiente e usuário dentro de cada processo, evitando que jobs concorrentes troquem a unidade de uma sessão compartilhada. Instâncias distintas mantêm seus próprios cookies; essa trava não coordena clientes externos que reutilizem a mesma sessão. Após renovar o login, a integração seleciona e confirma novamente `target.companyId` antes de repetir a leitura interrompida. Em leituras, uma resposta `401`, `403` ou um redirecionamento inesperado renova a sessão uma única vez. Escritas nunca são repetidas automaticamente depois de rejeição de autenticação, tempo limite, falha de rede, redirecionamento ou resposta inválida. No processamento em fila, o login — que não cria registros no CRM — pode ser repetido após uma falha transitória do servidor.

Cada chamada respeita `SYONET_HTTP_TIMEOUT_MS`, cada corpo JSON é limitado por `SYONET_HTTP_MAX_RESPONSE_BYTES`, e o fluxo completo respeita `SYONET_PROCESS_TIMEOUT_MS`. As respostas são validadas antes do uso de seus identificadores ou metadados.

## Processamento do lead

1. Seleciona e confirma a unidade de destino `target.companyId`, inclusive em `dryRun`. A seleção altera apenas o contexto da sessão; o `dryRun` não cria nem atualiza clientes, oportunidades ou comentários.
2. Pesquisa o cliente por telefone em `GET /api/cliente` e exige correspondência exata no cadastro retornado.
3. Quando encontra o cliente, abre o cadastro completo em `GET /api/cliente/{idCliente}` e compara nome, email e telefone celular com o payload recebido.
4. Consulta usuário, formas de contato, tipos de evento e mídias permitidas antes de qualquer escrita.
5. Se o cliente não existir, cria em `POST /api/cliente` com o formato nativo do Syonet.
6. Se o cliente existir e houver diferença, envia somente os campos alterados em `PATCH /api/cliente/{idCliente}`.
7. Resolve forma de contato, tipo de oportunidade e mídia pelas regras centralizadas em `src/integrations/syonet/mapping-config.ts`.
8. Para um cliente existente, consulta as oportunidades do mesmo cliente e empresa, independentemente do tipo atual. Se o cabeçalho técnico da observação corresponder à `idConversa`, reutiliza o evento encontrado.
9. Quando `daysToUpdateOpenEvent` é maior que zero e a conversa ainda não foi localizada, procura uma oportunidade aberta do mesmo cliente, empresa, grupo e tipo dentro da janela. Se encontrar, inclui a nova observação em `POST /api/evento/{idEvento}/acao` como comentário.
10. Cria a oportunidade em `POST /api/evento` somente quando nenhuma regra encontra um evento reutilizável.
11. Retorna `companyId`, `clientId`, `eventId` e informa em `eventCreated` se uma nova oportunidade foi criada.

O payload recebido é considerado a fonte mais recente para nome, email informado e telefone celular. Campos ausentes não apagam dados existentes. As comparações de nome e email ignoram diferenças de caixa; a comparação de nome também normaliza espaços. Com `dryRun: true`, o serviço autentica, pesquisa e abre o cliente, consulta as opções do ambiente e valida todo o de/para, mas não executa `POST` nem `PATCH`. O resultado informa em `mapping` os valores que seriam usados.

O cadastro envia ao Syonet somente os dados disponíveis no payload de referência do Duotalk e usa `validateFields: false` para permitir o cadastro parcial.

Os de/para atuais são provisórios e deliberadamente conservadores. A forma de contato tenta `canal`, depois `origem` e somente equivalências declaradas; o tipo de evento usa `qualificacaoLead` e `intencao`, restrito ao grupo indicado por `data.eventGroup` (padrão `OPORTUNIDADE`, mantendo o comportamento anterior quando o campo não é enviado); a mídia usa `intermediario`. Não existe alternativa implícita. Se o Syonet não oferecer uma opção confirmada, o fluxo falha antes de criar cliente ou oportunidade. Na validação funcional, somente o arquivo de configuração de mapeamentos deve ser alterado.

O agente responsável pela oportunidade (`idAgente` no `POST /api/evento`) é por padrão o usuário autenticado pelas `credentials` da requisição. Um consumidor que já resolve o operador certo por conversa (fila de distribuição, atribuição manual) pode informar `data.idAgente` para sobrepor esse padrão; o Syonet rejeita a gravação se o identificador não existir ou não tiver permissão — o fluxo não valida `idAgente` localmente antes de enviar.

Textos usados na observação do evento são limitados e URLs têm parâmetros sensíveis conhecidos, como `token` e `access_token`, redigidos antes da fila e novamente antes do envio ao CRM.

### Dados de operador ausentes (gap conhecido, comparado à integração direta)

A integração direta antiga com a Syonet (`ms-inbox-webhooks-v2/integrations/syonet`) incluía no comentário livre do evento: `operadorId` e `operadorEmail` (além do nome, já coberto aqui por `data.operador`), e — só para `triggerType` de fechamento — `operadorFechamento`, `operadorFechamentoId` e `operadorFechamentoEmail`. Nenhum desses campos tem equivalente hoje em `duotalk-syonet-integration-main`: `data.operador` carrega somente o nome, e não existe nenhum campo para operador de fechamento. Um consumidor que hoje depende dessa informação na observação do evento (ex.: auditoria por id/email do operador, ou saber quem fechou a venda) perde esse dado ao migrar do fluxo direto para este serviço. Nenhum cliente confirmado depende disso até o momento; se aparecer, adicionar campos equivalentes ao schema (mesmo padrão de `eventGroup`/`idAgente`) e embuti-los em `buildObservation` (`src/integrations/syonet/api-client.ts`).

### Tipos de evento gerados por IA (`intenção`)

O chatbot da Duotalk pode preencher `data.intencao` com rótulos gerados por IA no formato
`"IA - <marca>"` (ex.: `"IA - Volvo"`). Hoje **não existe regra de negócio confirmada** para
esse padrão em `mapping-config.ts` — nenhuma das entradas de `eventTypeRules` reconhece esses
valores, então o processamento falha antes de criar cliente ou oportunidade, com
`SYONET_EVENT_TYPE_MAPPING_NOT_FOUND`. Isso é o comportamento fail-closed esperado, não um bug.

Durante um teste manual (ver [CLAUDE.md](../../CLAUDE.md)) foi adicionado temporariamente
`'IA -'` à primeira regra de `eventTypeRules` (a de veículos novos), só para validar que o
restante do fluxo (login, cliente, oportunidade) funcionava fim a fim contra um Syonet real.
Funcionou — criou cliente e oportunidade de verdade no Grupo AB —, mas a regra foi **revertida
de propósito** (deixada comentada em `mapping-config.ts`) porque mapear todo rótulo `"IA - *"`
genericamente para "veículos novos" é uma decisão de negócio que ainda não foi confirmada com
o cliente (pode haver, por exemplo, `"IA - Seminovo"` no futuro, que exigiria ir para outro
tipo de evento).

**Para reativar** (depois de decidir a regra correta com o time de negócio): descomente
`'IA -'` no array `sourceContains` da regra desejada em `mapping-config.ts`, ou crie uma regra
própria mais específica (por marca ou por sufixo do rótulo) antes da regra genérica de
"veículos novos", já que `eventTypeRules` usa a primeira regra que bater (`Array.find`).

## Duplicação de oportunidades

`idConversa` é a identidade obrigatória da ocorrência comercial em gravações. Reenvios da mesma conversa podem atualizar os dados do cliente, mas não criam outra oportunidade.

A consulta considera o cliente e a empresa e confirma o identificador por um marcador SHA-256 no cabeçalho reservado da observação. Para compatibilidade, também reconhece o cabeçalho legado criado por esta integração, mas nunca procura o marcador em mensagens ou histórico. O tipo de evento e a data não compõem a identidade: ambos podem mudar entre reenvios, e `dataProximaAcao` é calculada pela integração. Se mais de uma oportunidade já possuir o mesmo identificador, o processamento falha sem criar outra e exige conciliação.

Se a pesquisa atingir o limite de 200 oportunidades sem localizar a conversa, o serviço também falha de forma conservadora com `SYONET_DATA_CONFLICT`. Ele não cria um novo evento enquanto não puder provar que a conversa está ausente.

Por padrão, uma conversa diferente continua autorizada a criar outra oportunidade. Com `daysToUpdateOpenEvent > 0`, a integração procura eventos com status `ANDAMENTO`, `AGUARDANDO` ou `PENDENTE`, do mesmo cliente, empresa, grupo e tipo, e considera somente os criados dentro da quantidade de dias informada. Escolhe o mais recente e adiciona a nova observação como comentário. O valor `0` ou a ausência do campo desativa essa regra.

O comentário recebe o mesmo marcador técnico da conversa. Antes de adicioná-lo, a integração consulta as ações do evento e evita registrar novamente uma conversa já processada.

Uma falha de rede após iniciar `POST /api/cliente`, `PATCH /api/cliente/{idCliente}`, `POST /api/evento` ou `POST /api/evento/{idEvento}/acao` é considerada ambígua. A operação não é repetida automaticamente, evitando duplicação ou sobreposição incerta. O resultado deve ser conciliado no CRM usando o identificador da conversa.
