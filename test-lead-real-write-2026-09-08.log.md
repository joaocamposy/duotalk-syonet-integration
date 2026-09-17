# Teste de gravação real — 2026-09-08

Execução de `processLeadViaApi` com `dryRun: false`, credenciais do sandbox de teste do Grupo AB
(`crm.grupoab.com.br`, usuário `duotalk.teste`, companyId 25), usando o _shape_ de payload que
`syonetAutomacao.js` monta hoje (`eventType: "NOVOS WEB"`, `source: "WhatsApp"`, `media: "Duotalk"`,
`daysToUpdateOpenEvent: 70`), telefone de teste `5511978049966`.

Headers ruidosos de CDN/Cloudflare (`nel`, `report-to`, `alt-svc`, `cf-ray`, `access-control-*`) e
todo `Cookie`/`Set-Cookie` foram removidos do log abaixo — cookies de sessão são credenciais válidas
enquanto não expiram, então nunca são persistidos. O corpo do POST de login é RSA-cifrado (não é
texto plano) e também foi omitido.

**Resultado final:**

```json
{
  "clientCreated": false,
  "clientUpdated": true,
  "clientId": -1064548,
  "companyId": 25,
  "dryRun": false,
  "eventCreated": false,
  "eventId": 4288950,
  "mapping": {
    "contactForm": "WHATSAPP",
    "eventGroupId": "OPORTUNIDADE",
    "eventTypeId": "NOVOS WEB",
    "media": "DUOTALK"
  }
}
```

O cliente `-1064548` e a oportunidade `4288950` já existiam (de um teste anterior com o mesmo
telefone). A política de `daysToUpdateOpenEvent: 70` encontrou a oportunidade aberta e **reutilizou**
adicionando um comentário, em vez de criar uma nova — comportamento intencional do projeto
(ver `docs/architecture.md#idempotência`).

---

## [1] GET /portal/app.do?modulo=login — bootstrap de sessão

**Request:** sem headers/body relevantes.
**Response:** `200`, HTML de boot do portal (irrelevante ao contrato).

## [2] GET /api/parametro/PUB_PEM — chave pública para o login RSA

**Response:** `200`

```json
{ "valor": "-----BEGIN PUBLIC KEY----- ... -----END PUBLIC KEY-----" }
```

## [3] POST /portal/validarLogonUsuario.do?opcaoAtualizacao — login

**Request body:** `[RSA-encrypted login payload, 344 bytes, REDACTED]`
**Response:** `302` redirect para `/portal/acessaSistema.do` (login aceito).

## [4] GET /api/sessao/usuario — valida sessão autenticada

**Response:** `200`, usuário `DUOTALK.TESTE` (idUsuario 1671), idEmpresa 25, `logado: false`
(campo do próprio Syonet, não impede o uso da sessão).
_(Dois campos de senha de outro sistema — `senhaMailtop` e `senhaTelefonia` — vieram nesse
payload por serem parte do cadastro completo do usuário no Syonet; removidos deste log por
não terem relação com esta integração.)_

## [5] GET /api/sessao/empresa — confere companyId da sessão

**Response:** `200`, `idEmpresa: 25` = "ABOLIÇÃO CAMINHÕES E ÔNIBUS LTDA" — bate com o
`target.companyId` enviado, então a checagem de acesso passou.
_(Removido: sub-objeto `emailMarketing`/`email` do cadastro da empresa, contém senha de SMTP —
sem relação com esta integração.)_

## [6] GET /api/cliente?incluiContatos=true&status=ATIVO&telefone=11978049966&timeZoneId=America%2FSao_Paulo

**Response:** `200`, 1 cliente encontrado: `idCliente: -1064548`, `nomeCliente: "TIAGO DA DUOTALK [TESTE]"`.

## [7] GET /api/cliente/-1064548 — detalhe do cliente

**Response:** `200`, mesmos dados do cliente.

## [8] GET /api/sessao/usuario (repetido, para pegar `idUsuario` do agente padrão)

