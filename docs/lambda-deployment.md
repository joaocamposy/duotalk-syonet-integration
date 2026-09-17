# Publicação manual da Lambda

Este guia publica `PROD-ms-duotalk-syonet-integration` na conta **783777701648**, região **us-east-1**, usando o perfil **duotalk-prod**. Execute os comandos na ordem, no mesmo terminal. Pare e resolva qualquer erro antes de passar ao próximo comando.

O pacote e as políticas estão preparados localmente. Os comandos abaixo criam os recursos na AWS somente quando você os executar.

## 1. Selecionar o ambiente

```bash
cd ms-duotalk-syonet-integration
nvm use

export AWS_PROFILE=duotalk-prod
export AWS_DEFAULT_REGION=us-east-1
export AWS_PAGER=""
export LAMBDA_NAME=PROD-ms-duotalk-syonet-integration
export LAMBDA_ROLE_NAME="${LAMBDA_NAME}-role"

aws sts get-caller-identity
```

Confira que `Account` é `783777701648`. As políticas preparadas em `deploy/lambda/` são específicas para essa conta, região e nome da função.

O pacote está em `artifacts/PROD-ms-duotalk-syonet-integration.zip`. Para regenerá-lo após alterar o código:

```bash
npm run lint
npm run format
npm run build
npm test
npm run package:lambda
```

O empacotamento instala somente dependências de produção para Linux x64. O ZIP contém `dist/`, `node_modules/` e `package.json` na raiz. Arquivos `.env`, credenciais, testes e dados locais ficam fora do pacote.

## 2. Preparar as variáveis da função

Gere um token exclusivo para esta Lambda. Este comando cria `.lambda-production.local.json` com permissão `0600` e se recusa a sobrescrever um arquivo existente, para evitar uma troca acidental de token:

```bash
node --input-type=module <<'NODE'
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const configuration = {
  Variables: {
    NODE_ENV: 'production',
    API_TOKEN: randomBytes(32).toString('hex'),
    QUEUE_ENABLED: 'false',
    LOG_LEVEL: 'info',
    SYONET_HTTP_TIMEOUT_MS: '15000',
    SYONET_PROCESS_TIMEOUT_MS: '60000',
  },
};

writeFileSync(
  '.lambda-production.local.json',
  JSON.stringify(configuration, null, 2) + '\n',
  { mode: 0o600, flag: 'wx' },
);
console.log('Configuração criada em .lambda-production.local.json');
NODE
```

Guarde esse arquivo: `Variables.API_TOKEN` é o Bearer que será usado pelo Duotalk. Ele já é ignorado pelo Git por terminar em `.local.json`. As credenciais do Syonet continuam sendo enviadas no corpo de cada requisição.

## 3. Criar a role e os logs

Execute estes comandos somente na criação inicial:

```bash
aws iam create-role \
  --role-name "$LAMBDA_ROLE_NAME" \
  --assume-role-policy-document file://deploy/lambda/trust-policy.json \
  --description "Execucao da Lambda PROD-ms-duotalk-syonet-integration" \
  --query 'Role.Arn' \
  --output text

aws logs create-log-group \
  --log-group-name "/aws/lambda/$LAMBDA_NAME"

aws logs put-retention-policy \
  --log-group-name "/aws/lambda/$LAMBDA_NAME" \
  --retention-in-days 30

aws iam put-role-policy \
  --role-name "$LAMBDA_ROLE_NAME" \
  --policy-name LambdaLogs \
  --policy-document file://deploy/lambda/log-policy.json

aws iam wait role-exists --role-name "$LAMBDA_ROLE_NAME"

export LAMBDA_ROLE_ARN="$(aws iam get-role \
  --role-name "$LAMBDA_ROLE_NAME" \
  --query 'Role.Arn' --output text)"
```

A role permite somente criar streams e escrever logs no grupo dessa função. O grupo é criado previamente pelo usuário que executa o deploy.

## 4. Criar a função e limitar a concorrência

```bash
aws lambda create-function \
  --function-name "$LAMBDA_NAME" \
  --runtime nodejs24.x \
  --architectures x86_64 \
  --handler dist/lambda.handler \
  --role "$LAMBDA_ROLE_ARN" \
  --memory-size 512 \
  --timeout 90 \
  --environment file://.lambda-production.local.json \
  --zip-file "fileb://artifacts/${LAMBDA_NAME}.zip" \
  --description "Integracao Duotalk com Syonet CRM; processamento sincrono" \
  --query '{FunctionName:FunctionName,FunctionArn:FunctionArn,State:State}'

aws lambda wait function-active-v2 --function-name "$LAMBDA_NAME"

aws lambda put-function-concurrency \
  --function-name "$LAMBDA_NAME" \
  --reserved-concurrent-executions 1
```