**Response:** `200`, igual ao [4].

## [9] GET /api/empresa/25/formacontato — catálogo de formas de contato

**Response:** `200`, lista de formas de contato da empresa 25 (BALCAO, CHAT, WHATSAPP, INTERNET,
SITE, etc). `canal: "WhatsApp"` → bateu com `descricao: "WHATSAPP"` via alias.

## [10] GET /api/usuario/1671/tipoevento?idEmpresa=25 — catálogo de tipos de evento

**Response:** `200`, 91 tipos de evento. `intencao: "NOVOS WEB"` bateu **exato** com
`{ "idTipoEvento": "NOVOS WEB", "idGrupoEvento": "OPORTUNIDADE", "ativo": true }` — sem precisar do
de/para de `mapping-config.ts`.

## [11] GET /api/empresa/25/grupoevento/OPORTUNIDADE/tipoevento/NOVOS%20WEB/midia — catálogo de mídias

**Response:** `200`, 10 mídias. `intermediario: "Duotalk"` bateu com
`{ "idMidia": "1695", "descricao": "DUOTALK" }`.

## [12] PATCH /api/cliente/-1064548 — atualização do cliente existente

**Request body:**

```json
{ "nomeCliente": "Tiago Duotalk [teste]" }
```

**Response:** `200` — nome do cliente normalizado (o nome salvo antes estava em outro formato/caixa).

## [13] GET /api/evento?idCliente=-1064548&idEmpresa=25&maxRegistros=200&ordenacao=DATAEVENTO&dataFutura=true&pagina=0

Busca por conversa já registrada (`idConversa`). **Response:** `200`, 1 evento (`idEvento: 4288950`),
mas seu `observacao` tinha uma marca de conversa diferente (id da conversa do teste antigo,
`intencao: "IA - Volvo"`) — não bateu com o novo `idConversa`, então não foi reutilizado por esse
caminho.

## [14] GET /api/evento?...&idGrupoEvento=OPORTUNIDADE&idTipoEvento=NOVOS+WEB&status=ANDAMENTO&status=AGUARDANDO&status=PENDENTE

Busca por oportunidade **aberta** do mesmo grupo/tipo dentro da janela de `daysToUpdateOpenEvent`.
**Response:** `200`, encontrou o evento `4288950` (aberto, status `AGUARDANDO`) — elegível para reuso.

## [15] GET /api/evento/4288950/acao — comentários já existentes no evento

**Response:** `200`, 3 ações (e-mail de confirmação automático, telefonema pendente, encaminhamento automático) —
nenhuma é o comentário desta chamada, então o comentário será incluído.

## [16] POST /api/evento/4288950/acao — grava o comentário do lead (ESCRITA REAL)

**Request body:**

```json
{
  "tipo": "COMENTARIO",
  "resultado": "PENDENTE",
  "conclusao": "Lead recebido via Duotalk\nDuotalk-Conversation-SHA256: e6f50c6055a2cb92478bfee6cab6c282c276bc25d28ee4ab032d1010dd0f681b\nID conversa: real-write-ms-shape-1788878011505\nCanal: WhatsApp\nIntenção: NOVOS WEB\nMensagem: Origem: WhatsApp\nCanal: Duotalk\n\nIntenção do cliente:\nO&J - Novos - Caruaru\n\nConcessionária:\nCaruaru\n\nEntidades:\nCaruaru\n\nTags:\nNecessidade: Novos\nlead: quente\n\nPrimeira mensagem:\nBom dia, este é o contato da loja de caruaru?"
}
```

**Response:** `201`

```json
{
  "tipo": "COMENTARIO",
  "resultado": "ENVIADO",
  "idAcao": "comentario343040",
  "idEvento": 4288950,
  "_url": "/api/evento/4288950/acao/comentario343040"
}
```

**Confirmado no Syonet:** oportunidade 4288950, cliente -1064548, comentário `comentario343040`.