Se `create-function` retornar que a role não pode ser assumida, aguarde de 10 a 20 segundos para a propagação do IAM e repita apenas esse comando. Se aparecer `ResourceConflictException`, verifique a função existente antes de usar o procedimento de atualização ao final do guia.

A concorrência deve permanecer em **1** porque o projeto utiliza bloqueios locais por conversa. Requisições concorrentes podem receber **429** e precisarão ser reenviadas pelo consumidor. `QUEUE_ENABLED` deve permanecer em `false`; o handler recusa a inicialização com a fila habilitada.

A função é criada sem VPC para acessar um Syonet público pela internet. Se o CRM exigir IP fixo de origem, será necessária uma configuração adicional de VPC com sub-redes privadas e NAT Gateway com Elastic IP.

## 5. Habilitar a Function URL

```bash
aws lambda create-function-url-config \
  --function-name "$LAMBDA_NAME" \
  --auth-type NONE \
  --invoke-mode BUFFERED \
  --query 'FunctionUrl' \
  --output text

aws lambda add-permission \
  --function-name "$LAMBDA_NAME" \
  --statement-id FunctionUrlPublicAccess \
  --action lambda:InvokeFunctionUrl \
  --principal '*' \
  --function-url-auth-type NONE

aws lambda add-permission \
  --function-name "$LAMBDA_NAME" \
  --statement-id FunctionUrlInvocationOnly \
  --action lambda:InvokeFunction \
  --principal '*' \
  --invoked-via-function-url

export FUNCTION_URL="$(aws lambda get-function-url-config \
  --function-name "$LAMBDA_NAME" \
  --query 'FunctionUrl' --output text)"

printf '%s\n' "$FUNCTION_URL"
```

`NONE` permite que as chamadas cheguem à aplicação sem uma assinatura AWS. A aplicação continua exigindo `Authorization: Bearer <API_TOKEN>` nas rotas protegidas. `/health` é público, e `/docs` permanece desativado.

As duas permissões são necessárias para novas Function URLs. A segunda restringe a invocação pública ao acesso pela URL. Consulte a [documentação da AWS](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html).

## 6. Testar e conectar o Duotalk

```bash
curl --max-time 100 -i "${FUNCTION_URL%/}/health"
```

Espere **200** e `"status":"UP"`.

Sem token, uma rota protegida deve responder **401**:

```bash
curl --max-time 100 -i "${FUNCTION_URL%/}/queue/status"
```

Carregue o Bearer do arquivo local e teste a rota autenticada:

```bash
export API_TOKEN="$(node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const configuration = JSON.parse(readFileSync(".lambda-production.local.json", "utf8"));
  process.stdout.write(configuration.Variables.API_TOKEN);
')"

curl --max-time 100 -i "${FUNCTION_URL%/}/queue/status" \
  --header "Authorization: Bearer $API_TOKEN"
```

Espere **200** e `"driver":"disabled"`. Esses testes não enviam leads ao CRM. Para homologar a integração com o Syonet, envie o payload documentado no [guia de uso](usage.md) para `${FUNCTION_URL%/}/leads`, mantendo `dryRun: true` e usando credenciais e unidade válidas.

Configure o consumidor com:

- Método: `POST`.
- URL: a Function URL seguida de `/leads`.
- Cabeçalho `Authorization`: `Bearer` seguido de `Variables.API_TOKEN` do arquivo local.
- Cabeçalho `Content-Type`: `application/json`.
- Timeout do cliente: pelo menos 100 segundos, se suportado.
- Corpo: `credentials`, `target`, `data` e os controles opcionais do contrato.

Gravações reais usam `dryRun: false` e exigem uma `data.idConversa` estável. Não use `?sync=false`: este deploy não possui fila assíncrona e retorna **503** para essa opção. Se o consumidor exigir resposta imediata, será necessário implementar uma fila externa, como SQS.

Para acompanhar os logs:

```bash
aws logs tail "/aws/lambda/$LAMBDA_NAME" --since 15m --follow
```

## Atualizar somente o código

Depois que a função estiver criada, mantenha o mesmo nome, URL, role e variáveis. Reexecute o passo 1 para selecionar o perfil e a região em um novo terminal. Valide e gere novamente o pacote:

```bash
npm run lint
npm run format
npm run build
npm test
npm run package:lambda

aws lambda update-function-code \
  --function-name "$LAMBDA_NAME" \
  --zip-file "fileb://artifacts/${LAMBDA_NAME}.zip" \
  --query '{FunctionName:FunctionName,LastUpdateStatus:LastUpdateStatus}'

aws lambda wait function-updated-v2 --function-name "$LAMBDA_NAME"
```

Repita os testes HTTP do passo 6 após a atualização.
